import type { Agent } from '../shared/types'

export const BACKGROUND = 'Background'
const finished = (a: Agent): boolean => a.status === 'done' || a.status === 'failed'

// needs-you always gets a pane; then live agents, then finished ones, newest first, up to maxLive panes total.
export function layoutGrid(agents: Agent[], tab: string, maxLive = 8): { panes: string[]; chips: string[] } {
  const mine = agents.filter((a) => a.tab === tab)
  if (tab === BACKGROUND) return { panes: [], chips: mine.map((a) => a.id) }
  const needs = mine.filter((a) => a.status === 'needs-you')
  const rest = mine
    .filter((a) => a.status !== 'needs-you')
    .sort((a, b) => Number(finished(a)) - Number(finished(b)) || b.lastActivity - a.lastActivity)
  const room = Math.max(0, maxLive - needs.length)
  return {
    panes: [...needs, ...rest.slice(0, room)].map((a) => a.id),
    chips: rest.slice(room).map((a) => a.id)
  }
}

// Panes to dispose: not in the current layout and their agent is gone or finished.
export function evictable(agents: Agent[], paneIds: string[], layoutIds: string[]): string[] {
  const byId = new Map(agents.map((a) => [a.id, a]))
  return paneIds.filter((id) => {
    if (layoutIds.includes(id)) return false
    const a = byId.get(id)
    return !a || finished(a)
  })
}
