import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'

interface Term {
  term: Terminal
  fit: FitAddon
  opened: boolean
  ro?: ResizeObserver
}
const terms = new Map<string, Term>()

// Created on first use so pty output that arrives before the pane exists is not lost.
function ensure(id: string): Term {
  let t = terms.get(id)
  if (!t) {
    const term = new Terminal({ fontSize: 13, convertEol: false, cursorBlink: true, theme: { background: '#0d0f12' } })
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.onData((d) => window.wall.write(id, d))
    t = { term, fit, opened: false }
    terms.set(id, t)
  }
  return t
}

export const feedTerminal = (id: string, data: string): void => ensure(id).term.write(data)

export function mountTerminal(id: string, host: HTMLElement): void {
  const t = ensure(id)
  t.term.open(host)
  t.opened = true
  const refit = (): void => {
    if (!host.clientWidth || !host.clientHeight) return
    t.fit.fit()
    window.wall.resize(id, t.term.cols, t.term.rows)
  }
  t.ro = new ResizeObserver(refit)
  t.ro.observe(host)
  refit()
}

export const focusTerminal = (id: string): void => terms.get(id)?.term.focus()

export function disposeTerminal(id: string): void {
  const t = terms.get(id)
  if (!t) return
  t.ro?.disconnect()
  t.term.dispose()
  terms.delete(id)
}
