// Usage: node bin/todo.mjs "<text>" -- appends one owner to-do record.
import { appendFileSync, mkdirSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { dirname, join } from 'node:path'

const text = process.argv.slice(2).join(' ').trim()
if (!text) {
  console.error('usage: node todo.mjs "<text>"')
  process.exit(1)
}
const file = process.env.AGENT_WALL_TODO_FILE || join(process.env.APPDATA ?? '', 'Agent Wall', 'owner-todos.jsonl')
const record = { op: 'add', id: randomUUID(), text, created: Date.now() }
if (process.env.AGENT_WALL_SESSION) record.sessionId = process.env.AGENT_WALL_SESSION
mkdirSync(dirname(file), { recursive: true })
appendFileSync(file, JSON.stringify(record) + '\n')
console.log('to-do added')
