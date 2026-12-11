import type { Layout, LayoutPatch } from '../shared/types'
import { PANE_MIN_H, PANE_MIN_W, SECTION_MIN, SIDEBAR_MAX, SIDEBAR_MIN, STEP } from '../shared/layout-limits'
import { gridPlan } from './grid-layout'
import { holdRefit } from './pane-terminal'
import { clamp, cumulative, equalFr, fitFractions, fitSectionHeights, maxSection, boundaryRange, setBoundary, splitterSpans } from './splitter-model'

const $ = (id: string): HTMLElement => document.getElementById(id)!
let layout: Layout = { secs: {}, grid: {} }

// ---- saving: small patches, merged and sent after the owner stops moving things ----
let pending: LayoutPatch = {}
let timer: ReturnType<typeof setTimeout> | undefined
function persist(p: LayoutPatch): void {
  pending = { ...pending, ...p, secs: { ...pending.secs, ...p.secs }, grid: { ...pending.grid, ...p.grid } }
  clearTimeout(timer)
  timer = setTimeout(flush, 300)
}
function flush(): void {
  clearTimeout(timer)
  if (!Object.keys(pending).length) return
  const send = pending
  pending = {}
  void window.wall.setLayout(send).catch(() => {})
}
window.addEventListener('beforeunload', flush)

// ---- one splitter: drag, arrow keys, double-click ----
interface Range { value: number; min: number; max: number }
interface Cfg {
  axis: 'x' | 'y'
  label: string
  range: () => Range
  move: (px: number) => void // live: CSS variables only
  commit: () => void // after release / key: save
  reset: () => void
  begin?: () => void // drag start: cache sizes so moves read no layout
  done?: () => void
}
const ariaFns = new WeakMap<HTMLElement, () => void>()
let endDrag: (() => void) | null = null // the drag in progress, if any
const dragging = (): boolean => document.body.classList.contains('dragging')
function attach(el: HTMLElement, c: Cfg): void {
  el.tabIndex = 0
  el.setAttribute('role', 'separator')
  el.setAttribute('aria-orientation', c.axis === 'x' ? 'vertical' : 'horizontal')
  el.setAttribute('aria-label', c.label)
  const aria = (): void => {
    const r = c.range()
    el.setAttribute('aria-valuenow', String(Math.round(r.value)))
    el.setAttribute('aria-valuemin', String(Math.round(r.min)))
    el.setAttribute('aria-valuemax', String(Math.round(Math.max(r.min, r.max))))
  }
  ariaFns.set(el, aria)
  aria()
  el.addEventListener('focus', aria)
  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || endDrag) return
    e.preventDefault()
    el.setPointerCapture(e.pointerId)
    c.begin?.()
    const r0 = c.range()
    const at = (ev: PointerEvent): number => (c.axis === 'x' ? ev.clientX : ev.clientY)
    const start = at(e)
    el.classList.add('on')
    document.body.classList.add('dragging', c.axis === 'x' ? 'dx' : 'dy')
    holdRefit(true) // xterm refits once, on release
    const mv = (ev: PointerEvent): void => c.move(clamp(r0.value + at(ev) - start, r0.min, r0.max))
    // idempotent: pointer up / cancel / lost capture (element removed) / blur / Escape all end the drag
    const end = (): void => {
      if (endDrag !== end) return
      endDrag = null
      el.removeEventListener('pointermove', mv)
      el.removeEventListener('pointerup', end)
      el.removeEventListener('pointercancel', end)
      el.removeEventListener('lostpointercapture', end)
      window.removeEventListener('blur', end)
      window.removeEventListener('keydown', esc, true)
      el.classList.remove('on')
      document.body.classList.remove('dragging', 'dx', 'dy')
      c.commit()
      c.done?.()
      refitGrid() // the grid may have been squeezed by a sidebar drag
      holdRefit(false)
      refreshAria()
    }
    const esc = (ev: KeyboardEvent): void => {
      if (ev.key !== 'Escape') return
      ev.stopPropagation()
      end()
    }
    endDrag = end
    el.addEventListener('pointermove', mv)
    el.addEventListener('pointerup', end)
    el.addEventListener('pointercancel', end)
    el.addEventListener('lostpointercapture', end)
    window.addEventListener('blur', end)
    window.addEventListener('keydown', esc, true)
  })
  el.addEventListener('keydown', (e) => {
    const keys: Record<string, number> = c.axis === 'x' ? { ArrowLeft: -1, ArrowRight: 1 } : { ArrowUp: -1, ArrowDown: 1 }
    const d = keys[e.key]
    if (!d || endDrag) return
    e.preventDefault()
    const r = c.range()
    holdRefit(true)
    c.move(clamp(r.value + d * STEP, r.min, r.max))
    c.commit()
    refitGrid()
    holdRefit(false)
    refreshAria()
  })
  el.addEventListener('dblclick', () => {
    holdRefit(true)
    c.reset()
    refitGrid()
    holdRefit(false)
    refreshAria()
  })
}
const refreshAria = (): void => {
  for (const el of [$('split-sb'), $('split-plan'), $('split-todos'), ...Array.from(overlay.children)]) ariaFns.get(el as HTMLElement)?.()
}

