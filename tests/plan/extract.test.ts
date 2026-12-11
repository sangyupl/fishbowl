import { describe, it, expect } from 'vitest'
import { extractPlan } from '../../src/main/plan/extract'
import type { AgentEvent } from '../../src/shared/types'

const WS = 'mcp__plugin_claude-mem_mcp-search__work_state_write'
const use = (name: string, input: unknown, i = 0): AgentEvent => ({ kind: 'tool_use', id: `t${i}`, name, input, ts: i })

describe('extractPlan', () => {
  it('work_state_items', () => {
    const p = extractPlan([
      use(WS, { list: 'l1', fields: { task: 'Read config', status: 'done' } }, 1),
      use(WS, { list: 'l1', fields: { task: 'Run sim', status: 'doing' } }, 2)
    ])
    expect(p).toEqual({
      list: 'l1',
      steps: [
        { list: 'l1', task: 'Read config', status: 'done' },
        { list: 'l1', task: 'Run sim', status: 'doing' }
      ]
    })
  })
  it('same_task_updates_in_place', () => {
    const p = extractPlan([
      use(WS, { list: 'l1', fields: { task: 'Read config', status: 'doing' } }, 1),
      use(WS, { list: 'l1', fields: { task: 'Run sim', status: 'todo' } }, 2),
      use(WS, { list: 'l1', fields: { task: 'Read config', status: 'dropped' } }, 3)
    ])
    expect(p!.steps.map((s) => [s.task, s.status])).toEqual([['Read config', 'dropped'], ['Run sim', 'todo']])
  })
  it('latest_list_wins', () => {
    const p = extractPlan([
      use(WS, { list: 'a', fields: { task: 'A1', status: 'todo' } }, 1),
      use(WS, { list: 'b', fields: { task: 'B1', status: 'todo' } }, 2)
    ])
    expect(p).toEqual({ list: 'b', steps: [{ list: 'b', task: 'B1', status: 'todo' }] })
  })
  it('todowrite_fallback', () => {
    const p = extractPlan([use('TodoWrite', { todos: [{ content: 'X', status: 'in_progress' }] }, 1)])
    expect(p).toEqual({ list: 'todos', steps: [{ list: 'todos', task: 'X', status: 'doing' }] })
  })
  it('state_only_fields_ignored', () => {
    expect(extractPlan([use(WS, { list: 'l1', fields: { status: 'done' } }, 1)])).toBeNull()
    expect(extractPlan([])).toBeNull()
  })
})
