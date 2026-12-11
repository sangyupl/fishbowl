import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import type { Agent, AgentEvent, AgentStatus } from '../../shared/types'
import type { WatchEvent } from '../watch/watcher'
import { classify } from './classify'
import { isFreeCookCommand, linkFreeCook } from './link-free-cooks'

export const STALE_MS = 10 * 60_000
const CANDIDATE_KEEP_MS = 15 * 60_000

type Extra = { firstMeta?: { cwd?: string; entrypoint?: string }; cookLinked?: boolean; titled?: boolean }
type Call = { sessionId: string; command: string; ts: number }

export class Registry extends EventEmitter {
  private agents = new Map<string, Agent>()
  private extra = new Map<string, Extra>()
  private launched = new Map<string, string>() // sessionId -> tab
  private calls: Call[] = []
  private pendingCooks = new Map<string, { prompt: string; ts: number }>()
  private now: () => number
  private profiles: string[]
  private created: number

  constructor(opts: { now?: () => number; freeCookProfiles?: string[] } = {}) {
    super()
    this.profiles = opts.freeCookProfiles ?? []
    this.now = opts.now ?? Date.now
    this.created = this.now()
  }

  get(id: string): Agent | undefined {
    return this.agents.get(id)
  }

  all(): Agent[] {
    return [...this.agents.values()]
  }

  // Plan source for a tab: first-seen launched session, else the most recently active non-subagent.
  leadOf(tab: string): Agent | undefined {
    if (tab === 'Background') return undefined
    const inTab = this.all().filter((a) => a.tab === tab && a.kind !== 'subagent' && a.kind !== 'freecook')
    return (
      inTab.find((a) => a.kind === 'launched') ??
      inTab.reduce<Agent | undefined>((b, a) => (!b || a.lastActivity > b.lastActivity ? a : b), undefined)
    )
  }

  markLaunched(sessionId: string, tab: string): void {
    this.launched.set(sessionId, tab)
    const a = this.agents.get(sessionId)
    if (a) {
      a.kind = 'launched'
      a.steerable = true
      a.tab = tab
      this.emit('agent-updated', a)
    }
  }

  setStatus(id: string, s: AgentStatus): void {
    const a = this.agents.get(id)
    if (!a || a.status === s) return
    a.status = s
    this.emit('agent-updated', a)
  }

  upsertFromWatch(e: WatchEvent, events: AgentEvent[], meta?: object): void {
    const isSub = e.type !== 'session'
    const id = isSub ? `${e.sessionId}/${e.agentId}` : e.sessionId
    let a = this.agents.get(id)
    const isNew = !a
    if (!a) {
      let mtime: number
      try {
        mtime = fs.statSync(e.path).mtimeMs
      } catch {
        return
      }
      if (mtime < this.created - STALE_MS) return
      const kind = this.inFreeCookProfile(e.path)
        ? 'freecook'
        : isSub
          ? 'subagent'
          : this.launched.has(e.sessionId)
            ? 'launched'
            : 'outside'
      a = {
        id,
        kind,
        steerable: kind === 'launched',
        parentId: isSub ? e.sessionId : undefined,
        title: isSub ? e.agentId! : id,
        tab: isSub ? (this.agents.get(e.sessionId)?.tab ?? 'home') : this.launched.get(e.sessionId) ?? 'home',
        status: 'running',
        filePath: e.type === 'subagent-meta' ? e.path.replace(/\.meta\.json$/, '.jsonl') : e.path,
        lastActivity: 0
      }
      this.agents.set(id, a)
      this.extra.set(id, {})
    }
    const x = this.extra.get(id)!
    let changed = false

    if (meta) {
      const m = meta as { description?: string; model?: string; finished?: boolean }
      if (m.description && a.title !== m.description) (a.title = m.description), (changed = true)
      if (m.model && a.model !== m.model) (a.model = m.model), (changed = true)
      const st: AgentStatus = m.finished ? 'done' : 'running'
      if (a.status !== st) (a.status = st), (changed = true)
    }

    let lastTs = 0
    let newCall = false
    for (const ev of events) {
      lastTs = Math.max(lastTs, ev.ts)
      if (ev.kind === 'meta' && !x.firstMeta) {
        x.firstMeta = { cwd: ev.cwd, entrypoint: ev.entrypoint }
        if (!isSub && a.kind !== 'launched') changed = this.retab(a, x) || changed
      } else if (ev.kind === 'tool_use' && ev.name === 'Bash') {
        const c = (ev.input as { command?: unknown } | null)?.command
        if (typeof c === 'string' && isFreeCookCommand(c, this.profiles))
          (this.calls.push({ sessionId: e.sessionId, command: c, ts: ev.ts }), (newCall = true))
      } else if (ev.kind === 'text' && ev.role === 'user') {
        if (a.kind === 'freecook' && !x.cookLinked) {
          x.cookLinked = true
          if (this.link(a, x, ev.text, ev.ts)) changed = true
          else this.pendingCooks.set(id, { prompt: ev.text, ts: ev.ts })
        }
        if (!isSub && !x.titled && a.title === id) (a.title = ev.text.slice(0, 60)), (x.titled = true), (changed = true)
      }
    }
    if (lastTs > a.lastActivity) (a.lastActivity = lastTs), (changed = true)
    const cutoff = this.now() - CANDIDATE_KEEP_MS
    this.calls = this.calls.filter((c) => c.ts >= cutoff)
    if (newCall) this.relinkPending(id)

    if (isNew) this.emit('agent-added', a)
    else if (changed) this.emit('agent-updated', a)
    if (events.length) this.emit('events', id, events)
  }

  private inFreeCookProfile(p: string): boolean {
    const f = p.replace(/\\/g, '/').toLowerCase()
    return this.profiles.some((pr) => f.includes(pr.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase() + '/projects/'))
  }

  private retab(a: Agent, x: Extra, linkedParentTab?: string): boolean {
    const tab = classify(x.firstMeta ?? {}, { launched: false, linkedParentTab, home: os.homedir() })
    if (tab === a.tab) return false
    a.tab = tab
    return true
  }

  // A parent's Bash call can arrive after the cook was first seen, so retry still-unlinked cooks.
  private relinkPending(skipId: string): void {
    for (const [cid, p] of this.pendingCooks) {
      const cook = this.agents.get(cid)
      if (cid === skipId || !cook) continue
      if (this.link(cook, this.extra.get(cid)!, p.prompt, p.ts)) {
        this.pendingCooks.delete(cid)
        this.emit('agent-updated', cook)
      }
    }
  }

  private link(a: Agent, x: Extra, prompt: string, ts: number): boolean {
    const parent = linkFreeCook(
      { firstPrompt: prompt, startTs: ts, cwd: x.firstMeta?.cwd },
      this.calls.map((c) => ({
        sessionId: c.sessionId,
        toolUse: { input: { command: c.command } },
        ts: c.ts,
        tab: this.agents.get(c.sessionId)?.tab ?? 'home'
      })),
      this.profiles
    )
    if (!parent) return false
    a.parentId = parent
    this.retab(a, x, this.agents.get(parent)?.tab ?? 'home')
    return true
  }
}
