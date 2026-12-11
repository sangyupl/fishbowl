import './settings.css'
import type { FishbowlConfig, SettingsState } from '../shared/types'
import { cssVars, themeBg, UI_FONTS } from './settings-model'
import { setTerminalFontSize, setTerminalBackground } from './pane-terminal'

let cfg: FishbowlConfig | null = null
let info: SettingsState['info'] | null = null
let onApply: () => void = () => {}
let overlay: HTMLElement | null = null
let returnFocus: Element | null = null

export const maxPanes = (): number => cfg?.maxPanes ?? 8

function apply(c: FishbowlConfig): void {
  const prev = cfg
  cfg = c
  const root = document.documentElement
  for (const [k, v] of Object.entries(cssVars(c))) v ? root.style.setProperty(k, v) : root.style.removeProperty(k)
  root.dataset.density = c.density
  setTerminalBackground(themeBg(c))
  setTerminalFontSize(c.paneFontSize)
  if (!prev || prev.maxPanes !== c.maxPanes) onApply() // only the pane cap changes the grid layout
}

export function initSettings(rerender: () => void): void {
  onApply = rerender
  void window.wall.getSettings().then((s) => {
    info = s.info
    apply(s.config)
  })
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.key === ',') (e.preventDefault(), openSettings())
  })
  const gear = document.querySelector<HTMLElement>('[title="Settings"]')
  if (gear) gear.onclick = openSettings
}

let redraw: (() => void) | null = null // re-renders the open section from `cfg`

// Never rejects: on failure show an error in the modal and re-sync from main's last good state.
async function save(patch: Partial<FishbowlConfig>): Promise<void> {
  try {
    apply(await window.wall.setSettings(patch))
    overlay?.querySelector('.st-err')?.remove()
  } catch {
    try {
      apply((await window.wall.getSettings()).config)
    } catch {
      /* keep what we have */
    }
    const body = overlay?.querySelector('.st-body')
    if (body && !body.querySelector('.st-err')) body.prepend(h('div', 'st-err', "Couldn't save settings", { role: 'alert' }))
    const err = body?.querySelector('.st-err')
    redraw?.()
    if (err) overlay?.querySelector('.st-body')?.prepend(err)
  }
}

// ---- tiny DOM helpers (textContent only) ----
function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '', attrs: Record<string, string> = {}): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v)
  return e
}
let uid = 0
function row(name: string, desc: string, control: HTMLElement): HTMLElement {
  const id = `st-${++uid}`
  const r = h('div', 'st-row')
  const left = h('div', 'st-info')
  left.append(h('div', 'st-name', name, { id }), h('div', 'st-desc', desc))
  // wrappers (div) label their first control instead of themselves
  ;(control.tagName === 'DIV' ? control.querySelector('input, button, select') : control)?.setAttribute('aria-labelledby', id)
  r.append(left, control)
  return r
}
const group = (title: string, ...rows: HTMLElement[]): HTMLElement => {
  const g = h('section', 'st-group')
  g.append(h('h3', 'st-gh', title), ...rows)
  return g
}
function toggle(key: 'notifyNeedsYou' | 'flashTaskbar' | 'notifyBackgroundFail' | 'quietHours'): HTMLElement {
  const b = h('button', 'st-toggle', '', { role: 'switch', type: 'button' })
  const sync = (): void => b.setAttribute('aria-checked', String(cfg![key]))
  sync()
  b.onclick = () => void save({ [key]: !cfg![key] }).then(sync)
  return b
}
function select(opts: [string, string][], value: string, on: (v: string) => void): HTMLSelectElement {
  const s = h('select', 'st-input')
  for (const [v, label] of opts) s.append(new Option(label, v, false, v === value))
  s.onchange = () => on(s.value)
  return s
}
function num(value: number, min: number, max: number, on: (v: number) => void): HTMLInputElement {
  const i = h('input', 'st-input st-num', '', { type: 'number', min: String(min), max: String(max), step: '1' })
  i.value = String(value)
  i.onchange = () => {
    const v = Math.round(Number(i.value))
    on(Math.min(max, Math.max(min, Number.isFinite(v) ? v : value)))
  }
  return i
}

