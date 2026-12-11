import { describe, it, expect, afterEach } from 'vitest'
import { spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { startHookServer, type HookMsg } from '../../src/main/hooks/server'
import { buildLaunchArgs } from '../../src/main/pty/launcher'

type S = Awaited<ReturnType<typeof startHookServer>>
const open: S[] = []
async function start(token = 'tok'): Promise<{ s: S; got: HookMsg[] }> {
  const s = await startHookServer(token)
  open.push(s)
  const got: HookMsg[] = []
  s.on((h) => got.push(h))
  return { s, got }
}
const post = (port: number, body: string, headers: Record<string, string> = {}): Promise<Response> =>
  fetch(`http://127.0.0.1:${port}/hook`, { method: 'POST', body, headers })
afterEach(() => open.splice(0).forEach((s) => s.close()))

describe('hook server', () => {
  it('rejects_bad_token', async () => {
    const { s, got } = await start()
    const b = JSON.stringify({ hook_event_name: 'Stop', session_id: 's1' })
    expect((await post(s.port, b)).status).toBe(401)
    expect((await post(s.port, b, { 'x-fishbowl-token': 'nope' })).status).toBe(401)
    expect(got).toEqual([])
  })

  it('accepts_good_token and maps snake_case', async () => {
    const { s, got } = await start()
    const h = { 'x-fishbowl-token': 'tok' }
    expect((await post(s.port, '{"hook_event_name":"Stop","session_id":"s1"}', h)).status).toBe(200)
    await post(
      s.port,
      '{"hook_event_name":"Notification","session_id":"s2","notification_type":"permission_prompt","message":"m"}',
      h
    )
    expect(got).toEqual([
      { event: 'Stop', sessionId: 's1' },
      { event: 'Notification', sessionId: 's2', notificationType: 'permission_prompt', message: 'm' }
    ])
  })

  it('a throwing subscriber does not break the response', async () => {
    const { s } = await start()
    s.on(() => {
      throw new Error('boom')
    })
    const r = await post(s.port, '{"hook_event_name":"Stop","session_id":"s"}', { 'x-fishbowl-token': 'tok' })
    expect(r.status).toBe(200)
  })

  it('ignores unknown events, 400 on bad json, 413 on huge body', async () => {
    const { s, got } = await start()
    const h = { 'x-fishbowl-token': 'tok' }
    expect((await post(s.port, '{"hook_event_name":"PreToolUse","session_id":"s"}', h)).status).toBe(200)
    expect((await post(s.port, 'not json', h)).status).toBe(400)
    expect(got).toEqual([])
    expect((await post(s.port, 'x'.repeat(1_100_000), h)).status).toBe(413)
    expect(got).toEqual([])
  })

  it('uses_free_port on 127.0.0.1', async () => {
    const a = await start()
    const b = await start()
    expect(a.s.port).not.toBe(b.s.port)
    expect(a.s.address).toBe('127.0.0.1')
    const r = await fetch(`http://127.0.0.1:${a.s.port}/hook`, { method: 'GET' })
    expect(r.status).toBe(404)
  })
})

describe('buildLaunchArgs', () => {
  it('launch_args', () => {
    const a = buildLaunchArgs('u1', 'C:\\x\\hook-relay.mjs', 'nm')
    expect(a.slice(0, 2)).toEqual(['--session-id', 'u1'])
    expect(a.slice(-2)).toEqual(['--name', 'nm'])
    const hooks = JSON.parse(a[a.indexOf('--settings') + 1]).hooks
    expect(Object.keys(hooks).sort()).toEqual(['Notification', 'SessionStart', 'Stop', 'UserPromptSubmit'])
    expect(hooks.Stop[0].hooks[0]).toEqual({ type: 'command', command: 'node "C:\\x\\hook-relay.mjs"' })
    expect(buildLaunchArgs('u1', 'r')).not.toContain('--name')
  })
})

describe('hook-relay.mjs', () => {
  const relay = join(__dirname, '../../resources/hook-relay.mjs')
  const run = (env: Record<string, string>): Promise<{ status: number | null; out: string }> =>
    new Promise((resolve) => {
      const c = spawn(process.execPath, [relay], {
        env: { ...process.env, FISHBOWL_PORT: '', FISHBOWL_TOKEN: '', ...env }
      })
      let out = ''
      c.stdout.on('data', (d) => (out += d))
      c.on('close', (status) => resolve({ status, out }))
      c.stdin.end('{"hook_event_name":"Stop","session_id":"r1"}')
    })

  it('posts via env', async () => {
    const { s, got } = await start('t2')
    const r = await run({ FISHBOWL_PORT: String(s.port), FISHBOWL_TOKEN: 't2' })
    expect(r.status).toBe(0)
    expect(r.out).toBe('')
    expect(got).toEqual([{ event: 'Stop', sessionId: 'r1' }])
  })

  it('exits 0 fast with no endpoint', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'aw-relay-'))
    mkdirSync(dir, { recursive: true })
    const t = Date.now()
    const r = await run({ FISHBOWL_DIR: dir })
    expect(r.status).toBe(0)
    expect(r.out).toBe('')
    expect(Date.now() - t).toBeLessThan(3000)
  })
})

describe('hook server launch header', () => {
  it('maps x-fishbowl-launch to launchId', async () => {
    const { s, got } = await start()
    const b = '{"hook_event_name":"Stop","session_id":"n"}'
    await post(s.port, b, { 'x-fishbowl-token': 'tok', 'x-fishbowl-launch': 'L' })
    await post(s.port, b, { 'x-fishbowl-token': 'tok' })
    expect(got.map((g) => g.launchId)).toEqual(['L', undefined])
  })
})
