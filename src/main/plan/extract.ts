import type { AgentEvent, PlanStep } from '../../shared/types'

type Status = PlanStep['status']
const STATUSES: Status[] = ['todo', 'doing', 'done', 'dropped']
const TODO_MAP: Record<string, Status> = { pending: 'todo', in_progress: 'doing', completed: 'done' }

const asObj = (v: unknown): Record<string, any> | null => {
  if (typeof v === 'string') {
    try { v = JSON.parse(v) } catch { return null }
  }
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, any>) : null
}

/** Latest plan from a session's events: work_state_write items, or TodoWrite as fallback. Null if none. */
export function extractPlan(events: AgentEvent[]): { list: string; steps: PlanStep[] } | null {
  let list: string | null = null
  let steps: PlanStep[] = []
  for (const e of events) {
    if (e.kind !== 'tool_use') continue
    const input = asObj(e.input)
    if (!input) continue
    if (e.name.endsWith('work_state_write')) {
      const f = asObj(input.fields)
      if (typeof input.list !== 'string' || !f || typeof f.task !== 'string' || !f.task) continue
      if (!STATUSES.includes(f.status)) continue
      if (list !== input.list) { list = input.list; steps = [] }
      const found = steps.find((s) => s.task === f.task)
      if (found) found.status = f.status
      else steps.push({ list, task: f.task, status: f.status })
    } else if (e.name === 'TodoWrite' && Array.isArray(input.todos)) {
      list = 'todos'
      steps = input.todos
        .filter((t: any) => t && typeof t.content === 'string' && TODO_MAP[t.status])
        .map((t: any) => ({ list: 'todos', task: t.content, status: TODO_MAP[t.status] }))
    }
  }
  return list === null ? null : { list, steps }
}