// ---- sections ----
function appearance(): HTMLElement[] {
  const c = cfg!
  const accent = h('input', 'st-color', '', { type: 'color' })
  accent.value = c.accent
  accent.onchange = () => void save({ accent: accent.value })
  const fontIn = h('input', 'st-input', '', { type: 'text', list: 'st-fonts', maxlength: '64', spellcheck: 'false' })
  fontIn.value = c.uiFont
  const dl = h('datalist', '', '', { id: 'st-fonts' })
  for (const f of UI_FONTS) dl.append(new Option(f))
  fontIn.onchange = () => void save({ uiFont: fontIn.value }).then(() => (fontIn.value = cfg!.uiFont))
  const fontBox = h('div', 'st-inline')
  fontBox.append(fontIn, dl)
  const size = (k: 'uiFontSize' | 'paneFontSize', lo: number, hi: number): HTMLInputElement =>
    num(c[k], lo, hi, (v) => void save({ [k]: v }))
  return [
    group(
      'Appearance',
      row('Theme', 'Background colour of the whole app', select([['black', 'Black'], ['grey', 'Dark grey']], c.theme, (v) => void save({ theme: v as FishbowlConfig['theme'] }))),
      row('Accent colour', 'Used for "needs you" rings and dots', accent),
      row('Interface font', 'Pick one or type an installed font name', fontBox),
      row('Interface font size', 'Scales the sidebar, headers and this window, 12 to 16', size('uiFontSize', 12, 16)),
      row('Pane font size', 'Terminal and log text, 11 to 18', size('paneFontSize', 11, 18)),
      row('Density', 'How tightly the sidebar rows are packed', select([['comfortable', 'Comfortable'], ['compact', 'Compact']], c.density, (v) => void save({ density: v as FishbowlConfig['density'] })))
    )
  ]
}

function agents(): HTMLElement[] {
  const list = h('div', 'st-folders')
  const draw = (): void => {
    const rows = cfg!.freeCookProfiles.map((p) => {
      const r = h('div', 'st-folder')
      const rm = h('button', 'st-btn', 'Remove', { type: 'button', 'aria-label': `Remove ${p}` })
      rm.onclick = () => void save({ freeCookProfiles: cfg!.freeCookProfiles.filter((x) => x !== p) }).then(draw)
      r.append(h('span', 'st-path', p), rm)
      return r
    })
    const add = h('div', 'st-folder')
    const inp = h('input', 'st-input st-grow', '', { type: 'text', placeholder: 'C:\\path\\to\\claude-config-folder', 'aria-label': 'Folder to add' })
    const btn = h('button', 'st-btn', 'Add', { type: 'button' })
    const go = (): void => {
      const v = inp.value.trim()
      if (v) void save({ freeCookProfiles: [...cfg!.freeCookProfiles, v] }).then(draw)
    }
    btn.onclick = go
    inp.onkeydown = (e) => e.key === 'Enter' && go()
    add.append(inp, btn)
    list.replaceChildren(...rows, add)
  }
  draw()
  const wrap = h('div', 'st-row st-col')
  const left = h('div', 'st-info')
  left.append(
    h('div', 'st-name', 'Extra Claude config folders'),
    h('div', 'st-desc', 'Sessions run with these CLAUDE_CONFIG_DIR folders are watched too. Restart Fishbowl to apply changes here.')
  )
  wrap.append(left, list)
  return [
    group(
      'Agents',
      wrap,
      row('Max live panes', 'Past this, the oldest running agents become chips (2 to 16)', num(cfg!.maxPanes, 2, 16, (v) => void save({ maxPanes: v })))
    )
  ]
}

function notifications(): HTMLElement[] {
  const c = cfg!
  const time = (k: 'quietFrom' | 'quietTo'): HTMLInputElement => {
    const i = h('input', 'st-input', '', { type: 'time', 'aria-label': k === 'quietFrom' ? 'Quiet hours start' : 'Quiet hours end' })
    i.value = c[k]
    i.onchange = () => i.value && void save({ [k]: i.value })
    return i
  }
  const quiet = h('div', 'st-inline')
  quiet.append(time('quietFrom'), h('span', 'st-desc', 'to'), time('quietTo'), toggle('quietHours'))
  const quietRow = row('Quiet hours', 'No notifications or taskbar flash in this window', quiet)
  quiet.querySelector('.st-toggle')!.setAttribute('aria-labelledby', quietRow.querySelector('.st-name')!.id)
  return [
    group(
      'Notifications',
      row('Notify when an agent needs you', 'A Windows notification, also when an agent you started stops unexpectedly', toggle('notifyNeedsYou')),
      row('Flash the taskbar', 'When the window is not focused', toggle('flashTaskbar')),
      row('Notify when a background job fails', 'For headless sessions, not tied to a project', toggle('notifyBackgroundFail')),
      quietRow
    )
  ]
}

