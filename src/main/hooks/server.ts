import { createServer } from 'node:http'
import { mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'

export interface HookMsg {
  event: 'Notification' | 'Stop' | 'UserPromptSubmit' | 'SessionStart'
  sessionId: string
  notificationType?: string
  message?: string
  launchId?: string
}

const EVENTS = ['Notification', 'Stop', 'UserPromptSubmit', 'SessionStart']
const MAX_BODY = 1_000_000

export function startHookServer(
  token: string
): Promise<{ port: number; address: string; on(cb: (h: HookMsg) => void): void; close(): void }> {
  const cbs: Array<(h: HookMsg) => void> = []
  const server = createServer((req, res) => {
    const end = (code: number): void => {
      res.statusCode = code
      res.end()
    }
    if (req.method !== 'POST' || req.url !== '/hook') return end(404)
    if (req.headers['x-fishbowl-token'] !== token) return end(401)
    let size = 0
    const chunks: Buffer[] = []
    req.on('data', (c: Buffer) => {
      size += c.length
      if (size > MAX_BODY) {
        chunks.length = 0
        if (!res.writableEnded) end(413) // keep draining so the client sees the 413
      } else chunks.push(c)
    })
    req.on('end', () => {
      if (res.writableEnded) return
      let j: Record<string, unknown>
      try {
        j = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        if (!j || typeof j !== 'object') throw new Error('not an object')
      } catch {
        return end(400)
      }
      if (EVENTS.includes(j.hook_event_name as string) && typeof j.session_id === 'string') {
        const msg: HookMsg = {
          event: j.hook_event_name as HookMsg['event'],
          sessionId: j.session_id
        }
        if (typeof j.notification_type === 'string') msg.notificationType = j.notification_type
        if (typeof j.message === 'string') msg.message = j.message
        const l = req.headers['x-fishbowl-launch']
        if (typeof l === 'string' && l) msg.launchId = l
        for (const cb of cbs) {
          try {
            cb(msg)
          } catch (e) {
            console.error('[hook] subscriber threw', e)
          }
        }
      }
      end(200)
    })
  })
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const a = server.address() as { port: number; address: string }
      resolve({
        port: a.port,
        address: a.address,
        on: (cb) => void cbs.push(cb),
        close: () => {
          server.close()
          server.closeAllConnections()
        }
      })
    })
  })
}

export function writeEndpoint(dir: string, port: number, token: string): void {
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'endpoint.json'), JSON.stringify({ port, token }))
}

export function removeEndpoint(dir: string): void {
  rmSync(join(dir, 'endpoint.json'), { force: true })
}
