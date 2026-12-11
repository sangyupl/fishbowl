import type { AgentStatus } from '../../shared/types'
import type { HookMsg } from './server'

export function statusFromHook(h: HookMsg): AgentStatus | undefined {
  if (h.event === 'UserPromptSubmit' || h.event === 'SessionStart') return 'running'
  if (h.event === 'Stop') return 'idle'
  if (h.event === 'Notification') {
    const t = h.notificationType ?? ''
    if (t.includes('permission')) return 'needs-you'
    if (t.includes('idle')) return 'idle'
  }
  return undefined
}

// Hook status that arrives before the registry knows the session; applied on agent-added.
export class EarlyStatus {
  private m = new Map<string, AgentStatus>()
  record(id: string, s: AgentStatus): void {
    this.m.set(id, s)
  }
  take(id: string): AgentStatus | undefined {
    const s = this.m.get(id)
    this.m.delete(id)
    return s
  }
}
