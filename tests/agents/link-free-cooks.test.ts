import { describe, it, expect } from 'vitest'
import { linkFreeCook } from '../../src/main/agents/link-free-cooks'

const call = (command: string, ts: number, sessionId = 'p') => ({ sessionId, toolUse: { input: { command } }, ts, tab: 't' })
const profiles = ['C:\\Users\\example\\.claude\\profiles\\free']
describe('linkFreeCook', () => {
  it('links_cook_by_prompt', () => {
    const cook = { firstPrompt: 'do the thing', startTs: 100_000 }
    expect(linkFreeCook(cook, [call('x profiles/free do the thing', 90_000)], profiles)).toBe('p')
    expect(linkFreeCook(cook, [call('x profiles\\free do the thing', 90_000)], profiles)).toBe('p')
    expect(linkFreeCook(cook, [call('x do the thing', 90_000)], profiles)).toBeUndefined()
    expect(linkFreeCook({ ...cook, startTs: 100_000 + 11 * 60_000 }, [call('profiles/free do the thing', 100_000)], profiles)).toBeUndefined()
  })
  it('matches full path and no profiles means no link', () => {
    const cook = { firstPrompt: 'go', startTs: 100_000 }
    expect(linkFreeCook(cook, [call('claude C:/USERS/example/.claude/profiles/free -p go', 90_000)], profiles)).toBe('p')
    expect(linkFreeCook(cook, [call('profiles/free go', 90_000)], [])).toBeUndefined()
  })
  it('links_cook_by_time_fallback', () => {
    const cook = { firstPrompt: 'unrelated', startTs: 100_000 }
    expect(linkFreeCook(cook, [call('profiles/free go', 70_000)], profiles)).toBe('p')
    expect(linkFreeCook(cook, [call('profiles/free a', 70_000), call('profiles/free b', 80_000, 'q')], profiles)).toBeUndefined()
  })
})
