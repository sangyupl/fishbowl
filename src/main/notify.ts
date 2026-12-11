import { Notification, type BrowserWindow } from 'electron'
import { Channels, type Agent, type AgentStatus } from '../shared/types'

// Pure decision half of needs-you notifications (no Electron here).
export function shouldNotify(prev: AgentStatus | undefined, next: AgentStatus, agent: Agent): boolean {
  if (prev === next) return false
  if (next === 'failed') return agent.kind === 'launched' || agent.tab === 'Background'
  return next === 'needs-you' && agent.tab !== 'Background'
}

// pty exit -> status: a user Stop is not a failure
export function exitStatus(code: number, userStopped: boolean): AgentStatus {
  return userStopped || code === 0 ? 'done' : 'failed'
}

const live = new Set<Notification>() // keep references so toasts are not garbage collected before click

export function notifyNeedsYou(agent: Agent, win: BrowserWindow, body?: string): void {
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
  if (!win.isFocused()) {
    win.flashFrame(true)
    win.once('focus', () => win.flashFrame(false))
  }
}
