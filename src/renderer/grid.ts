import type { Agent, AgentEvent } from '../shared/types'
import { maxPanes } from './settings'
import { BACKGROUND, evictable, layoutGrid } from './grid-layout'
import { feedTerminal, mountTerminal, focusTerminal, disposeTerminal } from './pane-terminal'
import { appendLog } from './pane-log'
import { setPlanTab, refreshTodos } from './left-column'
import { icon, type IconName } from './icons'
import { renderTree, type TreeCtx } from './agent-tree'
import { age, statusSummary } from './tree-model'
import { applyGrid } from './splits'

const agents = new Map<string, Agent>()
const eventBuf = new Map<string, AgentEvent[]>() // history for panes not yet drawn
interface Pane {
  el: HTMLElement
  head: HTMLElement
  log?: HTMLElement
  launched: boolean
}
const panes = new Map<string, Pane>()
let current = ''
let focused = '' // pane the tree highlights
const lostTerm = new Set<string>() // launched agents whose terminal was disposed
const kept = new Set<string>() // launched agents that exited: pane + terminal stay until the owner moves on
const exitCode = new Map<string, number>()
let pinned = '' // agent opened from the tree even though layoutGrid made it a chip
const $ = (id: string): HTMLElement => document.getElementById(id)!

const btn = (label: string, ic: IconName, fn: () => void): HTMLButtonElement => {
  const b = document.createElement('button')
  b.className = 'ib'
  b.title = label
  b.setAttribute('aria-label', label)
  b.append(icon(ic))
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
    // history is kept for every agent, so a pane opened later (or after eviction) is not blank
    const b = eventBuf.get(id) ?? []
    b.push(...events)
    eventBuf.set(id, b.slice(-300))
    const p = panes.get(id)
    if (p?.log) appendLog(p.log, events)
  }
}

