import { describe, it, expect } from 'vitest'
import { shouldNotify, exitStatus, inQuietHours } from '../src/main/notify'
import type { Agent } from '../src/shared/types'

const agent = (o: Partial<Agent> = {}): Agent => ({
  id: 'a', kind: 'launched', steerable: true, title: 't', tab: 'proj',
  status: 'running', filePath: 'f', lastActivity: 0, ...o
})

describe('shouldNotify', () => {
  it('running -> needs-you notifies', () => {
    expect(shouldNotify('running', 'needs-you', agent())).toBe(true)
  })
  it('undefined -> needs-you notifies', () => {
    expect(shouldNotify(undefined, 'needs-you', agent())).toBe(true)
  })
  it('repeated needs-you does not notify', () => {
    expect(shouldNotify('needs-you', 'needs-you', agent())).toBe(false)
  })
  it('done/idle/running never notify', () => {
    for (const s of ['done', 'idle', 'running'] as const)
      expect(shouldNotify('running', s, agent())).toBe(false)
  })
  it('Background agent: no needs-you toast', () => {
    expect(shouldNotify('running', 'needs-you', agent({ tab: 'Background' }))).toBe(false)
  })
  it('Background agent still notifies on failed', () => {
    expect(shouldNotify('running', 'failed', agent({ tab: 'Background' }))).toBe(true)
  })
  it('any -> failed notifies for launched agent', () => {
    expect(shouldNotify('idle', 'failed', agent())).toBe(true)
    expect(shouldNotify(undefined, 'failed', agent())).toBe(true)
  })
  it('repeated failed does not notify', () => {
    expect(shouldNotify('failed', 'failed', agent())).toBe(false)
  })
  it('failed for non-launched agents outside Background does not notify', () => {
    for (const kind of ['outside', 'subagent', 'freecook'] as const)
      expect(shouldNotify('running', 'failed', agent({ kind }))).toBe(false)
  })
})

describe('exitStatus', () => {
  it('user-stopped -> done even with non-zero code', () => expect(exitStatus(1, true)).toBe('done'))
  it('code 0 -> done', () => expect(exitStatus(0, false)).toBe('done'))
  it('else failed', () => expect(exitStatus(1, false)).toBe('failed'))
})

describe('notification settings', () => {
  const off = { notifyNeedsYou: false, notifyBackgroundFail: false }
  it('needs-you toggle gates needs-you and launched failures', () => {
    expect(shouldNotify('running', 'needs-you', agent(), off)).toBe(false)
    expect(shouldNotify('running', 'failed', agent(), off)).toBe(false)
  })
  it('background-fail toggle gates only Background failures', () => {
    const bg = agent({ tab: 'Background', kind: 'outside' })
    expect(shouldNotify('running', 'failed', bg, off)).toBe(false)
    expect(shouldNotify('running', 'failed', bg, { ...off, notifyBackgroundFail: true })).toBe(true)
  })
  it('quiet hours, including wrap past midnight', () => {
    const q = { quietHours: true, quietFrom: '22:00', quietTo: '07:00' }
    const at = (h: number, m = 0): Date => new Date(2026, 0, 1, h, m)
    expect(inQuietHours(q, at(23))).toBe(true)
    expect(inQuietHours(q, at(6, 59))).toBe(true)
    expect(inQuietHours(q, at(7))).toBe(false)
    expect(inQuietHours({ ...q, quietHours: false }, at(23))).toBe(false)
    expect(inQuietHours({ quietHours: true, quietFrom: '09:00', quietTo: '17:00' }, at(12))).toBe(true)
  })
})
