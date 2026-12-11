import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { parseLine, parseStats } from '../../src/main/transcript/parse'

const rec = (type: string, message: unknown, extra: object = {}): string =>
  JSON.stringify({ type, timestamp: '2026-12-10T17:00:00.000Z', message, ...extra })
const TS = Date.parse('2026-12-10T17:00:00.000Z')

describe('parseLine', () => {
  it('assistant_text_and_usage', () => {
    const line = rec('assistant', {
      model: 'm1',
      content: [{ type: 'thinking', thinking: 'x' }, { type: 'text', text: 'hi' }],
      usage: {
        input_tokens: 2,
        output_tokens: 393,
        cache_creation_input_tokens: 43495,
        cache_read_input_tokens: 26900
      }
    })
    expect(parseLine(line)).toEqual([
      { kind: 'text', role: 'assistant', text: 'hi', ts: TS },
      { kind: 'usage', model: 'm1', input: 2, output: 393, cacheWrite: 43495, cacheRead: 26900, ts: TS }
    ])
  })

  it('tool_use_and_result', () => {
    const use = rec('assistant', {
      content: [{ type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'ls' } }]
    })
    expect(parseLine(use)).toEqual([
      { kind: 'tool_use', id: 't1', name: 'Bash', input: { command: 'ls' }, ts: TS }
    ])
    const res = rec('user', { content: [{ type: 'tool_result', tool_use_id: 't1', content: 'ok' }] })
    expect(parseLine(res)).toEqual([
      { kind: 'tool_result', toolUseId: 't1', text: 'ok', isError: false, ts: TS }
    ])
    const arr = rec('user', {
      content: [
        {
          type: 'tool_result',
          tool_use_id: 't2',
          is_error: true,
          content: [{ type: 'text', text: 'a' }, { type: 'text', text: 'b' }]
        }
      ]
    })
    expect(parseLine(arr)).toEqual([
      { kind: 'tool_result', toolUseId: 't2', text: 'a\nb', isError: true, ts: TS }
    ])
  })

  it('user string prompt is a user text event', () => {
    expect(parseLine(rec('user', { content: 'go' }))).toEqual([
      { kind: 'text', role: 'user', text: 'go', ts: TS }
    ])
  })

  it('meta_from_first_record', () => {
    const ev = parseLine(rec('user', { content: 'x' }, { cwd: 'C:\\p', entrypoint: 'sdk-cli', sessionId: 's' }))
    expect(ev).toContainEqual({ kind: 'meta', cwd: 'C:\\p', entrypoint: 'sdk-cli', sessionId: 's', ts: TS })
  })

  it('unknown_record_types_are_skipped', () => {
    expect(parseLine('{"type":"atis-latch"}')).toEqual([])
    const before = parseStats.skipped
    expect(parseLine('{not json')).toEqual([])
    expect(parseStats.skipped).toBe(before + 1)
  })

  it('parses the fixture file', () => {
    const lines = readFileSync('tests/fixtures/session-basic.jsonl', 'utf8').trim().split('\n')
    const kinds = lines.flatMap(parseLine).map((e) => e.kind)
    expect(kinds).toEqual([
      'meta', 'text',
      'meta', 'text', 'tool_use', 'usage',
      'meta', 'tool_result',
      'meta', 'text', 'usage'
    ])
  })
})
