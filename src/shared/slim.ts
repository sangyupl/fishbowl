import type { AgentEvent } from './types'

const KEYS = ['command', 'file_path', 'path', 'pattern', 'description', 'prompt', 'url']

/** Keep only what the pane log shows (see renderer/pane-log formatEvent), so history stays small. */
export function slimEvent(e: AgentEvent): AgentEvent {
  if (e.kind === 'text') return { ...e, text: e.text.length > 600 ? e.text.slice(0, 600) + '…' : e.text }
  if (e.kind === 'tool_result') return { ...e, text: e.text.length > 300 ? e.text.slice(0, 300) + '…' : e.text }
  if (e.kind === 'tool_use') {
    if (e.name === 'TodoWrite') {
      const t = (e.input as { todos?: unknown } | null)?.todos
      if (Array.isArray(t))
        return { ...e, input: { todos: t.slice(0, 20).map((x) => ({ content: String(x?.content ?? '').slice(0, 120), status: x?.status })) } }
    }
    const o = (e.input ?? {}) as Record<string, unknown>
    const k = KEYS.find((x) => typeof o[x] === 'string')
    return { ...e, input: { command: k ? (o[k] as string).slice(0, 100) : JSON.stringify(e.input ?? '').slice(0, 100) } }
  }
  return e
}
