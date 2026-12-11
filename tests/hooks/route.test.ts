import { describe, it, expect } from 'vitest'
import { routeHook } from '../../src/main/hooks/route'
import type { HookMsg } from '../../src/main/hooks/server'

const h = (o: Partial<HookMsg> = {}): HookMsg => ({ event: 'Stop', sessionId: 'new', ...o })
const owns = (id: string): boolean => id === 'L'

describe('routeHook', () => {
  it('same id unchanged', () => expect(routeHook(h({ sessionId: 'L', launchId: 'L' }), owns)).toEqual(h({ sessionId: 'L', launchId: 'L' })))
  it('owned launchId remaps', () => expect(routeHook(h({ launchId: 'L' }), owns).sessionId).toBe('L'))
  it('unowned launchId unchanged', () => expect(routeHook(h({ launchId: 'X' }), owns).sessionId).toBe('new'))
  it('no launchId unchanged', () => expect(routeHook(h(), owns).sessionId).toBe('new'))
})
