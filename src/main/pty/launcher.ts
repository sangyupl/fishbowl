import { EventEmitter } from 'node:events'
import { randomUUID } from 'node:crypto'
import * as pty from '@lydell/node-pty'
import { classify } from '../agents/classify'
import type { Registry } from '../agents/registry'

export function buildLaunchArgs(sessionId: string, relayPath: string, name?: string): string[] {
  const hook = [{ hooks: [{ type: 'command', command: `node "${relayPath}"` }] }]
  const settings = JSON.stringify({
    hooks: { Notification: hook, Stop: hook, UserPromptSubmit: hook, SessionStart: hook }
  })
  return ['--session-id', sessionId, '--settings', settings, ...(name ? ['--name', name] : [])]
}

export interface LauncherOptions {
  registry: Registry
  port: number
  token: string
  relayPath: string
  command?: string // tests inject a harmless program; never real claude
  baseArgs?: string[]
}

export class Launcher extends EventEmitter {
  private ptys = new Map<string, pty.IPty>()
  constructor(private o: LauncherOptions) {
    super()
  }

  launch(opts: { cwd: string; tab?: string; name?: string }): { sessionId: string } {
    const sessionId = randomUUID()
    const tab = opts.tab ?? classify({ cwd: opts.cwd }, { launched: true })
    const p = pty.spawn(
      this.o.command ?? 'claude.exe',
      [...(this.o.baseArgs ?? []), ...buildLaunchArgs(sessionId, this.o.relayPath, opts.name)],
      {
        name: 'xterm-256color',
        cols: 120,
        rows: 30,
        cwd: opts.cwd,
        env: {
          ...process.env,
          FISHBOWL_PORT: String(this.o.port),
          FISHBOWL_TOKEN: this.o.token,
          FISHBOWL_SESSION: sessionId
        } as Record<string, string>
      }
    )
    this.ptys.set(sessionId, p)
    p.onData((d) => this.emit('data', sessionId, d))
    p.onExit(({ exitCode }) => {
      this.ptys.delete(sessionId)
      this.emit('exit', sessionId, exitCode)
    })
    this.o.registry.markLaunched(sessionId, tab)
    return { sessionId }
  }

  write(sessionId: string, data: string): boolean {
    const p = this.ptys.get(sessionId)
    if (!p) return false
    p.write(data)
    return true
  }
  interrupt(sessionId: string): void {
    this.write(sessionId, '\x1b')
  }
  stop(sessionId: string): void {
    this.ptys.get(sessionId)?.kill()
  }
  owns(sessionId: string): boolean {
    return this.ptys.has(sessionId)
  }
  stopAll(): void {
    for (const p of [...this.ptys.values()]) p.kill()
  }
  resize(sessionId: string, cols: number, rows: number): void {
    this.ptys.get(sessionId)?.resize(cols, rows)
  }
}