export function onPtyExit(id: string, code: number): void {
  const a = agents.get(id)
  if (a && (a.status === 'running' || a.status === 'idle' || a.status === 'needs-you')) {
    exitCode.set(id, code)
    if (panes.has(id)) kept.add(id)
    upsertAgents([{ ...a, status: code === 0 ? 'done' : 'failed' }])
  }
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
  kept.clear()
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

let empty: HTMLElement | undefined
function emptyCell(): HTMLElement {
  if (!empty) {
    empty = document.createElement('div')
    empty.className = 'empty'
    const b = document.createElement('button')
    b.className = 'ghost'
    b.append(icon('plus'), 'New agent')
    b.onclick = () => void newAgent()
    empty.append(b)
  }
  return empty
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

function buildPane(a: Agent): Pane {
  const el = document.createElement('div')
  el.className = 'pane'
  const head = document.createElement('div')
  head.className = 'pane-head'
  const body = document.createElement('div')
  el.append(head, body)
  el.addEventListener('focusin', () => setFocused(a.id))
  const launched = a.kind === 'launched'
  if (launched) {
    body.className = 'pane-term'
    el.addEventListener('mousedown', () => (setFocused(a.id), focusTerminal(a.id)))
    queueMicrotask(() => {
      mountTerminal(a.id, body)
      if (lostTerm.delete(a.id)) feedTerminal(a.id, '\x1b[90m(earlier output not kept)\x1b[0m\r\n')
    })
    return { el, head, launched }
  }
  body.className = 'pane-log'
  el.addEventListener('mousedown', () => setFocused(a.id))
  const buf = eventBuf.get(a.id)
  if (buf) appendLog(body, buf)
  return { el, head, log: body, launched }
}

function setFocused(id: string): void {
  if (focused === id) return
  focused = id
  drawTree()
}

function headParts(head: HTMLElement): Record<'dot' | 'name' | 'acts' | 'r', HTMLElement> {
  if (!head.firstChild) head.append(span('dot', ''), span('name', ''), span('acts', ''), span('r', ''))
  const [dot, name, acts, r] = Array.from(head.children) as HTMLElement[]
  return { dot, name, acts, r }
}

// Updates text in place; the Interrupt/Stop buttons are only rebuilt when the set changes, so keyboard focus survives.
function fillHead(head: HTMLElement, a: Agent): void {
  const h = headParts(head)
  const parent = a.parentId ? agents.get(a.parentId) : undefined
  const title = a.parentId ? 'Subagent of ' + (parent?.title ?? a.parentId.slice(0, 8)) : ''
  if (head.title !== title) head.title = title
  const dot = a.tab === BACKGROUND ? 'var(--faint)' : STATUS_COLOR[a.status]
  if (h.dot.dataset.c !== dot) ((h.dot.dataset.c = dot), (h.dot.style.background = dot))
  if (h.name.textContent !== a.title) h.name.textContent = a.title
  h.name.classList.toggle('m', a.kind !== 'launched')
  const rc = 'r s-' + a.status
  if (h.r.className !== rc) h.r.className = rc
  const code = exitCode.get(a.id)
  const rt =
    a.status === 'needs-you' ? 'waiting for you' : a.status === 'failed' && code !== undefined ? `stopped · exit ${code}` : `${a.status} · ${age(Date.now() - a.lastActivity)}`
  if (h.r.textContent !== rt) h.r.textContent = rt
  const exited = kept.has(a.id)
  h.acts.classList.toggle('keep', exited)
  const dead = a.status === 'done' || a.status === 'failed' // a dead pty never shows Interrupt/Stop
  const sig = exited ? 'exited' : dead ? '' : a.kind === 'launched' ? 'own' : parent?.kind === 'launched' ? 'parent:' + parent.id : ''
  if (h.acts.dataset.sig !== sig) {
    h.acts.dataset.sig = sig
    h.acts.replaceChildren()
    if (exited) {
      const c = document.createElement('button')
      c.className = 'ghost'
      c.textContent = 'Close'
      c.onclick = () => {
        kept.delete(a.id)
        if (pinned === a.id) pinned = '' // else render() re-adds the pinned pane
        render()
        // the button is gone: keep keyboard focus in a header (or the tree), never in a terminal body
        ;($('grid').querySelector<HTMLElement>('.pane-head button') ?? $('agent-tree').querySelector<HTMLElement>('button, [tabindex]'))?.focus()
      }
      h.acts.append(c)
    } else if (a.kind === 'launched') h.acts.append(btn('Interrupt', 'interrupt', () => window.wall.interrupt(a.id)), btn('Stop', 'stop', () => window.wall.stop(a.id)))
    else if (parent?.kind === 'launched') h.acts.append(btn('Stop parent', 'stopParent', () => window.wall.stop(parent.id)))
  }
}

const STATUS_COLOR: Record<Agent['status'], string> = {
  running: 'var(--run)', idle: 'var(--faint)', done: 'var(--faint)', 'needs-you': 'var(--accent)', failed: 'var(--fail)'
}

export function focusAgent(id: string): void {
  const a = agents.get(id)
  if (!a) return
  for (const k of kept) if (k !== id) kept.delete(k)
  current = a.tab
  pinned = id
  focused = id
  render()
  panes.get(id)?.el.scrollIntoView({ block: 'nearest' })
  if (a.kind === 'launched') focusTerminal(id)
}

function treeCtx(): TreeCtx {
  return {
    agents: [...agents.values()],
    tab: current,
    focused,
    onTab: (t) => (kept.clear(), (current = t), (focused = ''), (pinned = ''), render()),
    onAgent: focusAgent,
    redraw: drawTree
  }
}

function drawTree(): void {
  const ctx = treeCtx()
  renderTree($('agent-tree'), ctx)
  refreshTodos()
  $('tree-count').textContent = String(agents.size)
}

export const agentTitle = (id: string): string | undefined => agents.get(id)?.title

// ages in the headers move on without any new agent data
setInterval(() => {
  for (const [id, p] of panes) {
    const a = agents.get(id)
    if (a) fillHead(p.head, a)
  }
}, 30_000)

export function render(): void {
  const keys = tabKeys()
  if (!keys.includes(current)) current = keys[0]
  setPlanTab(current)
  const all = [...agents.values()]
  $('status').textContent = statusSummary(all)
  const laid = layoutGrid(all, current, maxPanes(), kept)
  const ids = laid.panes
  let chips = laid.chips
  const pin = agents.get(pinned)
  if (pin && pin.tab === current && !ids.includes(pinned)) (ids.push(pinned), (chips = chips.filter((c) => c !== pinned)))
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
  const plan = applyGrid(els.length)
  els.forEach((e, i) => (e.style.gridArea = plan.areas[i]))
  const want = els.length ? els : [emptyCell()]
  if (want.length !== grid.children.length || want.some((n, i) => grid.children[i] !== n)) grid.replaceChildren(...want) // keeps focus when unchanged
  for (const id of evictable([...agents.values()], [...panes.keys()], ids)) {
    const p = panes.get(id)
    p?.el.remove()
    panes.delete(id)
    if (p?.launched) (disposeTerminal(id), lostTerm.add(id))
    if (!agents.has(id)) eventBuf.delete(id)
  }
  const chipKey = chips.map((id) => `${id}|${agents.get(id)!.title}|${agents.get(id)!.status}`).join('\n')
  if ($('chips').dataset.k !== chipKey) {
    $('chips').dataset.k = chipKey
    $('chips').replaceChildren(
      ...chips.map((id) => {
        const a = agents.get(id)!
        return span('chip s-' + a.status, `${a.title} (${a.status})`)
      })
    )
  }
  drawTree()
}