// ---- sidebar width ----
const left = $('left')
const sidebarMax = (): number => Math.max(SIDEBAR_MIN, Math.min(SIDEBAR_MAX, window.innerWidth - 320))
attach($('split-sb'), {
  axis: 'x',
  label: 'Resize sidebar',
  range: () => ({ value: left.offsetWidth, min: SIDEBAR_MIN, max: sidebarMax() }),
  move: (v) => left.style.setProperty('--sb-w', v + 'px'),
  commit: () => persist({ sidebar: Math.round(left.offsetWidth) }),
  reset: () => (left.style.removeProperty('--sb-w'), persist({ sidebar: null }))
})

// ---- sidebar sections: the splitter under Plan / To-dos sets that section's height; Agents takes the rest ----
const sections = [
  { key: 'plan' as const, sec: $('left-plan'), split: $('split-plan'), label: 'Resize Plan' },
  { key: 'todos' as const, sec: $('left-todos'), split: $('split-todos'), label: 'Resize To-dos' }
]
// Splitters take no layout space (4 px tall, -2 px margins), so the column is: sections + Agents + footer.
const room = (): number => left.clientHeight - $('left-foot').offsetHeight
const othersHeight = (self: HTMLElement): number => sections.reduce((n, s) => n + (s.sec === self || s.sec.hidden ? 0 : s.sec.offsetHeight), 0)
for (const s of sections)
  attach(s.split, {
    axis: 'y',
    label: s.label,
    range: () => ({ value: s.sec.offsetHeight, min: SECTION_MIN, max: maxSection(room(), othersHeight(s.sec)) }),
    move: (v) => setSecHeight(s, v),
    commit: () => persist({ secs: { [s.key]: Math.round(s.sec.offsetHeight) } }),
    reset: () => (setSecHeight(s, undefined), persist({ secs: { [s.key]: null } }))
  })
const setSecHeight = (s: (typeof sections)[number], h: number | undefined): void => {
  s.sec.style.height = h ? h + 'px' : ''
  s.sec.style.maxHeight = h ? 'none' : ''
}
// Saved heights are re-clamped whenever the column changes size or a section appears, so Agents and the footer never get squeezed.
export function fitSections(): void {
  if (dragging()) return
  const vis = sections.filter((s) => !s.sec.hidden && s.sec.style.height)
  if (!vis.length) return
  const fixed = sections.reduce((n, s) => n + (s.sec.hidden || s.sec.style.height ? 0 : s.sec.offsetHeight), 0)
  const next = fitSectionHeights(vis.map((s) => parseFloat(s.sec.style.height)), room() - fixed)
  vis.forEach((s, i) => setSecHeight(s, next[i]))
}
new ResizeObserver(() => (fitSections(), refreshAria())).observe(left)
for (const s of sections) new MutationObserver(fitSections).observe(s.sec, { attributes: true, attributeFilter: ['hidden'] })

// ---- pane grid ----
const grid = $('grid')
const overlay = $('splits')
interface GridState { cols: number[]; rows: number[] }
const gridState = new Map<string, GridState>()
let shape = '' // pane count the current splitters were built for

function state(n: number, cols: number, rows: number): GridState {
  const key = String(n)
  let st = gridState.get(key)
  if (!st) {
    const s = layout.grid[key]
    st = s && s.cols.length === cols && s.rows.length === rows ? { cols: s.cols.slice(), rows: s.rows.slice() } : { cols: equalFr(cols), rows: equalFr(rows) }
    gridState.set(key, st)
  }
  return st
}

