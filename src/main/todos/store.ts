import { appendFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { Todo } from '../../shared/types'

export const TODO_FILE =
  process.env.FISHBOWL_TODO_FILE || join(process.env.APPDATA ?? '', 'Fishbowl', 'owner-todos.jsonl')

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
    if (!r || typeof r !== 'object' || typeof r.id !== 'string') continue
    if (r.op === 'add') {
      if (typeof r.text !== 'string' || typeof r.created !== 'number' || byId.has(r.id)) continue
      if (r.sessionId !== undefined && typeof r.sessionId !== 'string') continue
      const t: Todo = { id: r.id, text: r.text, created: r.created, source: 'claude' }
      if (r.sessionId) t.sessionId = r.sessionId
      byId.set(r.id, t)
    } else if (r.op === 'tick') {
      const t = byId.get(r.id)
      if (t) {
        t.done = true
        t.doneAt = typeof r.ts === 'number' ? r.ts : 0
        if (typeof r.note === 'string' && r.note) t.note = r.note
      }
    } else if (r.op === 'delivery') {
      const t = byId.get(r.id)
      if (t && (r.result === 'delivered' || r.result === 'not-delivered')) t.delivery = r.result
    }
  }
  return [...byId.values()]
}
