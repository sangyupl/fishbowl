import fs from 'node:fs'
import path from 'node:path'

export interface AgentWallConfig {
  // Absolute paths to extra Claude Code config dirs (CLAUDE_CONFIG_DIR) that run "free cook" sessions.
  freeCookProfiles: string[]
}

export const CONFIG_FILE =
  process.env.AGENT_WALL_CONFIG_FILE ?? path.join(process.env.APPDATA ?? '', 'Agent Wall', 'config.json')

export function loadConfig(file = CONFIG_FILE): AgentWallConfig {
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8')) as { freeCookProfiles?: unknown }
    if (Array.isArray(j.freeCookProfiles))
      return { freeCookProfiles: j.freeCookProfiles.filter((p): p is string => typeof p === 'string') }
  } catch {
    // missing or invalid: use defaults
  }
  return { freeCookProfiles: [] }
}

export const watchRootDirs = (home: string, cfg: AgentWallConfig): string[] => [
  path.join(home, '.claude', 'projects'),
  ...cfg.freeCookProfiles.map((p) => path.join(p, 'projects'))
]
