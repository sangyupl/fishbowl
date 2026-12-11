import type { PlanUpdate, Todo } from '../shared/types'
import { icon } from './icons'
import { listedTodos, stepState, todoSubline, visibleSections, type StepState } from './sidebar-model'

const $ = (id: string): HTMLElement => document.getElementById(id)!
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag)
  e.className = cls
  e.textContent = text
  return e
}
const setText = (e: Node, t: string): void => void (e.textContent !== t && (e.textContent = t))

// ---- plan ----
const plans = new Map<string, PlanUpdate['plan']>()
let tab = ''
const planHead = { title: el('span', '', 'Plan'), n: el('span', 'n') }
const planList = el('ul', 'plan')
let planReady = false

function mark(s: StepState): HTMLElement {
  const m = el('span', 'mk')
  if (s === 'done') m.append(icon('check'))
  else m.append(el('i', s === 'later' ? 'o' : ''))
  return m
}

function drawPlan(): void {
  const root = $('left-plan')
  const steps = plans.get(tab)?.steps ?? []
  root.hidden = !visibleSections(steps, []).plan
  if (root.hidden) return
  if (!planReady) {
    planReady = true
    const h = el('div', 'sec-h')
    h.append(planHead.title, planHead.n)
    const b = el('div', 'sec-b')
    b.append(planList)
    root.append(h, b)
  }
  setText(planHead.n, `${steps.filter((s) => stepState(s.status) === 'done').length} of ${steps.length}`)
  while (planList.children.length > steps.length) planList.lastElementChild!.remove()
  steps.forEach((s, i) => {
    const st = stepState(s.status)
    let li = planList.children[i] as HTMLElement | undefined
    if (!li) planList.append((li = el('li')))
    if (li.dataset.state !== st) {
      li.dataset.state = st
      li.className = st
      li.replaceChildren(mark(st), el('span', '', s.task))
    } else setText(li.lastChild!, s.task)
  })
}

export function showPlans(updates: PlanUpdate[]): void {
  for (const u of updates) plans.set(u.tab, u.plan)
  drawPlan()
}

export function setPlanTab(t: string): void {
  if (t === tab) return
  tab = t
  drawPlan()
}

// ---- owner to-dos ----
interface Row {
  li: HTMLElement
  text: HTMLElement
  box: HTMLInputElement
  sub: HTMLElement
  subText: Text
  go: HTMLButtonElement
  note: HTMLInputElement
  id: string
  sessionId?: string
}
const drafts = new Map<string, string>() // typed notes survive a redraw
const rows = new Map<string, Row>() // keyed by to-do id; rows are updated in place
let todos: Todo[] = []
let goTo: (agentId: string) => void = () => {}
let nameOf: (agentId: string) => string | undefined = () => undefined
let todosReady = false
const todoHead = { n: el('span', 'n') }
const todoList = el('div', 'todo-list')

function buildRow(t: Todo): Row {
  const li = el('div', 'todo')
  const box = el('input')
  box.type = 'checkbox'
  const text = el('span', 't')
  const sub = el('span', 's')
  const subText = document.createTextNode('')
  const go = el('button', 'go', 'Go to agent')
  go.append(icon('arrow'))
  sub.append(subText, go)
  const note = el('input', 'f note')
  note.placeholder = 'Note (optional)'
  const r: Row = { li, text, box, sub, subText, go, note, id: t.id }
  note.oninput = () => (drafts.set(r.id, note.value), li.classList.toggle('has-note', !!note.value))
  box.onchange = () => {
    box.disabled = true
    window.wall.tick(r.id, note.value.trim() || undefined)
    drafts.delete(r.id)
  }
  go.onclick = () => r.sessionId && goTo(r.sessionId)
  li.append(box, text, sub, note)
  return r
}

function drawTodos(): void {
  const root = $('left-todos')
  const open = todos.filter((t) => !t.done)
  const listed = listedTodos(todos)
  root.hidden = !visibleSections(undefined, todos).todos
  if (root.hidden) return
  if (!todosReady) {
    todosReady = true
    const h = el('div', 'sec-h', 'To-dos')
    h.append(todoHead.n)
    const b = el('div', 'sec-b')
    b.append(todoList)
    root.append(h, b)
  }
  setText(todoHead.n, String(open.length))
  const seen = new Set<string>()
  const els = listed.map((t) => {
    seen.add(t.id)
    let r = rows.get(t.id)
    if (!r) rows.set(t.id, (r = buildRow(t)))
    r.sessionId = t.sessionId
    setText(r.text, t.text)
    if (t.done) r.box.checked = true
    r.box.disabled = t.source !== 'claude' || !!t.done || r.box.checked // agent-raised items clear themselves; a ticked box stays locked until main answers
    r.li.classList.toggle('need', t.source !== 'claude')
    r.li.classList.toggle('pending', !!t.done)
    const sub = todoSubline(t, t.sessionId ? nameOf(t.sessionId) : undefined)
    r.sub.hidden = !sub
    if (sub) {
      if (r.subText.data !== sub.text + (sub.goTo ? ' · ' : '')) r.subText.data = sub.text + (sub.goTo ? ' · ' : '')
      r.go.hidden = !sub.goTo
    }
    const draft = drafts.get(t.id) ?? t.note ?? ''
    if (r.note !== document.activeElement && r.note.value !== draft) r.note.value = draft
    r.li.classList.toggle('has-note', !!draft)
    return r.li
  })
  for (const id of rows.keys()) if (!seen.has(id)) rows.delete(id)
  const cur = todoList.children
  if (cur.length !== els.length || els.some((e, i) => cur[i] !== e)) todoList.replaceChildren(...els)
}

/** Re-run with the latest agent names (called from the tree redraw). */
export const refreshTodos = (): void => drawTodos()

export function showTodos(list: Todo[], goToAgent: (agentId: string) => void, agentName?: (id: string) => string | undefined): void {
  todos = list
  goTo = goToAgent
  if (agentName) nameOf = agentName
  drawTodos()
}
