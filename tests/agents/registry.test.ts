import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Registry } from '../../src/main/agents/registry'
import { parseLine } from '../../src/main/transcript/parse'

let dir: string
const NOW = Date.parse('2026-12-10T10:00:10.000Z')
const mk = (rel: string, mtime = NOW) => {
  const p = path.join(dir, rel)
  fs.mkdirSync(path.dirname(p), { recursive: true })
  fs.writeFileSync(p, '{}')
  fs.utimesSync(p, mtime / 1000, mtime / 1000)
  return p
}
const fx = (n: string) =>
  fs.readFileSync(path.join(__dirname, '../fixtures', n), 'utf8').split('\n').filter(Boolean).flatMap(parseLine)
const reg = () => new Registry({ now: () => NOW, freeCookProfiles: [path.join(dir, 'profiles', 'free')] })
beforeEach(() => void (dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reg-'))))
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

describe('Registry', () => {
  it('subagent_parent_from_meta', () => {
    const r = reg()
    const p = mk('proj/s1/subagents/agent-x.jsonl')
    const e = { type: 'subagent' as const, path: p, sessionId: 's1', agentId: 'agent-x' }
    r.upsertFromWatch(e, [], { description: 'Research X', model: 'sonnet', finished: false })
    expect(r.get('s1/agent-x')).toMatchObject({
      kind: 'subagent', steerable: false, parentId: 's1', title: 'Research X', model: 'sonnet', status: 'running'
    })
    r.upsertFromWatch(e, [], { description: 'Research X', model: 'sonnet', finished: true })
    expect(r.get('s1/agent-x')!.status).toBe('done')
    expect(r.all()).toHaveLength(1)
  })
  it('subagent without meta gets agentId title', () => {
    const r = reg()
    const p = mk('proj/s1/subagents/agent-y.jsonl')
    r.upsertFromWatch({ type: 'subagent', path: p, sessionId: 's1', agentId: 'agent-y' }, [])
    expect(r.get('s1/agent-y')).toMatchObject({ title: 'agent-y', status: 'running' })
  })
  it('ignores_stale_sessions', () => {
    const r = reg()
    const p = mk('proj/old.jsonl', NOW - 11 * 60_000)
    const e = { type: 'session' as const, path: p, sessionId: 'old' }
    r.upsertFromWatch(e, [])
    expect(r.all()).toHaveLength(0)
    fs.utimesSync(p, NOW / 1000, NOW / 1000)
    r.upsertFromWatch(e, [])
    expect(r.get('old')).toBeDefined()
  })
  it('freecook_kind and linking, no duplicate adds', () => {
    const r = reg()
    const added: string[] = []
    r.on('agent-added', (a) => added.push(a.id))
    const pp = mk('proj/parent-1.jsonl')
    r.markLaunched('parent-1', 'my-app')
    r.upsertFromWatch({ type: 'session', path: pp, sessionId: 'parent-1' }, fx('parent-launches-cook.jsonl'))
    expect(r.get('parent-1')).toMatchObject({ kind: 'launched', steerable: true, tab: 'my-app' })
    const cp = mk('profiles/free/projects/p/cook-1.jsonl')
    const e = { type: 'session' as const, path: cp, sessionId: 'cook-1' }
    r.upsertFromWatch(e, fx('cook.jsonl'))
    r.upsertFromWatch(e, [])
    expect(r.get('cook-1')).toMatchObject({ kind: 'freecook', steerable: false, parentId: 'parent-1', tab: 'my-app' })
    expect(added).toEqual(['parent-1', 'cook-1'])
    expect(r.get('cook-1')!.lastActivity).toBe(Date.parse('2026-12-10T10:00:05.000Z'))
  })
  it('keeps first meta; unlinked sdk-cli goes to Background; outside uses cwd', () => {
    const r = reg()
    const meta = (cwd: string, entrypoint: string) => ({ kind: 'meta' as const, cwd, entrypoint, ts: 1 })
    const a = mk('proj/a.jsonl')
    r.upsertFromWatch({ type: 'session', path: a, sessionId: 'a' }, [meta('C:\\x\\Foo', 'cli'), meta('C:\\y', 'sdk-cli')])
    expect(r.get('a')).toMatchObject({ kind: 'outside', tab: 'foo' })
    const b = mk('proj/b.jsonl')
    r.upsertFromWatch({ type: 'session', path: b, sessionId: 'b' }, [meta('C:\\x', 'sdk-cli')])
    expect(r.get('b')!.tab).toBe('Background')
  })
  it('links_cook_seen_before_parent', () => {
    const r = reg()
    const updated: string[] = []
    r.on('agent-updated', (a) => updated.push(a.id))
    const cp = mk('profiles/free/projects/p/cook-1.jsonl')
    r.upsertFromWatch({ type: 'session', path: cp, sessionId: 'cook-1' }, fx('cook.jsonl'))
    expect(r.get('cook-1')).toMatchObject({ tab: 'Background', parentId: undefined })
    updated.length = 0
    r.markLaunched('parent-1', 'my-app')
    const pp = mk('proj/parent-1.jsonl')
    r.upsertFromWatch({ type: 'session', path: pp, sessionId: 'parent-1' }, fx('parent-launches-cook.jsonl'))
    expect(r.get('cook-1')).toMatchObject({ parentId: 'parent-1', tab: 'my-app' })
    expect(updated.filter((i) => i === 'cook-1')).toHaveLength(1)
  })
  it('cook with no matching call stays unlinked in Background', () => {
    const r = reg()
    const cp = mk('profiles/free/projects/p/cook-1.jsonl')
    r.upsertFromWatch({ type: 'session', path: cp, sessionId: 'cook-1' }, fx('cook.jsonl'))
    const pp = mk('proj/other.jsonl')
    r.upsertFromWatch({ type: 'session', path: pp, sessionId: 'other' }, [
      { kind: 'tool_use', id: 't', name: 'Bash', input: { command: 'ls' }, ts: Date.parse('2026-12-10T10:00:00.000Z') }
    ])
    expect(r.get('cook-1')).toMatchObject({ tab: 'Background', parentId: undefined })
  })
  describe('leadOf', () => {
    const add = (r: Registry, sid: string, ts: number, sub?: string) => {
      const p = mk(sub ? `proj/${sid}/subagents/${sub}.jsonl` : `proj/${sid}.jsonl`)
      const e = sub
        ? { type: 'subagent' as const, path: p, sessionId: sid, agentId: sub }
        : { type: 'session' as const, path: p, sessionId: sid }
      r.upsertFromWatch(e, [{ kind: 'meta', cwd: '/x', ts }])
    }
    it('launched wins over a more recent outside session', () => {
      const r = reg()
      r.markLaunched('L', 'T')
      r.markLaunched('L2', 'T')
      add(r, 'O', 500)
      add(r, 'L', 100)
      add(r, 'L2', 200)
      r.setStatus('L', 'running')
      expect(r.leadOf('T')?.id).toBe('L')
    })
    it('falls back to most recently active; ignores subagents and other tabs', () => {
      const r = reg()
      add(r, 'A', 100)
      add(r, 'B', 300)
      add(r, 'B', 900, 'agent-z')
      for (const id of ['A', 'B', 'B/agent-z']) r.get(id)!.tab = 'T'
      add(r, 'C', 999)
      r.get('C')!.tab = 'U'
      expect(r.leadOf('T')?.id).toBe('B')
    })
    it('fallback skips free cooks', () => {
      const r = reg()
      add(r, 'A', 100)
      add(r, 'F', 900)
      r.get('A')!.tab = 'T'
      r.get('F')!.tab = 'T'
      r.get('F')!.kind = 'freecook'
      expect(r.leadOf('T')?.id).toBe('A')
    })
    it('undefined when empty', () => {
      expect(reg().leadOf('T')).toBeUndefined()
    })
  })
})
