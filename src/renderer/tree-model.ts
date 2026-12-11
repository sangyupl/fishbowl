import type { Agent } from '../shared/types'
import { BACKGROUND } from './grid-layout'

export interface AgentNode {
  agent: Agent
  children: AgentNode[]
}
export interface ProjectNode {
  tab: string
  count: number
  roots: AgentNode[]
}

// Projects alphabetical, Background last. Agents keep input order (the renderer's first-seen order):
// Agent has no start time. A child whose parent is unknown (or in another tab, or in a cycle) sits under the project root.
export function buildTree(agents: Agent[]): ProjectNode[] {
  const nodes = new Map<string, AgentNode>(agents.map((a) => [a.id, { agent: a, children: [] }]))
  const projects = new Map<string, ProjectNode>()
  const project = (tab: string): ProjectNode => {
    let p = projects.get(tab)
    if (!p) projects.set(tab, (p = { tab, count: 0, roots: [] }))
    return p
  }
  const loops = (a: Agent): boolean => {
    const seen = new Set([a.id])
    for (let p = a.parentId ? nodes.get(a.parentId) : undefined; p; p = p.agent.parentId ? nodes.get(p.agent.parentId) : undefined) {
      if (seen.has(p.agent.id)) return true
      seen.add(p.agent.id)
    }
    return false
  }
  for (const a of agents) {
    const p = project(a.tab)
    p.count++
    const parent = a.parentId ? nodes.get(a.parentId) : undefined
    const node = nodes.get(a.id)!
    if (parent && parent !== node && parent.agent.tab === a.tab && !loops(a)) parent.children.push(node)
    else p.roots.push(node)
  }
  return [...projects.values()].sort(
    (x, y) => Number(x.tab === BACKGROUND) - Number(y.tab === BACKGROUND) || (x.tab < y.tab ? -1 : x.tab > y.tab ? 1 : 0)
  )
}

/** 'claude-opus-4-5-20251101' -> 'Opus 4.5'; anything unrecognised is shown as given. */
export function shortModel(m?: string): string {
  const x = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$/.exec(m ?? '')
  return x ? `${x[1][0].toUpperCase()}${x[1].slice(1)} ${x[2]}${x[3] ? '.' + x[3] : ''}` : (m ?? '')
}

/** 4m, 2h, 3d; seconds under a minute. */
export function age(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000))
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m` : s < 86400 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 86400)}d`
}

/** Tree rows closed from the start: the Background project. */
export const initialCollapsed = (): Set<string> => new Set([BACKGROUND])

/** Status bar text: "3 running · 1 needs you". Idle, done and failed agents are not counted; Background ones only show when failed. */
export function statusSummary(all: Agent[]): string {
  const agents = all.filter((a) => a.tab !== BACKGROUND) // background jobs stay quiet unless one failed
  const bgFailed = all.filter((a) => a.tab === BACKGROUND && a.status === 'failed').length
  const running = agents.filter((a) => a.status === 'running').length
  const need = agents.filter((a) => a.status === 'needs-you').length
  const parts: string[] = []
  if (running) parts.push(`${running} running`)
  if (need) parts.push(`${need} needs you`)
  if (bgFailed) parts.push(`${bgFailed} background ${bgFailed === 1 ? 'job' : 'jobs'} failed`)
  return parts.join(' · ') || (all.length ? 'All quiet' : 'No agents')
}
