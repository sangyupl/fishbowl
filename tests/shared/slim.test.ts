import { describe, it, expect } from 'vitest'
import { slimEvent } from '../../src/shared/slim'
import { formatEvent } from '../../src/renderer/pane-log'
import type { AgentEvent } from '../../src/shared/types'

describe('slimEvent', () => {
  it('cuts text and results, keeps formatEvent output identical', () => {
    const big = 'x'.repeat(5000)
    const evs: AgentEvent[] = [
      { kind: 'text', role: 'assistant', text: big, ts: 1 },
      { kind: 'tool_result', toolUseId: 't', text: big, isError: false, ts: 1 },
      { kind: 'tool_use', id: 't', name: 'Bash', input: { command: big, extra: big }, ts: 1 },
      { kind: 'tool_use', id: 'u', name: 'Odd', input: { a: big }, ts: 1 }
    ]
    for (const e of evs) {
      const s = slimEvent(e)
      expect(formatEvent(s)).toBe(formatEvent(e))
      expect(JSON.stringify(s).length).toBeLessThan(800)
    }
  })
  it('keeps a capped todos list for TodoWrite', () => {
    const todos = Array.from({ length: 30 }, () => ({ content: 'y'.repeat(300), status: 'pending', activeForm: 'z'.repeat(300) }))
    const s = slimEvent({ kind: 'tool_use', id: 't', name: 'TodoWrite', input: { todos }, ts: 1 })
    const t = (s as { input: { todos: { content: string }[] } }).input.todos
    expect(t).toHaveLength(20)
    expect(t[0].content).toHaveLength(120)
    expect(JSON.stringify(s)).not.toContain('activeForm')
  })
})
