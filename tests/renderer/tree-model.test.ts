import { describe, it, expect } from 'vitest'
import { buildTree, shortModel, age, statusSummary, initialCollapsed } from '../../src/renderer/tree-model'
import type { Agent } from '../../src/shared/types'

const mk = (id: string, tab = 'p', parentId?: string): Agent => ({
  id, kind: parentId ? 'subagent' : 'launched', steerable: !parentId, parentId, title: id, tab,
  status: 'running', filePath: id, lastActivity: 0
})
const ids = (ns: { agent: Agent }[]): string[] => ns.map((n) => n.agent.id)

describe('buildTree', () => {
  it('empty input -> no projects', () => expect(buildTree([])).toEqual([]))
  it('nests 3 levels deep', () => {
    const [p] = buildTree([mk('a'), mk('b', 'p', 'a'), mk('c', 'p', 'b'), mk('d', 'p', 'a')])
    expect(p.count).toBe(4)
    expect(ids(p.roots)).toEqual(['a'])
    expect(ids(p.roots[0].children)).toEqual(['b', 'd'])
    expect(ids(p.roots[0].children[0].children)).toEqual(['c'])
  })
  it('orphan child sits under the project root, then re-parents when the parent arrives', () => {
    const child = mk('c', 'p', 'a')
    expect(ids(buildTree([child])[0].roots)).toEqual(['c'])
    const [p] = buildTree([child, mk('a')])
    expect(ids(p.roots)).toEqual(['a'])
    expect(ids(p.roots[0].children)).toEqual(['c'])
  })
  it('projects alphabetical, Background last', () => {
    expect(buildTree([mk('1', 'Background'), mk('2', 'zeta'), mk('3', 'alpha')]).map((p) => p.tab)).toEqual(['alpha', 'zeta', 'Background'])
  })
  it('a parent loop or cross-tab parent cannot lose agents', () => {
    const [p] = buildTree([mk('a', 'p', 'b'), mk('b', 'p', 'a'), mk('x', 'p', 'y'), mk('y', 'q')])
    expect(ids(p.roots).sort()).toEqual(['a', 'b', 'x'])
  })
})

describe('labels', () => {
  it('shortModel', () => {
    expect(shortModel('claude-opus-4-5-20251101')).toBe('Opus 4.5')
    expect(shortModel('claude-sonnet-5-5')).toBe('Sonnet 5.5')
    expect(shortModel('gpt-x')).toBe('gpt-x')
    expect(shortModel(undefined)).toBe('')
  })
  it('age', () => {
    expect([age(4000), age(240000), age(7200000), age(-5)]).toEqual(['4s', '4m', '2h', '0s'])
  })
})

describe('background quiet', () => {
  const st = (status: Agent['status']): Agent => ({ ...mk(status + Math.random()), status })
  const bg = (status: Agent['status']): Agent => ({ ...st(status), tab: 'Background' })
  it('Background agents are not counted', () => expect(statusSummary([st('running'), bg('running'), bg('needs-you')])).toBe('1 running'))
  it('a failed background job is mentioned', () => {
    expect(statusSummary([st('running'), bg('failed')])).toBe('1 running \u00b7 1 background job failed')
    expect(statusSummary([bg('failed'), bg('failed')])).toBe('2 background jobs failed')
  })
  it('only quiet background agents -> All quiet', () => expect(statusSummary([bg('running')])).toBe('All quiet'))
  it('Background starts collapsed in the tree', () => expect(initialCollapsed().has('Background')).toBe(true))
})

describe('statusSummary', () => {
  const st = (status: Agent['status']): Agent => ({ ...mk(status + Math.random()), status })
  it('counts running and needs-you', () =>
    expect(statusSummary([st('running'), st('running'), st('running'), st('needs-you'), st('done')])).toBe('3 running \u00b7 1 needs you'))
  it('omits zero parts', () => expect(statusSummary([st('needs-you')])).toBe('1 needs you'))
  it('quiet / empty', () => {
    expect(statusSummary([st('done'), st('idle')])).toBe('All quiet')
    expect(statusSummary([])).toBe('No agents')
  })
})
