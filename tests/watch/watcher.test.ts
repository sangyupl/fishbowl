import { afterEach, beforeEach, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { watchRoots, type WatchEvent } from '../../src/main/watch/watcher'

let dir: string
let stop: (() => void) | undefined
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-'))
})
afterEach(() => {
  stop?.()
  stop = undefined
  fs.rmSync(dir, { recursive: true, force: true })
})

const until = async (f: () => boolean): Promise<void> => {
  for (let i = 0; i < 40 && !f(); i++) await new Promise((r) => setTimeout(r, 50))
}

it('watcher_sees_session_and_subagent', async () => {
  const events: WatchEvent[] = []
  stop = watchRoots([dir, path.join(dir, 'missing')], (e) => events.push(e))
  const sid = '11111111-2222-3333-4444-555555555555'
  const proj = path.join(dir, 'proj')
  fs.mkdirSync(path.join(proj, sid, 'subagents'), { recursive: true })
  fs.mkdirSync(path.join(proj, sid, 'tool-results'), { recursive: true })
  fs.writeFileSync(path.join(proj, `${sid}.jsonl`), '{}\n')
  fs.writeFileSync(path.join(proj, sid, 'subagents', 'agent-x.jsonl'), '{}\n')
  fs.writeFileSync(path.join(proj, sid, 'subagents', 'agent-x.meta.json'), '{}')
  fs.writeFileSync(path.join(proj, sid, 'tool-results', 'big.jsonl'), '{}\n')
  const has = (type: string): boolean => events.some((e) => e.type === type)
  await until(() => has('session') && has('subagent') && has('subagent-meta'))
  expect(events.find((e) => e.type === 'session')).toMatchObject({
    sessionId: sid,
    path: path.join(proj, `${sid}.jsonl`)
  })
  expect(events.find((e) => e.type === 'subagent')).toMatchObject({
    sessionId: sid,
    agentId: 'agent-x'
  })
  expect(events.find((e) => e.type === 'subagent-meta')).toMatchObject({
    sessionId: sid,
    agentId: 'agent-x'
  })
  expect(events.every((e) => !e.path.includes('tool-results'))).toBe(true)
})
