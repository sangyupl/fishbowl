import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { loadConfig, saveConfig, mergeConfig, globalHooksInstalled, DEFAULT_CONFIG, watchRootDirs } from '../src/main/config'

let dir: string
let file: string
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cfg-'))
  file = path.join(dir, 'config.json')
})
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

describe('loadConfig', () => {
  it('missing file gives default', () => {
    expect(loadConfig(file)).toEqual(DEFAULT_CONFIG)
  })
  it('valid file gives values, dropping non-strings', () => {
    fs.writeFileSync(file, JSON.stringify({ freeCookProfiles: ['C:\\p\\free', 5, null] }))
    expect(loadConfig(file)).toEqual({ ...DEFAULT_CONFIG, freeCookProfiles: ['C:\\p\\free'] })
  })
  it('drops blank profiles', () => {
    fs.writeFileSync(file, JSON.stringify({ freeCookProfiles: ['', '  ', 'C:\\p\\free'] }))
    expect(loadConfig(file)).toEqual({ ...DEFAULT_CONFIG, freeCookProfiles: ['C:\\p\\free'] })
  })
  it('invalid json gives default', () => {
    fs.writeFileSync(file, '{nope')
    expect(loadConfig(file)).toEqual(DEFAULT_CONFIG)
  })
  it('wrong shape gives default', () => {
    fs.writeFileSync(file, JSON.stringify({ freeCookProfiles: 'x' }))
    expect(loadConfig(file)).toEqual(DEFAULT_CONFIG)
  })
})

describe('watchRootDirs', () => {
  it('home projects plus each profile projects', () => {
    expect(watchRootDirs('C:\\Users\\example', { freeCookProfiles: ['C:\\p\\free'] })).toEqual([
      path.join('C:\\Users\\example', '.claude', 'projects'),
      path.join('C:\\p\\free', 'projects')
    ])
  })
})

describe('mergeConfig validation', () => {
  const m = (p: unknown) => mergeConfig(DEFAULT_CONFIG, p)
  it('accepts good values', () => {
    const c = m({ theme: 'grey', accent: '#ABCDEF', uiFont: 'Cascadia Mono', uiFontSize: 16, paneFontSize: 11, maxPanes: 16, density: 'compact', quietHours: true, quietFrom: '23:30' })
    expect(c).toMatchObject({ theme: 'grey', accent: '#abcdef', uiFont: 'Cascadia Mono', uiFontSize: 16, paneFontSize: 11, maxPanes: 16, density: 'compact', quietHours: true, quietFrom: '23:30' })
  })
  it('rejects out-of-range, wrong-type and unsafe values (keeps base)', () => {
    expect(
      m({ uiFontSize: 17, paneFontSize: 10, maxPanes: 1, accent: 'red', uiFont: 'a;b"', theme: 'neon', density: 1, notifyNeedsYou: 'yes', quietFrom: '25:00', maxPanes2: 3 })
    ).toEqual(DEFAULT_CONFIG)
    expect(m({ uiFont: 'x'.repeat(65) }).uiFont).toBe(DEFAULT_CONFIG.uiFont)
    expect(m({ maxPanes: 2.5 }).maxPanes).toBe(8)
    expect(m(null)).toEqual(DEFAULT_CONFIG)
  })
  it('keeps only absolute, deduped profile paths without control characters', () => {
    expect(m({ freeCookProfiles: ['C:\\a', 'C:\\a', 'C:\\b\nc', 'rel\\dir', '..\\x', '\\\\host\\share\\p', 3] }).freeCookProfiles).toEqual(['C:\\a'])
  })
})

describe('saveConfig', () => {
  it('keeps unknown keys, merges patch, writes atomically (no temp left)', () => {
    fs.writeFileSync(file, JSON.stringify({ futureThing: { x: 1 }, maxPanes: 6 }))
    const c = saveConfig({ theme: 'grey', maxPanes: 99 }, file)
    expect(c.theme).toBe('grey')
    expect(c.maxPanes).toBe(6) // invalid patch value ignored, disk value kept
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'))
    expect(raw.futureThing).toEqual({ x: 1 })
    expect(raw.theme).toBe('grey')
    expect(fs.readdirSync(dir)).toEqual(['config.json'])
    expect(loadConfig(file)).toEqual(c)
  })
  it('creates the file and folder when missing', () => {
    const f = path.join(dir, 'sub', 'config.json')
    expect(saveConfig({ density: 'compact' }, f).density).toBe('compact')
    expect(loadConfig(f).density).toBe('compact')
  })
})

describe('globalHooksInstalled', () => {
  it('detects the relay in hooks, false otherwise', () => {
    fs.writeFileSync(file, JSON.stringify({ hooks: { Stop: [{ hooks: [{ command: 'node "C:\\x\\hook-relay.mjs"' }] }] } }))
    expect(globalHooksInstalled(file)).toBe(true)
    fs.writeFileSync(file, JSON.stringify({ hooks: {} }))
    expect(globalHooksInstalled(file)).toBe(false)
    expect(globalHooksInstalled(path.join(dir, 'nope.json'))).toBe(false)
  })
})
