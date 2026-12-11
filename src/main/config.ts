import fs from 'node:fs'
import path from 'node:path'
import type { FishbowlConfig } from '../shared/types'

export type { FishbowlConfig }

export const DEFAULT_CONFIG: FishbowlConfig = {
  freeCookProfiles: [],
  theme: 'black',
  accent: '#d97757',
  uiFont: 'Segoe UI',
  uiFontSize: 13,
  paneFontSize: 13,
  density: 'comfortable',
  maxPanes: 8,
  notifyNeedsYou: true,
  flashTaskbar: true,
  notifyBackgroundFail: true,
  quietHours: false,
  quietFrom: '22:00',
  quietTo: '07:00'
}

export const CONFIG_FILE =
  process.env.FISHBOWL_CONFIG_FILE ?? path.join(process.env.APPDATA ?? '', 'Fishbowl', 'config.json')

const inRange = (v: unknown, lo: number, hi: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi
const isBool = (v: unknown): v is boolean => typeof v === 'boolean'
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const SAFE_FONT = /^[A-Za-z0-9 ._-]{1,64}$/ // no quotes/semicolons: the name goes into a CSS font-family

// Validate every field of `patch` (untrusted: disk or renderer); bad or missing fields keep `base`.
export function mergeConfig(base: FishbowlConfig, patch: unknown): FishbowlConfig {
  const p = (typeof patch === 'object' && patch !== null ? patch : {}) as Record<string, unknown>
  const out: FishbowlConfig = { ...base }
  if (Array.isArray(p.freeCookProfiles))
    out.freeCookProfiles = [
      ...new Set(
        p.freeCookProfiles.filter(
          (x): x is string => typeof x === 'string' && x.trim() !== '' && x.length <= 260 && path.win32.isAbsolute(x) && !x.startsWith('\\\\') && !/[\0\r\n]/.test(x)
        )
      )
    ].slice(0, 20)
  if (p.theme === 'black' || p.theme === 'grey') out.theme = p.theme
  if (typeof p.accent === 'string' && /^#[0-9a-fA-F]{6}$/.test(p.accent)) out.accent = p.accent.toLowerCase()
  if (typeof p.uiFont === 'string' && SAFE_FONT.test(p.uiFont.trim())) out.uiFont = p.uiFont.trim()
  if (inRange(p.uiFontSize, 12, 16)) out.uiFontSize = p.uiFontSize
  if (inRange(p.paneFontSize, 11, 18)) out.paneFontSize = p.paneFontSize
  if (p.density === 'comfortable' || p.density === 'compact') out.density = p.density
  if (inRange(p.maxPanes, 2, 16)) out.maxPanes = p.maxPanes
  for (const k of ['notifyNeedsYou', 'flashTaskbar', 'notifyBackgroundFail', 'quietHours'] as const)
    if (isBool(p[k])) out[k] = p[k]
  for (const k of ['quietFrom', 'quietTo'] as const) if (typeof p[k] === 'string' && TIME.test(p[k])) out[k] = p[k]
  return out
}

export const readRaw = (file: string): Record<string, unknown> => {
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8'))
    return typeof j === 'object' && j !== null && !Array.isArray(j) ? j : {}
  } catch {
    return {} // missing or invalid: use defaults
  }
}

export const loadConfig = (file = CONFIG_FILE): FishbowlConfig => mergeConfig(DEFAULT_CONFIG, readRaw(file))

// Validate `patch` over the current config, keep unknown keys already in the file, write atomically.
export function saveConfig(patch: unknown, file = CONFIG_FILE): FishbowlConfig {
  const next = mergeConfig(loadConfig(file), patch)
  const tmp = `${file}.${process.pid}.tmp`
  fs.mkdirSync(path.dirname(file), { recursive: true })
  try {
    fs.writeFileSync(tmp, JSON.stringify({ ...readRaw(file), ...next }, null, 2))
    fs.renameSync(tmp, file)
  } catch (e) {
    fs.rmSync(tmp, { force: true })
    throw e
  }
  return next
}

// Detect only (never installs): are Fishbowl's hooks in the user's global Claude settings?
export function globalHooksInstalled(settingsFile: string): boolean {
  return JSON.stringify(readRaw(settingsFile).hooks ?? {}).includes('hook-relay')
}

export const watchRootDirs = (home: string, cfg: Pick<FishbowlConfig, 'freeCookProfiles'>): string[] => [
  path.join(home, '.claude', 'projects'),
  ...cfg.freeCookProfiles.map((p) => path.join(p, 'projects'))
]
