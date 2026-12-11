export interface Seg {
  text: string
  code?: boolean
  bold?: boolean
}

/** Cut to n characters, with a visible ellipsis. */
export const cut = (t: string, n: number): string => (t.length > n ? t.slice(0, n) + '…' : t)

/** Split on `inline code` spans. An unclosed backtick stays plain text. */
export function splitCode(text: string): Seg[] {
  const out: Seg[] = []
  text.split(/(`[^`\n]+`)/).forEach((s) => {
    if (!s) return
    if (s.length > 2 && s.startsWith('`') && s.endsWith('`')) out.push({ text: s.slice(1, -1), code: true })
    else out.push({ text: s })
  })
  return out
}

// `code` and **bold** inside one line (code wins: no bold parsing inside it)
function inline(line: string, boldAll: boolean): Seg[] {
  const out: Seg[] = []
  for (const s of splitCode(line)) {
    if (s.code) out.push({ ...s, bold: boldAll || undefined })
    else
      s.text.split(/(\*\*[^*\n]+\*\*)/).forEach((p) => {
        if (!p) return
        if (p.length > 4 && p.startsWith('**') && p.endsWith('**')) out.push({ text: p.slice(2, -2), bold: true })
        else out.push({ text: p, bold: boldAll || undefined })
      })
  }
  return out
}

/** Markdown-lite: **bold**, `code`, '#' headings as bold, '- '/'* ' bullets as '•'. Newlines are kept. */
export function mdLite(text: string): Seg[] {
  const out: Seg[] = []
  text.split('\n').forEach((raw, i, all) => {
    let line = raw
    let boldAll = false
    const h = /^#{1,3}\s+(.*)$/.exec(line)
    if (h) (line = h[1]), (boldAll = true)
    else line = line.replace(/^(\s*)[-*]\s+/, '$1• ')
    out.push(...inline(line, boldAll))
    if (i < all.length - 1) out.push({ text: '\n' })
  })
  return out
}

/** First `max` lines (counted before any character cut), then "… +N lines"; each line capped at `chars`. */
export function clipResult(text: string, max = 3, chars = 300): string {
  const lines = text.split('\n')
  const shown = lines.slice(0, max).join('\n')
  return cut(shown, chars) + (lines.length > max ? `\n… +${lines.length - max} lines` : '')
}

/** What to do with a user turn: 'hide' system-injected ones, 'helper' for agent-to-agent messages, else 'user'. */
export function classifyUser(text: string): 'hide' | 'helper' | 'user' {
  const t = text.trim()
  if (/^(<system-reminder>|<task-notification>|<local-command-|<command-|Caveat:)/.test(t)) return 'hide'
  if (t.includes('<agent-message') || t.startsWith('Another Claude session sent a message')) return 'helper'
  return 'user'
}

export interface TodoItem {
  text: string
  status: 'pending' | 'in_progress' | 'completed'
}

/** The items of a TodoWrite call (max 20, 120 chars each), or undefined if the input is not one. */
export function todoItems(input: unknown): TodoItem[] | undefined {
  const t = (input as { todos?: unknown } | null)?.todos
  if (!Array.isArray(t)) return undefined
  return t.slice(0, 20).map((x) => {
    const o = (x ?? {}) as { content?: unknown; status?: unknown }
    const status = o.status === 'completed' || o.status === 'in_progress' ? o.status : 'pending'
    return { text: cut(typeof o.content === 'string' ? o.content : '', 120), status }
  })
}
