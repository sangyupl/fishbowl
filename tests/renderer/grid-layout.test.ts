import { describe, it, expect } from 'vitest'
import { layoutGrid, evictable } from '../../src/renderer/grid-layout'
import type { Agent, AgentStatus } from '../../src/shared/types'

const mk = (id: string, status: AgentStatus, lastActivity = 0, tab = 't'): Agent => ({
  id, kind: 'outside', steerable: false, title: id, tab, status, filePath: id, lastActivity
})

describe('layoutGrid', () => {
  it('3 running -> 3 panes', () => {
    const r = layoutGrid([mk('a', 'running'), mk('b', 'running'), mk('c', 'running')], 't')
    expect(r.panes.length).toBe(3)
    expect(r.chips).toEqual([])
  })
  it('6 running + 4 done -> 6 running + 2 newest done panes, 2 chips', () => {
    const agents = [
      ...[1, 2, 3, 4, 5, 6].map((i) => mk('r' + i, 'running', i)),
      mk('d1', 'done', 10), mk('d2', 'done', 40), mk('d3', 'done', 30), mk('d4', 'done', 20)
    ]
    const r = layoutGrid(agents, 't')
    expect(r.panes.length).toBe(8)
    expect(r.panes).toContain('d2')
    expect(r.panes).toContain('d3')
    expect(r.chips.sort()).toEqual(['d1', 'd4'])
  })
  it('excludes other tabs', () => {
    const r = layoutGrid([mk('a', 'running'), mk('x', 'running', 0, 'other')], 't')
    expect(r.panes).toEqual(['a'])
    expect(r.chips).toEqual([])
  })
  it('needs-you always gets a pane past maxLive', () => {
    const agents = [...Array(8).keys()].map((i) => mk('r' + i, 'running', i)).concat([mk('n', 'needs-you', -1)])
    const r = layoutGrid(agents, 't')
    expect(r.panes).toContain('n')
    expect(r.panes.length).toBe(8)
    expect(r.chips.length).toBe(1)
    const many = layoutGrid([...Array(10).keys()].map((i) => mk('n' + i, 'needs-you')), 't')
    expect(many.panes.length).toBe(10)
  })
  it('Background tab: no panes, all chips', () => {
    const r = layoutGrid([mk('a', 'running', 0, 'Background')], 'Background')
    expect(r.panes).toEqual([])
    expect(r.chips).toEqual(['a'])
  })
})

describe('evictable', () => {
  it('evicts finished/missing panes absent from the layout, keeps the rest', () => {
    const agents = [mk('live', 'running'), mk('d', 'done'), mk('f', 'failed'), mk('idle', 'idle')]
    const ev = evictable(agents, ['live', 'd', 'f', 'idle', 'gone'], ['live'])
    expect(ev.sort()).toEqual(['d', 'f', 'gone'])
  })
})
