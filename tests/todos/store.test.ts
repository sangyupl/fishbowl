import { describe, it, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { loadTodos } from '../../src/main/todos/store'

const add = (id: string, extra = {}) => JSON.stringify({ op: 'add', id, text: 'T ' + id, created: 1, ...extra })

function runCli(session: string) {
  const file = join(mkdtempSync(join(tmpdir(), 'aw-todo-')), 'sub', 'owner-todos.jsonl')
  const out = execFileSync('node', [resolve('bin/todo.mjs'), 'Weigh rocket B'], {
    env: { ...process.env, FISHBOWL_SESSION: session, FISHBOWL_TODO_FILE: file },
    encoding: 'utf8'
  })
  return { out, lines: readFileSync(file, 'utf8').split('\n').filter(Boolean) }
}

describe('todo store', () => {
  it('fold_records', () => {
    const todos = loadTodos([
      add('a', { sessionId: 's1' }),
      JSON.stringify({ op: 'tick', id: 'a', note: 'done it', doneAt: 2, ts: 2 }),
      JSON.stringify({ op: 'delivery', id: 'a', result: 'delivered', ts: 3 })
    ])
    expect(todos).toEqual([
      { id: 'a', text: 'T a', sessionId: 's1', created: 1, source: 'claude', done: true, note: 'done it', doneAt: 2, delivery: 'delivered' }
    ])
  })

  it('todo_cli_appends', () => {
    const { out, lines } = runCli('s1')
    expect(out.trim()).toBe('to-do added')
    expect(lines).toHaveLength(1)
    const r = JSON.parse(lines[0])
    expect(r).toMatchObject({ op: 'add', text: 'Weigh rocket B', sessionId: 's1' })
    expect(typeof r.id).toBe('string')
    expect(typeof r.created).toBe('number')
  })

  it('empty session stores no sessionId', () => {
    const { lines } = runCli('')
    expect('sessionId' in JSON.parse(lines[0])).toBe(false)
    expect('sessionId' in loadTodos(lines)[0]).toBe(false)
  })

  it('skips malformed lines', () => {
    expect(loadTodos(['{nope', '', add('a')]).map((t) => t.id)).toEqual(['a'])
  })

  it('ignores ticks and deliveries for unknown ids', () => {
    const todos = loadTodos([
      JSON.stringify({ op: 'tick', id: 'zz', ts: 1 }),
      JSON.stringify({ op: 'delivery', id: 'zz', result: 'delivered', ts: 1 }),
      add('a')
    ])
    expect(todos).toHaveLength(1)
    expect(todos[0].done).toBeUndefined()
  })
  it('rejects_forged_and_duplicate_adds', () => {
    const out = loadTodos([
      add('x'),
      JSON.stringify({ op: 'add', id: 'bad', text: { a: 1 }, created: 1 }),
      JSON.stringify({ op: 'tick', id: 'x', ts: 5 }),
      add('x', { text: 'again' })
    ])
    expect(out.map((t) => t.id)).toEqual(['x'])
    expect(out[0]).toMatchObject({ done: true, doneAt: 5, text: 'T x' })
  })
})
