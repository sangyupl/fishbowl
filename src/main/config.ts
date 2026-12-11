import fs from 'node:fs'
import path from 'node:path'

export interface FishbowlConfig {
  // Absolute paths to extra Claude Code config dirs (CLAUDE_CONFIG_DIR) that run "free cook" sessions.
  freeCookProfiles: string[]
}

export const CONFIG_FILE =
  process.env.FISHBOWL_CONFIG_FILE ?? path.join(process.env.APPDATA ?? '', 'Fishbowl', 'config.json')

export function loadConfig(file = CONFIG_FILE): FishbowlConfig {
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8')) as { freeCookProfiles?: unknown }
    if (Array.isArray(j.freeCookProfiles))
      return { freeCookProfiles: j.freeCookProfiles.filter((p): p is string => typeof p === 'string') }
  } catch {
    // missing or invalid: use defaults
  }
  return { freeCookProfiles: [] }
}

export const watchRootDirs = (home: string, cfg: FishbowlConfig): string[] => [
  path.join(home, '.claude', 'projects'),
  ...cfg.freeCookProfiles.map((p) => path.join(p, 'projects'))
]
