import type { PlanStep, Todo } from '../shared/types'
import type { AgentNode } from './tree-model'

/** Plan only with a plan, To-dos only with open to-dos; Agents is always there. */
export function visibleSections(steps: PlanStep[] | undefined, todos: Todo[]): { plan: boolean; todos: boolean } {
  return { plan: !!steps?.length, todos: listedTodos(todos).length > 0 }
}

/** Open to-dos, plus ticked ones whose delivery is still waiting or failed (they vanish once delivered). */
export const listedTodos = (todos: Todo[]): Todo[] => todos.filter((t) => !t.done || t.delivery === 'queued' || t.delivery === 'not-delivered')

export type StepState = 'done' | 'now' | 'later'
export const stepState = (s: PlanStep['status']): StepState => (s === 'done' || s === 'dropped' ? 'done' : s === 'doing' ? 'now' : 'later')

const allDone = (n: AgentNode): boolean => n.agent.status === 'done' && n.children.every(allDone)

/** Children whose whole subtree is done fold into one "N finished" row; anything with a live descendant stays visible. */
export function foldFinished(children: AgentNode[]): { live: AgentNode[]; finished: AgentNode[] } {
  return { live: children.filter((c) => !allDone(c)), finished: children.filter(allDone) }
}

const DELIVERY = { queued: 'waiting for agent…', delivered: 'sent', 'not-delivered': 'not delivered' } as const

/** The muted second line under a to-do: who is waiting (with a Go to agent link) and/or delivery state. */
export function todoSubline(t: Todo, agentName?: string): { text: string; goTo: boolean } | null {
  const waits = t.source === 'permission' || t.source === 'question'
  const parts: string[] = []
  if (waits) parts.push(`${agentName || 'Agent'} is waiting`)
  if (t.delivery) parts.push(DELIVERY[t.delivery])
  return parts.length ? { text: parts.join(' · '), goTo: waits } : null
}
