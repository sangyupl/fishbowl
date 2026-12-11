import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { Delivery } from '../../src/main/todos/delivery'
import type { Agent, Todo } from '../../src/shared/types'
import type { HookMsg } from '../../src/main/hooks/server'
import type { TodoRecord } from '../../src/main/todos/store'

const ag = (id: string, o: Partial<Agent> = {}): Agent => ({
  id, kind: 'launched', steerable: true, title: id, tab: 'T', status: 'running', filePath: '', lastActivity: 1, ...o
})

let failWrite = false
beforeEach(() => ((failWrite = false), vi.useFakeTimers()))
afterEach(() => vi.useRealTimers())

function setup(agents: Agent[], todos: Todo[]) {
  const map = new Map(agents.map((a) => [a.id, a]))
  const writes: [string, string][] = []
  const records: TodoRecord[] = []
  const d = new Delivery({
    registry: { get: (id) => map.get(id), all: () => [...map.values()] },
    write: (id, t) => (failWrite ? false : (writes.push([id, t]), true)),
    owns: (id) => map.has(id),
    leadOf: (tab) => [...map.values()].find((a) => a.tab === tab && a.kind === 'launched'),
    append: (r) => {
      records.push(r)
      if (r.op === 'tick') todos.find((t) => t.id === r.id)!.done = true
    },
    load: () => todos
  })
  const hook = (event: HookMsg['event'], sessionId: string, notificationType?: string): void => {
    const a = map.get(sessionId)
    if (a) a.status = event === 'Stop' ? 'idle' : event === 'Notification' ? (notificationType?.includes('permission') ? 'needs-you' : 'idle') : 'running'
    d.onHook({ event, sessionId, notificationType })
  }
  return { d, writes, records, hook, map }
}
const todo = (o: Partial<Todo> = {}): Todo => ({ id: 'a', text: 'Sign the form', created: 1, source: 'claude', sessionId: 's1', ...o })

describe('Delivery', () => {
  it('holds_until_idle', () => {
    const { d, writes, hook } = setup([ag('s1')], [todo()])
    d.tick('a', 'ok\r\nEXTRA')
    expect(writes).toEqual([])
    expect(d.todos().find((t) => t.id === 'a')!.delivery).toBe('queued')
    hook('Stop', 's1')
    expect(writes).toEqual([['s1', 'Owner finished: Sign the form. Note: ok EXTRA']])
    vi.advanceTimersByTime(200)
    expect(writes[1]).toEqual(['s1', '\r'])
    d.tick('a')
    hook('Stop', 's1')
    expect(writes.length).toBe(2)
  })

  it('skips_Enter_if_a_prompt_appears_in_the_window', () => {
    const { d, writes, hook, map } = setup([ag('s1')], [todo()])
    d.tick('a')
    hook('Stop', 's1')
    expect(writes.length).toBe(1)
    map.get('s1')!.status = 'needs-you'
    vi.advanceTimersByTime(200)
    expect(writes.length).toBe(1)
  })

  it('never_delivers_on_permission_prompt', () => {
    const { d, writes, hook } = setup([ag('s1')], [todo()])
    d.tick('a')
    hook('Notification', 's1', 'permission_prompt')
    expect(writes).toEqual([])
    hook('Stop', 's1')
    expect(writes).toEqual([['s1', 'Owner finished: Sign the form.']])
  })

  it('falls_back_to_lead', () => {
    const { d, writes, records } = setup(
      [ag('s1', { kind: 'outside', steerable: false, status: 'idle' }), ag('s2', { status: 'idle' })],
      [todo()]
    )
    d.tick('a')
    expect(writes).toEqual([['s2', 'Owner finished: Sign the form.']])
    expect(records.map((r) => r.op)).toEqual(['tick', 'delivery'])
  })

  it('no_session_not_delivered', () => {
    const { d, writes, records } = setup([ag('s2', { status: 'idle' })], [todo({ sessionId: undefined })])
    d.tick('a')
    expect(writes).toEqual([])
    expect(records.at(-1)).toMatchObject({ op: 'delivery', result: 'not-delivered' })
  })

  it('not_delivered_without_lead', () => {
    const { d, writes, records } = setup([ag('s1', { kind: 'outside', steerable: false, status: 'idle' })], [todo()])
    d.tick('a')
    expect(writes).toEqual([])
    expect(records.at(-1)).toMatchObject({ op: 'delivery', result: 'not-delivered' })
  })

  it('permission_todos_are_not_tickable', () => {
    const { d, writes, hook } = setup([ag('s1', { status: 'idle' })], [])
    hook('Notification', 's1', 'permission_prompt')
    const p = d.todos().find((t) => t.source === 'permission')!
    expect(p).toBeTruthy()
    d.tick(p.id)
    expect(writes).toEqual([])
    hook('UserPromptSubmit', 's1')
    expect(d.todos().find((t) => t.id === p.id)!.done).toBe(true)
  })

  it('write_failure_is_not_delivered', () => {
    const { d, records } = setup([ag('s1', { status: 'idle' })], [todo()])
    failWrite = true
    d.tick('a')
    expect(records.at(-1)).toMatchObject({ op: 'delivery', result: 'not-delivered' })
  })

  it('late_hooks_do_not_clear_sent', () => {
    const { d, writes, hook } = setup([ag('s1', { status: 'idle' })], [todo(), todo({ id: 'b', text: 'B' })])
    d.tick('a')
    d.tick('b')
    hook('Notification', 's1', 'idle_prompt')
    hook('Stop', 's1')
    expect(writes.filter((w) => w[1] !== '\r').length).toBe(1)
    hook('UserPromptSubmit', 's1')
    hook('Stop', 's1')
    expect(writes.filter((w) => w[1] !== '\r').length).toBe(2)
  })

  it('shutdown_and_exit_resolve_queued', () => {
    const { d, records, map } = setup([ag('s1')], [todo()])
    d.tick('a')
    map.get('s1')!.status = 'failed'
    d.resolve()
    expect(records.at(-1)).toMatchObject({ result: 'not-delivered' })
    const x = setup([ag('s1')], [todo()])
    x.d.tick('a')
    x.d.shutdown()
    expect(x.records.at(-1)).toMatchObject({ result: 'not-delivered' })
  })

  it('ticked_without_record_shows_not_delivered', () => {
    const { d } = setup([ag('s1')], [todo({ done: true })])
    expect(d.todos()[0].delivery).toBe('not-delivered')
  })
})
