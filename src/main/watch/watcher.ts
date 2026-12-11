import fs from 'node:fs'
import path from 'node:path'

export type WatchEvent = {
  type: 'session' | 'subagent' | 'subagent-meta'
  path: string
  sessionId: string
  // Full file stem, e.g. "agent-ab12" (same for the .jsonl and its .meta.json).
  agentId?: string
}

const IGNORED = new Set(['tool-results', 'model-calls'])

// rel is "<project>/<session>.jsonl" or "<project>/<session>/subagents/agent-<id>(.jsonl|.meta.json)"
export function classify(root: string, rel: string): WatchEvent | null {
  const parts = rel.split(/[\\/]/)
  if (parts.some((p) => IGNORED.has(p))) return null
  const full = path.join(root, rel)
  if (parts.length === 2 && parts[1].endsWith('.jsonl')) {
    return { type: 'session', path: full, sessionId: parts[1].slice(0, -6) }
  }
  if (parts.length === 4 && parts[2] === 'subagents' && parts[3].startsWith('agent-')) {
    const f = parts[3]
    if (f.endsWith('.meta.json')) {
      return { type: 'subagent-meta', path: full, sessionId: parts[1], agentId: f.slice(0, -10) }
    }
    if (f.endsWith('.jsonl')) {
      return { type: 'subagent', path: full, sessionId: parts[1], agentId: f.slice(0, -6) }
    }
  }
  return null
}

export function watchRoots(roots: string[], on: (e: WatchEvent) => void): () => void {
  const watchers: fs.FSWatcher[] = []
  for (const root of roots) {
    try {
      const w = fs.watch(root, { recursive: true }, (_ev, name) => {
        const e = name ? classify(root, name.toString()) : null
        if (e) on(e)
      })
      w.on('error', () => {})
      watchers.push(w)
    } catch {
      // missing or unreadable root: skip
    }
  }
  return () => watchers.forEach((w) => w.close())
}
