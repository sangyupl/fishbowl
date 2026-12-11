import { describe, it, expect } from 'vitest'
import { classify } from '../../src/main/agents/classify'

const home = 'C:\\Users\\example'
describe('classify', () => {
  it('launched uses cwd basename', () => {
    expect(classify({ cwd: 'C:\\Users\\example\\repos\\my-app' }, { launched: true, home })).toBe('my-app')
    expect(classify({ cwd: 'c:\\users\\EXAMPLE\\' }, { launched: true, home })).toBe('home')
    expect(classify({}, { launched: true, home })).toBe('home')
  })
  it('sdk-cli unlinked is Background; linked uses parent tab', () => {
    expect(classify({ cwd: home, entrypoint: 'sdk-cli' }, { launched: false })).toBe('Background')
    expect(classify({ entrypoint: 'sdk-cli' }, { launched: false, linkedParentTab: 'web-site' })).toBe('web-site')
  })
})
