import type { Agent, AgentStatus } from '../shared/types'

// Pure decision half of needs-you notifications (no Electron here).
export function shouldNotify(prev: AgentStatus | undefined, next: AgentStatus, agent: Agent): boolean {
  if (prev === next) return false
  if (next === 'failed') return agent.kind === 'launched' || agent.tab === 'Background'
  return next === 'needs-you' && agent.tab !== 'Background'
}
