import { describe, it, expect } from 'vitest'
import { layoutGrid, evictable, gridPlan } from '../../src/renderer/grid-layout'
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
  it('finished agents give up their pane and are not chips', () => {
    const r = layoutGrid([mk('r', 'running'), mk('d', 'done'), mk('f', 'failed'), mk('i', 'idle')], 't')
    expect(r.panes.sort()).toEqual(['i', 'r'])
    expect(r.chips).toEqual([])
  })
  it('over the cap the oldest live agents become chips', () => {
    const r = layoutGrid([1, 2, 3].map((i) => mk('r' + i, 'running', i)), 't', 2)
    expect(r.panes).toEqual(['r3', 'r2'])
    expect(r.chips).toEqual(['r1'])
  })
  it('an exited agent in `kept` keeps its pane; once released it leaves', () => {
    const agents = [mk('r', 'running'), mk('x', 'failed')]
    expect(layoutGrid(agents, 't', 8, new Set(['x'])).panes).toEqual(['r', 'x'])
    expect(layoutGrid(agents, 't', 8, new Set()).panes).toEqual(['r'])
    expect(layoutGrid(agents, 'other', 8, new Set(['x'])).panes).toEqual([])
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

describe('gridPlan', () => {
  it('3 panes: lead spans two rows on the left', () => {
    expect(gridPlan(3)).toEqual({ cols: 2, rows: 2, areas: ['1 / 1 / 3 / 2', '1 / 2 / 2 / 3', '2 / 2 / 3 / 3'] })
  })
  it('1, 2, 4 panes', () => {
    expect(gridPlan(1)).toMatchObject({ cols: 1, rows: 1 })
    expect(gridPlan(2)).toMatchObject({ cols: 2, rows: 1 })
    expect(gridPlan(4)).toMatchObject({ cols: 2, rows: 2 })
  })
  it('5 panes: last one stretches to the row end; 8 panes: 3x3', () => {
    expect(gridPlan(5).areas[4]).toBe('2 / 2 / 3 / 4')
    expect(gridPlan(8)).toMatchObject({ cols: 3, rows: 3 })
    expect(gridPlan(0).areas).toEqual([])
  })
})