function applyVars(st: GridState, fit: boolean): void {
  if (fit) {
    st.cols = fitFractions(st.cols, grid.clientWidth, PANE_MIN_W)
    st.rows = fitFractions(st.rows, grid.clientHeight, PANE_MIN_H)
  }
  const s = grid.style
  st.cols.forEach((f, i) => s.setProperty('--c' + i, (f * 100).toFixed(4) + 'fr'))
  st.rows.forEach((f, i) => s.setProperty('--r' + i, (f * 100).toFixed(4) + 'fr'))
  cumulative(st.cols).forEach((f, i) => overlay.style.setProperty('--x' + i, String(f)))
  cumulative(st.rows).forEach((f, i) => overlay.style.setProperty('--y' + i, String(f)))
}
// re-clamp the current shape to the grid's present size (after window / sidebar resize)
function refitGrid(): void {
  if (!shape) return
  const n = Number(shape)
  const p = gridPlan(n)
  applyVars(state(n, p.cols, p.rows), true)
}

const saveGrid = (n: number, st: GridState): void =>
  persist({ grid: { [String(n)]: { cols: st.cols.map((f) => Math.round(f * 1e5) / 1e5), rows: st.rows.map((f) => Math.round(f * 1e5) / 1e5) } } })

// Called from render(): sets the grid template for n panes and (only when n changes) rebuilds the splitters.
export function applyGrid(n: number): GridPlan {
  const plan = gridPlan(n)
  const st = state(n, plan.cols, plan.rows)
  grid.style.gridTemplateColumns = st.cols.map((_, i) => `minmax(0,var(--c${i}))`).join(' ')
  grid.style.gridTemplateRows = st.rows.map((_, i) => `minmax(0,var(--r${i}))`).join(' ')
  applyVars(st, shape !== String(n)) // clamping reads layout: only when the shape changes (window resize has refitGrid)
  if (shape !== String(n)) {
    endDrag?.() // a splitter about to be replaced must not leave a drag hanging
    shape = String(n)
    overlay.replaceChildren(
      ...splitterSpans(plan).map((sp) => {
        const el = document.createElement('div')
        const col = sp.axis === 'col'
        el.className = 'split g ' + (col ? 'v' : 'h')
        el.style.cssText = col
          ? `left:calc(var(--x${sp.b})*100% - 2px);top:calc(var(--y${sp.from})*100%);height:calc((var(--y${sp.to}) - var(--y${sp.from}))*100%)`
          : `top:calc(var(--y${sp.b})*100% - 2px);left:calc(var(--x${sp.from})*100%);width:calc((var(--x${sp.to}) - var(--x${sp.from}))*100%)`
        const key = col ? 'cols' : 'rows'
        let cached: number | undefined // read once per drag, not per move
        const total = (): number => cached ?? (col ? grid.clientWidth : grid.clientHeight)
        const min = col ? PANE_MIN_W : PANE_MIN_H
        attach(el, {
          axis: col ? 'x' : 'y',
          label: col ? 'Resize panes, columns' : 'Resize panes, rows',
          range: () => boundaryRange(st[key], sp.b, total(), min),
          move: (v) => ((st[key] = setBoundary(st[key], sp.b, v, total(), min)), applyVars(st, false)),
          begin: () => (cached = col ? grid.clientWidth : grid.clientHeight),
          done: () => (cached = undefined),
          commit: () => saveGrid(n, st),
          reset: () => {
            st.cols = equalFr(st.cols.length)
            st.rows = equalFr(st.rows.length)
            applyVars(st, false)
            persist({ grid: { [String(n)]: null } }) // this shape's entry is dropped
          }
        })
        return el
      })
    )
  }
  return plan
}
type GridPlan = ReturnType<typeof gridPlan>

// window resize: re-clamp the grid and the sidebar (cheap, and not while dragging)
new ResizeObserver(() => {
  if (dragging()) return
  refitGrid()
  refreshAria()
}).observe(grid)
window.addEventListener('resize', () => {
  if (left.offsetWidth > sidebarMax()) left.style.setProperty('--sb-w', sidebarMax() + 'px')
})

// ---- restore ----
export async function initLayout(): Promise<void> {
  try {
    layout = await window.wall.getLayout()
  } catch {
    return // defaults
  }
  if (layout.sidebar) left.style.setProperty('--sb-w', clamp(layout.sidebar, SIDEBAR_MIN, sidebarMax()) + 'px')
  for (const s of sections) setSecHeight(s, layout.secs[s.key])
  gridState.clear()
  shape = ''
  fitSections()
  refreshAria()
}
