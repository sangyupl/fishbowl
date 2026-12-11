import type { AgentEvent } from '../../shared/types'

export const parseStats = { skipped: 0 }

type Obj = Record<string, any> // transcript format is undocumented: treat every field as optional

const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined)
const num = (v: unknown): number => (typeof v === 'number' ? v : 0)

function resultText(c: unknown): string {
  if (typeof c === 'string') return c
  if (!Array.isArray(c)) return ''
  return c.filter((b: Obj) => b?.type === 'text' && typeof b.text === 'string').map((b: Obj) => b.text).join('\n')
}

export function parseLine(line: string): AgentEvent[] {
  let r: Obj
  try {
    r = JSON.parse(line)
  } catch {
    parseStats.skipped++
    return []
  }
  if (!r || typeof r !== 'object') {
    parseStats.skipped++
    return []
  }
  const parsed = Date.parse(r.timestamp)
  const ts = Number.isNaN(parsed) ? 0 : parsed
  const out: AgentEvent[] = []
  if (r.type !== 'user' && r.type !== 'assistant') return out

  if (r.cwd || r.entrypoint || r.sessionId) {
    out.push({ kind: 'meta', cwd: str(r.cwd), entrypoint: str(r.entrypoint), sessionId: str(r.sessionId), ts })
  }
  const msg: Obj | undefined = r.message
  if (!msg) return out
  const role = r.type as 'user' | 'assistant'

  if (typeof msg.content === 'string') {
    out.push({ kind: 'text', role, text: msg.content, ts })
  } else if (Array.isArray(msg.content)) {
    for (const b of msg.content as Obj[]) {
      if (b?.type === 'text' && typeof b.text === 'string') out.push({ kind: 'text', role, text: b.text, ts })
      else if (b?.type === 'tool_use') out.push({ kind: 'tool_use', id: String(b.id ?? ''), name: String(b.name ?? ''), input: b.input, ts })
      else if (b?.type === 'tool_result')
        out.push({ kind: 'tool_result', toolUseId: String(b.tool_use_id ?? ''), text: resultText(b.content), isError: b.is_error === true, ts })
    }
  }
  const u: Obj | undefined = role === 'assistant' ? msg.usage : undefined
  if (u) {
    out.push({
      kind: 'usage',
      model: str(msg.model) ?? '',
      input: num(u.input_tokens),
      output: num(u.output_tokens),
      cacheWrite: num(u.cache_creation_input_tokens),
      cacheRead: num(u.cache_read_input_tokens),
      ts
    })
  }
  return out
}
