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
          AGENT_WALL_PORT: String(this.o.port),
          AGENT_WALL_TOKEN: this.o.token,
          AGENT_WALL_SESSION: sessionId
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

  write(sessionId: string, data: string): void {
    this.ptys.get(sessionId)?.write(data)
  }
  interrupt(sessionId: string): void {
    this.write(sessionId, '\x1b')
  }
  stop(sessionId: string): void {
    this.ptys.get(sessionId)?.kill()
  }
  resize(sessionId: string, cols: number, rows: number): void {
    this.ptys.get(sessionId)?.resize(cols, rows)
  }
}
