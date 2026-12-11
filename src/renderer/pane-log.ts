import type { AgentEvent } from '../shared/types'
import { classifyUser, clipResult, cut, mdLite, todoItems } from './log-model'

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

const toolLines = new WeakMap<HTMLElement, Map<string, HTMLElement>>() // tool_use id -> its line, to colour errors

const el = (cls: string, text = ''): HTMLDivElement => {
  const d = document.createElement('div')
  d.className = cls
  d.textContent = text
  return d
}
const sp = (cls: string, text: string): HTMLSpanElement => {
  const s = document.createElement('span')
  if (cls) s.className = cls
  s.textContent = text
  return s
}

// Claude Code's own layout. Agent text only ever goes in via textContent.
function line(host: HTMLElement, e: AgentEvent): HTMLElement | undefined {
  if (e.kind === 'text' && e.role === 'user') {
    const c = classifyUser(e.text)
    if (c === 'hide') return undefined
    return c === 'helper' ? el('log-line log-helper', '↩ message from a helper agent') : el('log-line log-user', cut(e.text, 600))
  }
  if (e.kind === 'text') {
    const d = el('log-line log-say')
    d.append(...mdLite(cut(e.text, 600)).map((s) => sp(s.code ? 'log-code' : s.bold ? 'log-bold' : '', s.text)))
    return d
  }
  if (e.kind === 'tool_use' && e.name === 'TodoWrite' && todoItems(e.input)) {
    const d = el('log-line log-tool')
    d.append(sp('log-name', 'Update Todos'))
    const list = el('log-result log-todos')
    for (const t of todoItems(e.input)!) {
      const mark = t.status === 'completed' ? '☑' : t.status === 'in_progress' ? '◼' : '☐'
      list.append(sp(`todo-${t.status}`, `${mark} ${t.text}`), '\n')
    }
    list.lastChild?.remove()
    d.append(list)
    return d
  }
  if (e.kind === 'tool_use') {
    const d = el('log-line log-tool')
    d.append(sp('log-name', e.name), '(', sp('log-code', shortInput(e.input)), ')')
    let m = toolLines.get(host)
    if (!m) toolLines.set(host, (m = new Map()))
    m.set(e.id, d)
    return d
  }
  if (e.kind === 'tool_result') {
    if (e.isError) toolLines.get(host)?.get(e.toolUseId)?.classList.add('err')
    return el('log-line log-result', clipResult(e.text))
  }
  return undefined
}

export function appendLog(host: HTMLElement, events: AgentEvent[]): void {
  const stick = host.scrollTop + host.clientHeight >= host.scrollHeight - 20
  for (const e of events.slice(-MAX_LINES)) {
    const d = line(host, e)
    if (d) host.appendChild(d)
  }
  while (host.childElementCount > MAX_LINES) host.firstElementChild?.remove()
  if (stick) host.scrollTop = host.scrollHeight
}
