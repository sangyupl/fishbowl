import { describe, it, expect } from 'vitest'
import { statusFromHook, EarlyStatus } from '../../src/main/hooks/status'

const h = (event: any, notificationType?: string) => ({ event, sessionId: 's', notificationType })

describe('statusFromHook', () => {
  it('maps events', () => {
    expect(statusFromHook(h('UserPromptSubmit'))).toBe('running')
    expect(statusFromHook(h('SessionStart'))).toBe('running')
    expect(statusFromHook(h('Stop'))).toBe('idle')
    expect(statusFromHook(h('Notification', 'permission_prompt'))).toBe('needs-you')
    expect(statusFromHook(h('Notification', 'idle_prompt'))).toBe('idle')
    expect(statusFromHook(h('Notification', 'auth_success'))).toBeUndefined()
    expect(statusFromHook(h('Notification'))).toBeUndefined()
  })
})

describe('EarlyStatus', () => {
  it('keeps the last status until taken once', () => {
    const e = new EarlyStatus()
    e.record('s', 'running')
    e.record('s', 'needs-you')
    expect(e.take('s')).toBe('needs-you')
    expect(e.take('s')).toBeUndefined()
  })
})
