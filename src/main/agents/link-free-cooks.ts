const TEN_MIN = 10 * 60_000
const FALLBACK_MS = 60_000

const norm = (s: string): string => s.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()

// True when the command mentions a configured profile dir (full path or its last two segments).
export const isFreeCookCommand = (c: string, profiles: string[]): boolean => {
  const cmd = norm(c)
  return profiles.some((p) => {
    const full = norm(p)
    return cmd.includes(full) || cmd.includes(full.split('/').slice(-2).join('/'))
  })
}

type Candidate = { sessionId: string; toolUse: { input: { command: string } }; ts: number; tab: string }

// Returns the parent sessionId of a free cook, matching by prompt text first, then by a lone call just before start.
export function linkFreeCook(
  cook: { firstPrompt: string; startTs: number; cwd?: string },
  candidates: Candidate[],
  profiles: string[]
): string | undefined {
  const recent = candidates.filter(
    (c) =>
      isFreeCookCommand(c.toolUse.input.command, profiles) &&
      c.ts <= cook.startTs &&
      cook.startTs - c.ts <= TEN_MIN
  )
  const head = cook.firstPrompt.slice(0, 120)
  if (head.trim()) {
    const hits = recent.filter((c) => c.toolUse.input.command.includes(head))
    if (hits.length) return hits[hits.length - 1].sessionId
  }
  const near = recent.filter((c) => cook.startTs - c.ts <= FALLBACK_MS)
  return near.length === 1 ? near[0].sessionId : undefined
}
