import { describe, it, expect } from 'vitest'
import { listedTodos, visibleSections, stepState, foldFinished, todoSubline } from '../../src/renderer/sidebar-model'
import type { Agent, Todo } from '../../src/shared/types'

const todo = (o: Partial<Todo> = {}): Todo => ({ id: 't', text: 'x', created: 0, source: 'claude', ...o })
const node = (status: Agent['status']) => ({ agent: { status } as Agent, children: [] })

describe('sidebar model', () => {
  it('sections show only with content', () => {
    expect(visibleSections(undefined, [])).toEqual({ plan: false, todos: false })
    expect(visibleSections([], [todo({ done: true })])).toEqual({ plan: false, todos: false })
    expect(visibleSections([{ list: 'l', task: 'a', status: 'todo' }], [todo()])).toEqual({ plan: true, todos: true })
  })
  it('plan step state', () => {
    expect(['done', 'dropped', 'doing', 'todo'].map((s) => stepState(s as 'done'))).toEqual(['done', 'done', 'now', 'later'])
  })
  it('ticked to-do stays listed while delivery is pending or failed', () => {
    const d = (delivery?: Todo['delivery']) => todo({ done: true, delivery })
    expect(listedTodos([d('queued'), d('not-delivered'), d('delivered'), d()]).length).toBe(2)
    expect(visibleSections(undefined, [d('queued')]).todos).toBe(true)
    expect(visibleSections(undefined, [d('delivered')]).todos).toBe(false)
  })
  it('a done parent with a live descendant is not folded', () => {
    const live = { agent: { status: 'running' } as Agent, children: [] }
    const parent = { agent: { status: 'done' } as Agent, children: [live] }
    const allFin = { agent: { status: 'done' } as Agent, children: [node('done')] }
    const r = foldFinished([parent, allFin])
    expect(r.live).toEqual([parent])
    expect(r.finished).toEqual([allFin])
  })
  it('folds only done children', () => {
    const { live, finished } = foldFinished([node('running'), node('done'), node('failed'), node('done')])
    expect(live.length).toBe(2)
    expect(finished.length).toBe(2)
  })
  it('to-do second line', () => {
    expect(todoSubline(todo())).toBeNull()
    expect(todoSubline(todo({ delivery: 'queued' }))).toEqual({ text: 'waiting for agent…', goTo: false })
    expect(todoSubline(todo({ source: 'permission' }), 'Fixer')).toEqual({ text: 'Fixer is waiting', goTo: true })
    expect(todoSubline(todo({ source: 'question', delivery: 'delivered' }))?.text).toBe('Agent is waiting · sent')
  })
})
