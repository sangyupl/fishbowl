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
export interface Todo {
  id: string
  text: string
  sessionId?: string
  created: number
  source: 'claude' | 'permission' | 'question'
  done?: boolean
  note?: string
  delivery?: 'queued' | 'delivered' | 'not-delivered'
}
