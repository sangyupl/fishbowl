import type { Agent } from '../shared/types'

export const BACKGROUND = 'Background'
const finished = (a: Agent): boolean => a.status === 'done' || a.status === 'failed'

// The grid holds live agents only (finished ones leave it and live in the tree). Needs-you always gets a pane,
// then the newest live agents, up to maxLive panes total; the rest become chips.
// `kept` = launched agents that just exited: they keep their pane (and terminal) until the owner moves on.
export function layoutGrid(agents: Agent[], tab: string, maxLive = 8, kept: ReadonlySet<string> = new Set()): { panes: string[]; chips: string[] } {
  const mine = agents.filter((a) => a.tab === tab && !finished(a))
  if (tab === BACKGROUND) return { panes: [], chips: mine.map((a) => a.id) }
  const needs = mine.filter((a) => a.status === 'needs-you')
  const rest = mine.filter((a) => a.status !== 'needs-you').sort((a, b) => b.lastActivity - a.lastActivity)
  const room = Math.max(0, maxLive - needs.length)
  const stay = agents.filter((a) => a.tab === tab && finished(a) && kept.has(a.id)).map((a) => a.id)
  return {
    panes: [...needs, ...rest.slice(0, room)].map((a) => a.id).concat(stay),
    chips: rest.slice(room).map((a) => a.id)
  }
}

// CSS grid for n panes: 3 panes = the first (lead) spans two rows on the left; otherwise near-square, filled row by row.
export function gridPlan(n: number): { cols: number; rows: number; areas: string[] } {
  if (n === 3) return { cols: 2, rows: 2, areas: ['1 / 1 / 3 / 2', '1 / 2 / 2 / 3', '2 / 2 / 3 / 3'] }
  const cols = n <= 1 ? 1 : n <= 4 ? 2 : 3
  const rows = Math.max(1, Math.ceil(n / cols))
  // the last pane stretches to the end of its row
  const areas = Array.from({ length: n }, (_, i) => {
    const r = Math.floor(i / cols) + 1
    const c = (i % cols) + 1
    return `${r} / ${c} / ${r + 1} / ${i === n - 1 ? cols + 1 : c + 1}`
  })
  return { cols, rows, areas }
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
