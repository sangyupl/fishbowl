import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { loadLayout, saveLayout, mergeLayout, DEFAULT_LAYOUT } from '../src/main/layout'

let dir: string
let file: string
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lay-'))
  file = path.join(dir, 'layout.json')
})
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

describe('mergeLayout', () => {
  it('clamps the sidebar and sections', () => {
    expect(mergeLayout(DEFAULT_LAYOUT, { sidebar: 9999 }).sidebar).toBe(420)
    expect(mergeLayout(DEFAULT_LAYOUT, { sidebar: 10 }).sidebar).toBe(200)
    expect(mergeLayout(DEFAULT_LAYOUT, { secs: { plan: 5, todos: 150.4 } }).secs).toEqual({ plan: 64, todos: 150 })
  })
  it('ignores junk and keeps base', () => {
    const base = { sidebar: 300, secs: {}, grid: {} }
    expect(mergeLayout(base, { sidebar: 'x', secs: 5, grid: [] })).toEqual(base)
    expect(mergeLayout(base, 'nope')).toEqual(base)
  })
  it('null resets', () => {
    const base = { sidebar: 300, secs: { plan: 100 }, grid: { '3': { cols: [0.5, 0.5], rows: [0.5, 0.5] } } }
    expect(mergeLayout(base, { sidebar: null, secs: { plan: null }, grid: { '3': null } })).toEqual({ secs: {}, grid: {} })
  })
  it('normalises grid fractions and rejects bad ones', () => {
    const r = mergeLayout(DEFAULT_LAYOUT, {
      grid: { '3': { cols: [1, 1], rows: [3, 1] }, '4': { cols: [0.99, 0.001], rows: [1, 1] }, '99': { cols: [1], rows: [1] }, '2': { cols: [1, -1], rows: [1] } }
    })
    expect(r.grid).toEqual({ '3': { cols: [0.5, 0.5], rows: [0.75, 0.25] } })
  })
})

describe('save/load', () => {
  it('round-trips and keeps unknown keys', () => {
    fs.writeFileSync(file, JSON.stringify({ future: { a: 1 } }))
    saveLayout({ sidebar: 320 }, file)
    saveLayout({ grid: { '3': { cols: [0.6, 0.4], rows: [0.5, 0.5] } } }, file)
    expect(loadLayout(file).sidebar).toBe(320)
    expect(loadLayout(file).grid['3'].cols).toEqual([0.6, 0.4])
    expect(JSON.parse(fs.readFileSync(file, 'utf8')).future).toEqual({ a: 1 })
  })
  it('keeps grid shapes and section keys it does not know', () => {
    fs.writeFileSync(file, JSON.stringify({ grid: { '20': { cols: [1], rows: [1] } }, secs: { future: 5 } }))
    saveLayout({ grid: { '3': { cols: [0.6, 0.4], rows: [0.5, 0.5] } }, secs: { plan: 100 } }, file)
    saveLayout({ grid: { '3': null } }, file)
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'))
    expect(raw.grid).toEqual({ '20': { cols: [1], rows: [1] } })
    expect(raw.secs).toEqual({ future: 5, plan: 100 })
  })
  it('reset removes the sidebar from disk', () => {
    saveLayout({ sidebar: 320 }, file)
    saveLayout({ sidebar: null }, file)
    expect(JSON.parse(fs.readFileSync(file, 'utf8')).sidebar).toBeUndefined()
  })
  it('bad file gives default', () => {
    fs.writeFileSync(file, '{nope')
    expect(loadLayout(file)).toEqual(DEFAULT_LAYOUT)
  })
})
