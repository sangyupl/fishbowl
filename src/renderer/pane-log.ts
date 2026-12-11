import type { AgentEvent } from '../shared/types'

const MAX_LINES = 300

function shortInput(input: unknown): string {
  const o = (input ?? {}) as Record<string, unknown>
  for (const k of ['command', 'file_path', 'path', 'pattern', 'description', 'prompt', 'url'])
    if (typeof o[k] === 'string') return (o[k] as string).replace(/\s+/g, ' ').slice(0, 100)
  return JSON.stringify(input ?? '').slice(0, 100)
}

export function formatEvent(e: AgentEvent): string | undefined {
  if (e.kind === 'text') return `${e.role === 'assistant' ? 'say' : 'you'}: ${e.text.slice(0, 600)}`
  if (e.kind === 'tool_use') return `tool: ${e.name} ${shortInput(e.input)}`
  if (e.kind === 'tool_result') return `result: ${e.text.split('\n').slice(0, 2).join('\n').slice(0, 300)}`
  return undefined
}

export function appendLog(host: HTMLElement, events: AgentEvent[]): void {
  const stick = host.scrollTop + host.clientHeight >= host.scrollHeight - 20
  for (const e of events.slice(-MAX_LINES)) {
    const text = formatEvent(e)
    if (text === undefined) continue
    const d = document.createElement('div')
    d.className = 'log-line ' + text.split(':', 1)[0]
    d.textContent = text
    host.appendChild(d)
  }
  while (host.childElementCount > MAX_LINES) host.firstElementChild?.remove()
  if (stick) host.scrollTop = host.scrollHeight
}
