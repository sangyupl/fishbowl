import type { Agent, Todo } from '../../shared/types'
import type { HookMsg } from '../hooks/server'
import { statusFromHook } from '../hooks/status'
import type { TodoRecord } from './store'

export interface DeliveryDeps {
  registry: { get(id: string): Agent | undefined; all(): Agent[] }
  write(sessionId: string, text: string): boolean
  owns(sessionId: string): boolean
  leadOf(tab: string): Agent | undefined
  append(record: TodoRecord): void
  load(): Todo[] // owner to-dos folded from the file
  onChange?(): void
}

// Strip every control char so an owner note can never add an Enter press (or an escape) to what is typed.
const clean = (s: string): string => s.replace(/[\x00-\x1f\x7f-\x9f\u2028\u2029]+/g, ' ').trim()

export class Delivery {
  private queued = new Map<string, string>() // todo id -> message to type
  private ticked = new Set<string>()
  private sent = new Set<string>() // typed into, no hook back yet: still counts as busy
  private perm: Todo[] = []

  constructor(private d: DeliveryDeps) {}

  /** Owner to-dos from the file plus in-memory permission to-dos, with queued state overlaid. */
  todos(): Todo[] {
    // a ticked to-do with no delivery record and not queued now was cut off (app closed): show it, don't rewrite the file
    const file = this.d.load().map((t) =>
      this.queued.has(t.id) ? { ...t, delivery: 'queued' as const } : t.done && !t.delivery ? { ...t, delivery: 'not-delivered' as const } : t
    )
    return [...file, ...this.perm]
  }

  tick(todoId: string, note?: string): void {
    const t = this.d.load().find((x) => x.id === todoId)
    if (!t || t.source === 'permission' || t.done || this.ticked.has(todoId)) return
    this.ticked.add(todoId)
    const n = note ? clean(note) : ''
    this.d.append({ op: 'tick', id: todoId, ...(n ? { note: n } : {}), ts: Date.now() })
    this.queued.set(todoId, `Owner finished: ${clean(t.text)}.` + (n ? ` Note: ${n}` : ''))
    this.flush()
  }

  onHook(h: HookMsg): void {
    if (h.event === 'UserPromptSubmit' || h.event === 'SessionStart') this.sent.delete(h.sessionId)
    const s = statusFromHook(h)
    if (h.event === 'Notification' && s === 'needs-you') this.addPermission(h)
    else if (h.event !== 'Notification') {
      for (const p of this.perm) if (p.sessionId === h.sessionId && !p.done) ((p.done = true), (p.doneAt = Date.now()))
      this.perm = this.perm.filter((p) => !p.done).concat(this.perm.filter((p) => p.done).slice(-5))
    }
    this.flush(h.sessionId, s)
    this.d.onChange?.()
  }

  private addPermission(h: HookMsg): void {
    this.perm = this.perm.filter((p) => !(p.sessionId === h.sessionId && !p.done)) // one open per agent
    const title = this.d.registry.get(h.sessionId)?.title
    this.perm.push({
      id: `perm:${h.sessionId}:${Date.now()}`,
      text: `${title ? title + ': ' : ''}${h.message ? clean(h.message) : 'needs you'}`,
      sessionId: h.sessionId,
      created: Date.now(),
      source: 'permission'
    })
  }

  private target(t: Todo, dead: Set<string>): Agent | undefined {
    const live = (a?: Agent): boolean => !!a && !dead.has(a.id) && a.kind === 'launched' && a.status !== 'done' && a.status !== 'failed'
    const own = t.sessionId ? this.d.registry.get(t.sessionId) : undefined
    if (own && live(own)) return own
    const recent = this.d.registry
      .all()
      .filter((a) => live(a))
      .sort((a, b) => b.lastActivity - a.lastActivity)[0]
    const tab = own ? own.tab : recent?.tab
    const lead = tab ? this.d.leadOf(tab) : undefined
    return lead && live(lead) ? lead : undefined
  }

  /** Re-resolve queued ticks (e.g. a target exited); ones with no target become not-delivered. */
  resolve(): void {
    this.flush()
  }

  /** App closing: nothing queued will ever be typed. */
  shutdown(): void {
    for (const id of this.queued.keys()) this.d.append({ op: 'delivery', id, result: 'not-delivered', ts: Date.now() })
    this.queued.clear()
  }

  // hookSession/hookStatus: the hook just seen is newer than the registry's copy of that session.
  private flush(hookSession?: string, hookStatus?: string): void {
    const all = this.d.load()
    const dead = new Set<string>() // targets whose write failed this pass
    for (const [id, msg] of [...this.queued]) {
      const t = all.find((x) => x.id === id)
      for (;;) {
        const a = t && this.target(t, dead)
        if (!a) {
          this.queued.delete(id)
          this.d.append({ op: 'delivery', id, result: 'not-delivered', ts: Date.now() })
          break
        }
        const status = a.id === hookSession && hookStatus ? hookStatus : a.status
        if (status !== 'idle' || this.sent.has(a.id)) break // never type while running or at a prompt
        let ok = false
        try {
          ok = this.d.write(a.id, msg)
        } catch {
          ok = false
        }
        if (!ok) {
          dead.add(a.id)
          continue // re-resolve: fallback or not-delivered
        }
        this.queued.delete(id)
        this.sent.add(a.id)
        this.d.append({ op: 'delivery', id, result: 'delivered', ts: Date.now() })
        // Enter as its own write so the TUI sees a keypress, not a paste ending in a newline
        setTimeout(() => {
          if (this.d.owns(a.id)) this.d.write(a.id, '\r')
        }, 150)
        break
      }
    }
    this.d.onChange?.()
  }
}
