import type { PlanUpdate, Todo } from '../shared/types'

const plans = new Map<string, PlanUpdate['plan']>()
let tab = ''

function draw(): void {
  const root = document.getElementById('left-plan')!
  const plan = plans.get(tab)
  if (!plan || !plan.steps.length) {
    const p = document.createElement('div')
    p.className = 'plan-empty'
    p.textContent = 'No plan yet'
    root.replaceChildren(p)
    return
  }
  const h = document.createElement('div')
  h.className = 'plan-list'
  h.textContent = plan.list
  const ul = document.createElement('ul')
  ul.className = 'plan-steps'
  for (const s of plan.steps) {
    const li = document.createElement('li')
    li.className = 'plan-' + s.status
    li.textContent = (s.status === 'doing' ? '▶ ' : '') + s.task
    ul.append(li)
  }
  root.replaceChildren(h, ul)
}

export function showPlans(updates: PlanUpdate[]): void {
  for (const u of updates) plans.set(u.tab, u.plan)
  draw()
}

export function setPlanTab(t: string): void {
  if (t === tab) return
  tab = t
  draw()
}

// ---- owner to-dos ----
const drafts = new Map<string, string>() // typed notes survive a redraw
let todos: Todo[] = []
let showDone = false
let goTo: (agentId: string) => void = () => {}
const DELIVERY_TEXT = { queued: 'waiting for agent…', delivered: 'sent', 'not-delivered': 'not delivered' } as const

function drawTodos(): void {
  const root = document.getElementById('left-todos')!
  const open = todos.filter((t) => !t.done)
  const done = todos.filter((t) => t.done).sort((a, b) => (a.doneAt ?? 0) - (b.doneAt ?? 0)).slice(-5).reverse()
  const h = document.createElement('div')
  h.className = 'todo-head'
  h.textContent = `Your to-dos (${open.length} open)`
  const ul = document.createElement('ul')
  ul.className = 'todo-list'
  for (const t of open) {
    const li = document.createElement('li')
    li.className = 'todo todo-' + t.source
    const row = document.createElement('label')
    row.className = 'todo-row'
    const text = document.createElement('span')
    text.textContent = t.text
    if (t.source === 'permission' || t.source === 'question') {
      const b = document.createElement('button')
      b.textContent = 'Go to agent'
      b.onclick = () => t.sessionId && goTo(t.sessionId)
      li.append(text, b)
    } else {
      const note = document.createElement('input')
      note.className = 'todo-note'
      note.placeholder = 'note (optional)'
      note.value = drafts.get(t.id) ?? ''
      note.oninput = () => drafts.set(t.id, note.value)
      const box = document.createElement('input')
      box.type = 'checkbox'
      box.onchange = () => {
        box.disabled = true
        window.wall.tick(t.id, note.value.trim() || undefined)
        drafts.delete(t.id)
      }
      row.append(box, text)
      li.append(row, note)
    }
    if (t.delivery) {
      const d = document.createElement('div')
      d.className = 'todo-delivery'
      d.textContent = DELIVERY_TEXT[t.delivery]
      li.append(d)
    }
    ul.append(li)
  }
  root.replaceChildren(h, ul)
  if (done.length) {
    const dh = document.createElement('button')
    dh.className = 'todo-done-head'
    dh.textContent = `${showDone ? '▾' : '▸'} Done (${done.length})`
    dh.onclick = () => ((showDone = !showDone), drawTodos())
    const dl = document.createElement('ul')
    dl.className = 'todo-done'
    for (const t of done) {
      const li = document.createElement('li')
      li.textContent = t.text + (t.delivery ? ` (${DELIVERY_TEXT[t.delivery]})` : '')
      dl.append(li)
    }
    root.append(dh)
    if (showDone) root.append(dl)
  }
}

export function showTodos(list: Todo[], goToAgent: (agentId: string) => void): void {
  todos = list
  goTo = goToAgent
  drawTodos()
}
