export type AgentKind = 'launched' | 'outside' | 'subagent' | 'freecook'
export type AgentStatus = 'running' | 'idle' | 'needs-you' | 'done' | 'failed'
export interface Agent {
  id: string // sessionId, or `${sessionId}/agent-<id>` for subagents
  kind: AgentKind
  steerable: boolean
  parentId?: string
  title: string
  model?: string
  tab: string // tab key (project folder) or 'Background'
  status: AgentStatus
  filePath: string
  lastActivity: number
}
export type AgentEvent =
  | { kind: 'text'; role: 'user' | 'assistant'; text: string; ts: number }
  | { kind: 'tool_use'; id: string; name: string; input: unknown; ts: number }
  | { kind: 'tool_result'; toolUseId: string; text: string; isError: boolean; ts: number }
  | {
      kind: 'usage'
      model: string
      input: number
      output: number
      cacheWrite: number
      cacheRead: number
      ts: number
    }
  | { kind: 'meta'; cwd?: string; entrypoint?: string; sessionId?: string; ts: number }
export interface PlanStep {
  list: string
  task: string
  status: 'todo' | 'doing' | 'done' | 'dropped'
}
export interface PlanUpdate {
  tab: string
  plan: { list: string; steps: PlanStep[] } | null
}
export interface Todo {
  id: string
  text: string
  sessionId?: string
  created: number
  source: 'claude' | 'permission' | 'question'
  done?: boolean
  doneAt?: number
  note?: string
  delivery?: 'queued' | 'delivered' | 'not-delivered'
}

export interface FishbowlConfig {
  // Absolute paths to extra Claude Code config dirs (CLAUDE_CONFIG_DIR) that run "free cook" sessions.
  freeCookProfiles: string[]
  theme: 'black' | 'grey'
  accent: string // #rrggbb
  uiFont: string
  uiFontSize: number // 12-16
  paneFontSize: number // 11-18
  density: 'comfortable' | 'compact'
  maxPanes: number // 2-16
  notifyNeedsYou: boolean
  flashTaskbar: boolean
  notifyBackgroundFail: boolean
  quietHours: boolean
  quietFrom: string // HH:MM
  quietTo: string // HH:MM
}
// Pane/sidebar sizes. grid fractions are per pane count (key = "3"), so they survive panes coming and going.
export interface Layout {
  sidebar?: number // px
  secs: { plan?: number; todos?: number } // px; agents takes the rest
  grid: Record<string, { cols: number[]; rows: number[] }> // each array sums to 1
}
export interface LayoutPatch {
  sidebar?: number | null // null = back to default
  secs?: { plan?: number | null; todos?: number | null }
  grid?: Record<string, { cols: number[]; rows: number[] } | null>
}
export interface SettingsState {
  config: FishbowlConfig
  info: { version: string; dataDir: string; globalHooks: boolean }
}

export const Channels = {
  agents: 'wall:agents', // main -> renderer: Agent[] (upserts)
  events: 'wall:events', // main -> renderer: { id, events }[]
  ptyData: 'wall:pty-data', // main -> renderer: (id, data)
  ptyExit: 'wall:pty-exit', // main -> renderer: (id, code)
  todos: 'wall:todos', // main -> renderer: Todo[] (not wired yet)
  plan: 'wall:plan', // main -> renderer: PlanUpdate[] (changed tabs only)
  focusAgent: 'wall:focus-agent', // main -> renderer: agent id (notification clicked)
  launch: 'wall:launch', // invoke -> sessionId
  write: 'wall:write',
  interrupt: 'wall:interrupt',
  stop: 'wall:stop',
  resize: 'wall:resize',
  tick: 'wall:tick',
  settingsGet: 'wall:settings-get', // invoke -> SettingsState
  settingsSet: 'wall:settings-set', // invoke (patch) -> FishbowlConfig (validated, saved)
  openDataDir: 'wall:open-data-dir',
  layoutGet: 'wall:layout-get', // invoke -> Layout
  layoutSet: 'wall:layout-set' // invoke (LayoutPatch) -> Layout (validated, saved)
} as const

export interface LaunchOpts {
  tab?: string
  cwd?: string
  name?: string
}

export interface WallApi {
  onAgents(cb: (agents: Agent[]) => void): () => void
  onEvents(cb: (batch: { id: string; events: AgentEvent[] }[]) => void): () => void
  onPtyData(cb: (id: string, data: string) => void): () => void
  onPtyExit(cb: (id: string, code: number) => void): () => void
  onTodos(cb: (todos: Todo[]) => void): () => void
  onPlan(cb: (updates: PlanUpdate[]) => void): () => void
  onFocusAgent(cb: (id: string) => void): () => void
  launch(opts: LaunchOpts): Promise<string>
  write(id: string, data: string): void
  interrupt(id: string): void
  stop(id: string): void
  resize(id: string, cols: number, rows: number): void
  tick(id: string, note?: string): void
  getSettings(): Promise<SettingsState>
  setSettings(patch: Partial<FishbowlConfig>): Promise<FishbowlConfig>
  openDataDir(): Promise<void>
  getLayout(): Promise<Layout>
  setLayout(patch: LayoutPatch): Promise<Layout>
}
