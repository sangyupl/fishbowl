import type { Agent, AgentEvent } from '../shared/types'
import { BACKGROUND, evictable, layoutGrid } from './grid-layout'
import { feedTerminal, mountTerminal, focusTerminal, disposeTerminal } from './pane-terminal'
import { appendLog } from './pane-log'
import { setPlanTab } from './left-column'

const agents = new Map<string, Agent>()
const eventBuf = new Map<string, AgentEvent[]>() // history for panes not yet drawn
const panes = new Map<string, { el: HTMLElement; head: HTMLElement; log?: HTMLElement; launched: boolean }>()
let current = ''
const $ = (id: string): HTMLElement => document.getElementById(id)!

const btn = (label: string, fn: () => void): HTMLButtonElement => {
  const b = document.createElement('button')
  b.textContent = label
  b.onclick = fn
  return b
}
const span = (cls: string, text: string): HTMLSpanElement => {
  const s = document.createElement('span')
  s.className = cls
  s.textContent = text
  return s
}

export function upsertAgents(list: Agent[]): void {
  // a free cook's update can arrive before its parent: parentId is only looked up at draw time
  for (const a of list) agents.set(a.id, a)
  render()
}

export function addEvents(batch: { id: string; events: AgentEvent[] }[]): void {
  for (const { id, events } of batch) {
    const p = panes.get(id)
    if (p?.log) appendLog(p.log, events)
    else {
      const b = eventBuf.get(id) ?? []
      b.push(...events)
      eventBuf.set(id, b.slice(-300))
    }
  }
}

export function onPtyExit(id: string, code: number): void {
  const a = agents.get(id)
  if (a && (a.status === 'running' || a.status === 'idle' || a.status === 'needs-you'))
    upsertAgents([{ ...a, status: code === 0 ? 'done' : 'failed' }])
}

export const feedPty = feedTerminal

let errTimer: ReturnType<typeof setTimeout> | undefined
function showError(msg: string): void {
  const el = $('error')
  el.textContent = msg
  clearTimeout(errTimer)
  errTimer = setTimeout(() => (el.textContent = ''), 8000)
}

export async function newAgent(): Promise<void> {
  const tab = current && current !== BACKGROUND ? current : 'home'
  let id: string
  try {
    id = await window.wall.launch({ tab })
  } catch (e) {
    showError('Could not launch: ' + String((e as Error)?.message ?? e).replace(/^Error invoking remote method '[^']*': /, ''))
    return
  }
  // placeholder: the real agent appears only once Claude writes its transcript (after the trust prompt)
  if (!agents.has(id))
    agents.set(id, { id, kind: 'launched', steerable: true, title: 'new agent', tab, status: 'running', filePath: '', lastActivity: Date.now() })
  render()
  setTimeout(() => focusTerminal(id), 100)
}

function tabKeys(): string[] {
  const keys = new Set<string>()
  for (const a of agents.values()) keys.add(a.tab)
  const bg = keys.delete(BACKGROUND)
  const list = [...keys].sort()
  if (!list.length) list.push('home')
  if (bg) list.push(BACKGROUND)
  return list
}

function buildPane(a: Agent): { el: HTMLElement; head: HTMLElement; log?: HTMLElement; launched: boolean } {
  const el = document.createElement('div')
  el.className = 'pane'
  const head = document.createElement('div')
  head.className = 'pane-head'
  const body = document.createElement('div')
  el.append(head, body)
  const launched = a.kind === 'launched'
  if (launched) {
    body.className = 'pane-term'
    el.addEventListener('mousedown', () => focusTerminal(a.id))
    queueMicrotask(() => mountTerminal(a.id, body))
    return { el, head, launched }
  }
  body.className = 'pane-log'
  const buf = eventBuf.get(a.id)
  if (buf) appendLog(body, buf), eventBuf.delete(a.id)
  return { el, head, log: body, launched }
}

function fillHead(head: HTMLElement, a: Agent): void {
  head.replaceChildren()
  const parent = a.parentId ? agents.get(a.parentId) : undefined
  head.append(span('title', a.title))
  if (a.model) head.append(span('meta', a.model))
  if (a.parentId) head.append(span('meta', 'of ' + (parent?.title ?? a.parentId.slice(0, 8))))
  head.append(span('status s-' + a.status, a.status))
  head.append(span('meta', a.kind === 'launched' ? 'you can type here' : 'watch only'))
  if (a.kind === 'launched') {
    head.append(btn('Interrupt', () => window.wall.interrupt(a.id)), btn('Stop', () => window.wall.stop(a.id)))
  } else if (parent?.kind === 'launched') {
    head.append(btn('Stop parent', () => window.wall.stop(parent.id)))
  }
}

export function focusAgent(id: string): void {
  const a = agents.get(id)
  if (!a) return
  current = a.tab
  render()
  panes.get(id)?.el.scrollIntoView({ block: 'nearest' })
  if (a.kind === 'launched') focusTerminal(id)
}

export function render(): void {
  const keys = tabKeys()
  if (!keys.includes(current)) current = keys[0]
  setPlanTab(current)
  const tabs = $('tabs')
  tabs.replaceChildren(
    ...keys.map((k) => {
      const b = btn(k, () => ((current = k), render()))
      b.className = 'tab' + (k === current ? ' active' : '') + (k === BACKGROUND ? ' muted' : '')
      return b
    })
  )
  const { panes: ids, chips } = layoutGrid([...agents.values()], current)
  const grid = $('grid')
  const els: HTMLElement[] = []
  for (const id of ids) {
    const a = agents.get(id)!
    let p = panes.get(id)
    if (p && p.launched !== (a.kind === 'launched')) (p.el.remove(), panes.delete(id), (p = undefined)) // watch-only pane became launched
    if (!p) (p = buildPane(a)), panes.set(id, p)
    fillHead(p.head, a)
    p.el.classList.toggle('ring', a.status === 'needs-you')
    els.push(p.el)
  }
  grid.replaceChildren(...els)
  for (const id of evictable([...agents.values()], [...panes.keys()], ids)) {
    const p = panes.get(id)
    p?.el.remove()
    panes.delete(id)
    if (p?.launched) disposeTerminal(id)
    eventBuf.delete(id)
  }
  $('chips').replaceChildren(
    ...chips.map((id) => {
      const a = agents.get(id)!
      return span('chip s-' + a.status, `${a.title} (${a.status})`)
    })
  )
}