function hooks(): HTMLElement[] {
  const p = h('p', 'st-note', 'Agents you start from Fishbowl get hooks passed on their command line (Notification, Stop, UserPromptSubmit, SessionStart). They report status back to this app on this computer only, and are not written to any settings file.')
  const state = h('div', 'st-state', info?.globalHooks ? 'Installed' : 'Not installed')
  return [
    group(
      'Hooks',
      (() => { const r = h('div', 'st-row st-col'); r.append(p); return r })(),
      row('Global hooks', 'Detected in your Claude settings. Fishbowl never installs these for you.', state)
    )
  ]
}

function about(): HTMLElement[] {
  const link = h('a', 'st-link', 'github.com/sangyupl/fishbowl', { href: 'https://github.com/sangyupl/fishbowl', target: '_blank', rel: 'noopener noreferrer' })
  const open = h('button', 'st-btn', 'Open folder', { type: 'button' })
  open.onclick = () => void window.wall.openDataDir()
  const path = h('div', 'st-inline')
  path.append(h('span', 'st-path', info?.dataDir ?? ''), open)
  return [
    group(
      'About',
      row('Version', 'Fishbowl', h('span', 'st-value', info?.version ?? '')),
      row('Licence', 'Free and open source', h('span', 'st-value', 'MIT')),
      row('Source code', 'Issues and releases', link),
      row('Data folder', 'Settings and to-dos live here', path)
    )
  ]
}

const SECTIONS: [string, () => HTMLElement[]][] = [
  ['Appearance', appearance],
  ['Agents', agents],
  ['Notifications', notifications],
  ['Hooks', hooks],
  ['About', about]
]

export async function openSettings(): Promise<void> {
  if (overlay) return
  if (!cfg || !info) {
    const s = await window.wall.getSettings()
    info = s.info
    apply(s.config)
  }
  returnFocus = document.activeElement
  const dialog = h('div', 'st-modal', '', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Settings' })
  const nav = h('nav', 'st-nav')
  const body = h('div', 'st-body')
  let cur = 0
  const show = (i: number): void => {
    cur = i
    nav.querySelectorAll('button').forEach((b, j) => b.setAttribute('aria-current', String(i === j)))
    body.replaceChildren(...SECTIONS[i][1]())
    body.scrollTop = 0
  }
  redraw = () => {
    show(cur)
    if (!dialog.contains(document.activeElement)) nav.querySelectorAll('button')[cur].focus()
  }
  SECTIONS.forEach(([name], i) => {
    const b = h('button', 'st-nav-item', name, { type: 'button' })
    b.onclick = () => show(i)
    nav.append(b)
  })
  const close = h('button', 'st-close', '×', { type: 'button', 'aria-label': 'Close settings' })
  close.onclick = closeSettings
  dialog.append(nav, body, close)
  overlay = h('div', 'st-overlay')
  overlay.append(dialog)
  overlay.onmousedown = (e) => e.target === overlay && closeSettings()
  overlay.onkeydown = (e) => {
    if (e.key === 'Escape') return (e.stopPropagation(), closeSettings())
    if (e.key !== 'Tab') return
    const f = [...dialog.querySelectorAll<HTMLElement>('button, input, select, a[href]')].filter((x) => !(x as HTMLInputElement).disabled && x.offsetParent !== null)
    if (!f.length) return
    const [first, last] = [f[0], f[f.length - 1]]
    if (!dialog.contains(document.activeElement)) (e.preventDefault(), first.focus())
    else if (e.shiftKey && document.activeElement === first) (e.preventDefault(), last.focus())
    else if (!e.shiftKey && document.activeElement === last) (e.preventDefault(), first.focus())
  }
  document.body.append(overlay)
  show(0)
  nav.querySelector('button')!.focus()
}

function closeSettings(): void {
  overlay?.remove()
  overlay = null
  redraw = null
  if (returnFocus instanceof HTMLElement) returnFocus.focus()
}
