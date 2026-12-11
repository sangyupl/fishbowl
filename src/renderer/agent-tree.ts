import type { Agent } from '../shared/types'
import { BACKGROUND } from './grid-layout'
import { icon } from './icons'
import { foldFinished } from './sidebar-model'
import { buildTree, initialCollapsed, type AgentNode } from './tree-model'

const collapsed = initialCollapsed() // project/agent keys closed (Background starts closed; owner's choices live as long as the app)
const finOpen = new Set<string>() // "N finished" rows the owner opened (closed by default)

const DOT: Record<string, string> = { running: 'var(--run)', idle: 'var(--faint)', done: 'var(--faint)', 'needs-you': 'var(--accent)', failed: 'var(--fail)' }

export interface TreeCtx {
  agents: Agent[]
  tab: string
  focused: string
  onTab(tab: string): void
  onAgent(id: string): void
  redraw(): void
}

interface Entry {
  wrap: HTMLElement
  row: HTMLElement
  tg: HTMLElement
  nm: HTMLElement
  meta: HTMLElement
  dot?: HTMLElement
  kids: HTMLElement
  pick: () => void
  hasKids: boolean
  isOpen: () => boolean
}

const entries = new Map<string, Entry>() // rows are built once per key and updated in place
let cur: TreeCtx
const mk = (tag: string, cls: string, text = ''): HTMLElement => {
  const e = document.createElement(tag)
  e.className = cls
  e.textContent = text
  return e
}
const setText = (e: HTMLElement, t: string): void => void (e.textContent !== t && (e.textContent = t))

function toggle(key: string, fin: boolean, open: boolean): void {
  if (fin) open ? finOpen.add(key) : finOpen.delete(key)
  else open ? collapsed.delete(key) : collapsed.add(key)
  cur.redraw()
}

function entry(key: string, kind: 'proj' | 'agent' | 'fin'): Entry {
  let e = entries.get(key)
  if (e) return e
  const fin = kind === 'fin'
  const wrap = mk('div', 'tn')
  const row = mk('div', 'tr ' + kind)
  row.tabIndex = 0
  row.setAttribute('role', 'treeitem')
  row.dataset.key = key
  const tg = mk('span', 'tg')
  const chev = icon('chev')
  tg.append(chev)
  const nm = mk('span', 'nm')
  const meta = mk('em', '')
  const kids = mk('div', 'kids')
  kids.setAttribute('role', 'group')
  const en: Entry = {
    wrap, row, tg, nm, meta, kids, pick: () => {}, hasKids: false,
    isOpen: () => (fin ? finOpen.has(key) : !collapsed.has(key))
  }
  if (kind === 'proj') row.append(tg, icon('folder'), nm, meta)
  else if (kind === 'agent') {
    en.dot = mk('span', 'dot')
    row.append(tg, en.dot, nm, meta)
  } else row.append(tg, nm)
  tg.onclick = (ev) => (ev.stopPropagation(), toggle(key, fin, !en.isOpen()))
  row.onclick = () => en.pick()
  row.onkeydown = (ev) => {
    if (ev.key === 'Enter' || ev.key === ' ') (ev.preventDefault(), en.pick())
    else if (en.hasKids && ev.key === 'ArrowRight' && !en.isOpen()) (ev.preventDefault(), toggle(key, fin, true))
    else if (en.hasKids && ev.key === 'ArrowLeft' && en.isOpen()) (ev.preventDefault(), toggle(key, fin, false))
  }
  entries.set(key, en)
  return en
}

/** Update one row and attach its (already updated) children; touches the DOM only when something changed. */
function fill(e: Entry, kids: HTMLElement[], pick: () => void): HTMLElement {
  e.pick = pick
  e.hasKids = kids.length > 0
  const open = e.hasKids && e.isOpen()
  e.tg.classList.toggle('open', open)
  if (e.hasKids) e.row.setAttribute('aria-expanded', String(open))
  else e.row.removeAttribute('aria-expanded')
  e.tg.style.visibility = e.hasKids ? '' : 'hidden'
  const want = open ? [e.row, e.kids] : [e.row]
  if (want.length !== e.wrap.children.length || want.some((n, i) => e.wrap.children[i] !== n)) e.wrap.replaceChildren(...want)
  if (open && (kids.length !== e.kids.children.length || kids.some((n, i) => e.kids.children[i] !== n))) e.kids.replaceChildren(...kids)
  return e.wrap
}

function agentRow(n: AgentNode, ctx: TreeCtx, seen: Set<string>): HTMLElement {
  const a = n.agent
  seen.add(a.id)
  const { live, finished } = foldFinished(n.children)
  const kids = live.map((c) => agentRow(c, ctx, seen))
  if (finished.length) kids.push(finRow(a.id, finished, ctx, seen))
  const e = entry(a.id, 'agent')
  e.row.classList.toggle('sel', a.id === ctx.focused)
  e.dot!.style.background = a.tab === BACKGROUND ? 'var(--faint)' : (DOT[a.status] ?? 'var(--faint)')
  setText(e.nm, a.title)
  setText(e.meta, a.status === 'needs-you' ? 'needs you' : '')
  const mc = a.status === 'needs-you' ? 'meta' : ''
  if (e.meta.className !== mc) e.meta.className = mc
  return fill(e, kids, () => ctx.onAgent(a.id))
}

function finRow(parentId: string, finished: AgentNode[], ctx: TreeCtx, seen: Set<string>): HTMLElement {
  const key = 'fin:' + parentId
  seen.add(key)
  const e = entry(key, 'fin')
  setText(e.nm, `${finished.length} finished`)
  const kids = finished.map((c) => agentRow(c, ctx, seen))
  return fill(e, kids, () => toggle(key, true, !e.isOpen()))
}

export function renderTree(host: HTMLElement, ctx: TreeCtx): void {
  cur = ctx
  host.setAttribute('role', 'tree')
  const had = host.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.key : undefined
  const seen = new Set<string>()
  const wraps = buildTree(ctx.agents).map((p) => {
    seen.add(p.tab)
    const kids = p.roots.map((n) => agentRow(n, ctx, seen))
    const e = entry(p.tab, 'proj')
    e.row.classList.toggle('cur', p.tab === ctx.tab)
    setText(e.nm, p.tab)
    return fill(e, kids, () => ctx.onTab(p.tab))
  })
  for (const k of entries.keys()) if (!seen.has(k)) entries.delete(k)
  if (wraps.length !== host.children.length || wraps.some((w, i) => host.children[i] !== w)) host.replaceChildren(...wraps)
  if (had !== undefined && document.activeElement?.closest('#agent-tree') === null) entries.get(had)?.row.focus()
}
