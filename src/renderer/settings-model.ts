import type { FishbowlConfig } from '../shared/types'

export const UI_FONTS = ['Segoe UI', 'Source Code Pro', 'Cascadia Mono']
export const DEFAULT_UI_FONT = 'Segoe UI' // = the stylesheet's own --font stack, so it needs no override

// font-family value for a validated font name (main only allows [A-Za-z0-9 ._-])
export const fontStack = (name: string): string =>
  `"${name}", ${/mono|code|consolas/i.test(name) ? 'monospace' : 'system-ui, sans-serif'}`

// Surface tokens of the grey theme; black is the stylesheet default and needs no override.
export const GREY: Record<string, string> = { '--bg': '#1b1d21', '--bg-hover': '#272a2f', '--line': '#2d3036', '--ui2': '#3d4148', '--faint': '#8b93a0' }
export const BLACK_BG = '#090a0b'
export const themeBg = (c: Pick<FishbowlConfig, 'theme'>): string => (c.theme === 'grey' ? GREY['--bg'] : BLACK_BG)

// CSS variables for :root. An empty string means "remove the override" (stylesheet default applies).
export const cssVars = (c: FishbowlConfig): Record<string, string> => ({
  '--accent': c.accent,
  '--font': c.uiFont === DEFAULT_UI_FONT ? '' : fontStack(c.uiFont),
  '--ui-size': c.uiFontSize === 13 ? '' : `${c.uiFontSize}px`,
  '--pane-font': c.paneFontSize === 13 ? '' : `${c.paneFontSize}px`,
  ...Object.fromEntries(Object.keys(GREY).map((k) => [k, c.theme === 'grey' ? GREY[k] : '']))
})
