import { appendFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { Todo } from '../../shared/types'

export const TODO_FILE =
  process.env.AGENT_WALL_TODO_FILE || join(process.env.APPDATA ?? '', 'Agent Wall', 'owner-todos.jsonl')

export type TodoRecord =
  | { op: 'add'; id: string; text: string; sessionId?: string; created: number }
  | { op: 'tick'; id: string; note?: string; ts: number }
  | { op: 'delivery'; id: string; result: 'delivered' | 'not-delivered'; ts: number }

/** Append-only so several writers (Claude sessions, the app) never clobber each other. */
export function appendRecord(record: TodoRecord, file: string = TODO_FILE): void {
  mkdirSync(dirname(file), { recursive: true })
  appendFileSync(file, JSON.stringify(record) + '\n')
}

/** Fold file lines by id in file order; bad lines and records for unknown ids are skipped. */
export function loadTodos(lines: string[]): Todo[] {
  const byId = new Map<string, Todo>()
  for (const line of lines) {
    let r: TodoRecord
    try {
      r = JSON.parse(line)
    } catch {
      continue
    }
    if (!r || typeof r !== 'object') continue
    if (r.op === 'add') {
      const t: Todo = { id: r.id, text: r.text, created: r.created, source: 'claude' }
      if (r.sessionId) t.sessionId = r.sessionId
      byId.set(r.id, t)
    } else if (r.op === 'tick') {
      const t = byId.get(r.id)
      if (t) {
        t.done = true
        if (r.note) t.note = r.note
      }
    } else if (r.op === 'delivery') {
      const t = byId.get(r.id)
      if (t) t.delivery = r.result
    }
  }
  return [...byId.values()]
}
