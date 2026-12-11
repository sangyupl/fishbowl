import { describe, it, expect } from 'vitest'
import { Launcher } from '../../src/main/pty/launcher'
import { Registry } from '../../src/main/agents/registry'

// Fake "claude": a node script that prints its env + args then exits.
const script =
  'console.log("OUT:"+JSON.stringify({p:process.env.AGENT_WALL_PORT,t:process.env.AGENT_WALL_TOKEN,s:process.env.AGENT_WALL_SESSION,a:process.argv.slice(1)}))'

function make(): { l: Launcher; reg: Registry } {
  const reg = new Registry()
  const l = new Launcher({
    registry: reg,
    port: 1234,
    token: 'tk',
    relayPath: 'C:\\r\\hook-relay.mjs',
    command: process.execPath,
    baseArgs: ['-e', script, '--']
  })
  return { l, reg }
}

describe('Launcher', () => {
  it('spawns with env + args, marks launched, emits data and exit', async () => {
    const { l, reg } = make()
    const launched: [string, string][] = []
    const orig = reg.markLaunched.bind(reg)
    reg.markLaunched = (id, tab) => (launched.push([id, tab]), orig(id, tab))
    let buf = ''
    l.on('data', (_id, c) => (buf += c))
    const { sessionId } = l.launch({ cwd: process.env.TEMP ?? 'C:\\', tab: 'proj', name: 'nm' })
    const code = await new Promise<number>((r) => l.on('exit', (_id, c) => r(c)))
    expect(code).toBe(0)
    expect(launched).toEqual([[sessionId, 'proj']])
    const m = /OUT:(\{.*\})/.exec(buf)
    expect(m).toBeTruthy()
    const o = JSON.parse(m![1])
    expect(o).toMatchObject({ p: '1234', t: 'tk', s: sessionId })
    expect(o.a.slice(0, 2)).toEqual(['--session-id', sessionId])
    expect(JSON.parse(o.a[o.a.indexOf('--settings') + 1]).hooks.Stop).toBeTruthy()
    expect(o.a.slice(-2)).toEqual(['--name', 'nm'])
  }, 15000)

  it('computes tab with classify when omitted', () => {
    const { l, reg } = make()
    const tabs: string[] = []
    reg.markLaunched = (_id, tab) => void tabs.push(tab)
    l.launch({ cwd: 'C:\\Work\\MyProj' })
    l.stop([...(l as unknown as { ptys: Map<string, unknown> }).ptys.keys()][0])
    expect(tabs).toEqual(['myproj'])
  })

  it('write, interrupt, resize, stop on a live pty', async () => {
    const reg = new Registry()
    const l = new Launcher({
      registry: reg,
      port: 1,
      token: 't',
      relayPath: 'r',
      command: process.execPath,
      baseArgs: ['-e', 'process.stdin.on("data",d=>console.log("GOT:"+JSON.stringify(String(d))));setInterval(()=>{},1000)', '--']
    })
    let buf = ''
    l.on('data', (_i, c) => (buf += c))
    const { sessionId } = l.launch({ cwd: process.env.TEMP ?? 'C:\\', tab: 't' })
    l.write(sessionId, 'hi\r')
    l.interrupt(sessionId)
    l.resize(sessionId, 100, 30)
    await new Promise((r) => setTimeout(r, 1500))
    expect(buf).toContain('GOT:"hi')
    expect(() => l.write('nope', 'x')).not.toThrow()
    const exited = new Promise((r) => l.on('exit', () => r(true)))
    l.stop(sessionId)
    expect(await exited).toBe(true)
  }, 15000)
})
