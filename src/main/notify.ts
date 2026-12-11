import { Notification, type BrowserWindow } from 'electron'
import { Channels, type Agent, type AgentStatus, type FishbowlConfig } from '../shared/types'

type NotifyCfg = Pick<FishbowlConfig, 'notifyNeedsYou' | 'notifyBackgroundFail'>

// Pure decision half of needs-you notifications (no Electron here).
export function shouldNotify(
  prev: AgentStatus | undefined,
  next: AgentStatus,
  agent: Agent,
  cfg: NotifyCfg = { notifyNeedsYou: true, notifyBackgroundFail: true }
): boolean {
  if (prev === next) return false
  if (next === 'failed') {
    if (agent.tab === 'Background') return cfg.notifyBackgroundFail
    return agent.kind === 'launched' && cfg.notifyNeedsYou
  }
  return next === 'needs-you' && agent.tab !== 'Background' && cfg.notifyNeedsYou
}

// quiet hours may wrap midnight (22:00 -> 07:00)
export function inQuietHours(cfg: Pick<FishbowlConfig, 'quietHours' | 'quietFrom' | 'quietTo'>, now: Date): boolean {
  if (!cfg.quietHours) return false
  const m = (t: string): number => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
  const cur = now.getHours() * 60 + now.getMinutes()
  const [a, b] = [m(cfg.quietFrom), m(cfg.quietTo)]
  if (a === b) return false
  return a < b ? cur >= a && cur < b : cur >= a || cur < b
}

// pty exit -> status: a user Stop is not a failure
export function exitStatus(code: number, userStopped: boolean): AgentStatus {
  return userStopped || code === 0 ? 'done' : 'failed'
}

const live = new Set<Notification>() // keep references so toasts are not garbage collected before click

export function notifyNeedsYou(agent: Agent, win: BrowserWindow, body?: string, flash = true): void {
  if (win.isDestroyed() || !Notification.isSupported()) return
  const fallback = agent.status === 'failed' ? 'Stopped unexpectedly' : 'Needs your input'
  const n = new Notification({ title: agent.title, body: body || fallback })
  live.add(n)
  n.on('close', () => live.delete(n))
  n.on('failed', () => live.delete(n))
  n.on('click', () => {
    live.delete(n)
    if (win.isDestroyed()) return
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
    win.webContents.send(Channels.focusAgent, agent.id)
  })
  n.show()
  if (flash && !win.isFocused()) {
    win.flashFrame(true)
    win.once('focus', () => win.flashFrame(false))
  }
}
