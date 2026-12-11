import fs from 'node:fs'
import path from 'node:path'
import type { Layout } from '../shared/types'
import { SIDEBAR_MAX, SIDEBAR_MIN, SECTION_MIN } from '../shared/layout-limits'
import { readRaw } from './config'

export const LAYOUT_FILE =
  process.env.FISHBOWL_LAYOUT_FILE ?? path.join(process.env.APPDATA ?? '', 'Fishbowl', 'layout.json')

export const DEFAULT_LAYOUT: Layout = { secs: {}, grid: {} }

const SHAPE_KEY = /^([1-9]|1[0-6])$/

const num = (v: unknown, lo: number, hi: number): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : undefined

// each array: 1..max finite positive numbers, normalised to sum 1, none under 2 %
function fractions(v: unknown, max: number): number[] | undefined {
  if (!Array.isArray(v) || v.length < 1 || v.length > max) return undefined
  if (!v.every((x) => typeof x === 'number' && Number.isFinite(x) && x > 0)) return undefined
  const sum = (v as number[]).reduce((a, b) => a + b, 0)
  const out = (v as number[]).map((x) => Math.round((x / sum) * 1e5) / 1e5)
  return out.every((x) => x >= 0.02) ? out : undefined
}

// Validate `patch` (untrusted: disk or renderer) over `base`; bad fields keep base, null removes a value.
export function mergeLayout(base: Layout, patch: unknown): Layout {
  const p = (typeof patch === 'object' && patch !== null ? patch : {}) as Record<string, unknown>
  const out: Layout = { sidebar: base.sidebar, secs: { ...base.secs }, grid: { ...base.grid } }
  if (p.sidebar === null) delete out.sidebar
  else {
    const v = num(p.sidebar, SIDEBAR_MIN, SIDEBAR_MAX)
    if (v !== undefined) out.sidebar = v
  }
  const s = (typeof p.secs === 'object' && p.secs !== null ? p.secs : {}) as Record<string, unknown>
  for (const k of ['plan', 'todos'] as const) {
    if (s[k] === null) delete out.secs[k]
    else {
      const v = num(s[k], SECTION_MIN, 4000)
      if (v !== undefined) out.secs[k] = v
    }
  }
  const g = (typeof p.grid === 'object' && p.grid !== null ? p.grid : {}) as Record<string, unknown>
  for (const key of Object.keys(g)) {
    if (!SHAPE_KEY.test(key)) continue
    const e = g[key] as { cols?: unknown; rows?: unknown } | null
    if (e === null) delete out.grid[key]
    else if (typeof e === 'object') {
      const cols = fractions(e.cols, 3)
      const rows = fractions(e.rows, 8)
      if (cols && rows) out.grid[key] = { cols, rows }
    }
  }
  if (out.sidebar === undefined) delete out.sidebar
  return out
}

export const loadLayout = (file = LAYOUT_FILE): Layout => mergeLayout(DEFAULT_LAYOUT, readRaw(file))

// Validate `patch` over the current layout, keep unknown keys already in the file, write atomically.
export function saveLayout(patch: unknown, file = LAYOUT_FILE): Layout {
  const next = mergeLayout(loadLayout(file), patch)
  const tmp = `${file}.${process.pid}.tmp`
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const raw = readRaw(file)
  if (next.sidebar === undefined) delete raw.sidebar
  // keep what this version does not understand (e.g. grid shapes or section keys a newer build wrote)
  const keep = (old: unknown, ok: (k: string) => boolean): Record<string, unknown> =>
    typeof old === 'object' && old !== null && !Array.isArray(old) ? Object.fromEntries(Object.entries(old).filter(([k]) => !ok(k))) : {}
  const grid = { ...keep(raw.grid, (k) => SHAPE_KEY.test(k)), ...next.grid }
  const secs = { ...keep(raw.secs, (k) => k === 'plan' || k === 'todos'), ...next.secs }
  try {
    fs.writeFileSync(tmp, JSON.stringify({ ...raw, ...next, grid, secs }, null, 2))
    fs.renameSync(tmp, file)
  } catch (e) {
    fs.rmSync(tmp, { force: true })
    throw e
  }
  return next
}
