import { describe, it, expect } from 'vitest'
import { shouldNotify, exitStatus } from '../src/main/notify'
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
