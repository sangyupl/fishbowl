import type { HookMsg } from './server'

// /clear and /resume change the hook's session_id but not the pty we launched: follow the pty.
// A child claude started from a launched pane has no hooks of its own today (global hooks were declined).
export function routeHook(h: HookMsg, owns: (id: string) => boolean): HookMsg {
  return h.launchId && h.launchId !== h.sessionId && owns(h.launchId) ? { ...h, sessionId: h.launchId } : h
}
