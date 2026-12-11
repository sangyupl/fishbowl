import { describe, it, expect } from 'vitest'
import { cssVars, fontStack, themeBg } from '../../src/renderer/settings-model'
import { DEFAULT_CONFIG } from '../../src/main/config'

describe('settings-model', () => {
  it('defaults override nothing but the accent', () => {
    const v = cssVars(DEFAULT_CONFIG)
    expect(Object.entries(v).filter(([k, x]) => x && k !== '--accent')).toEqual([])
  })
  it('non-default values become variables', () => {
    const v = cssVars({ ...DEFAULT_CONFIG, accent: '#112233', uiFont: 'Cascadia Mono', uiFontSize: 15, paneFontSize: 12 })
    expect(v).toMatchObject({ '--accent': '#112233', '--font': '"Cascadia Mono", monospace', '--ui-size': '15px', '--pane-font': '12px' })
  })
  it('grey overrides every surface token; black clears them', () => {
    const g = cssVars({ ...DEFAULT_CONFIG, theme: 'grey' })
    for (const k of ['--bg', '--bg-hover', '--line', '--ui2']) expect(g[k]).not.toBe('')
    expect(themeBg({ theme: 'grey' })).toBe(g['--bg'])
    expect(cssVars(DEFAULT_CONFIG)['--bg']).toBe('')
  })
  it('monospace fallback for code fonts', () => {
    expect(fontStack('Source Code Pro')).toBe('"Source Code Pro", monospace')
  })
})
