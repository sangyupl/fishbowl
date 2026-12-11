import { describe, it, expect } from 'vitest'
import * as pty from '@lydell/node-pty'

describe('pty smoke', () => {
  it('spawns powershell and receives output', async () => {
    const p = pty.spawn('powershell.exe', ['-NoProfile', '-Command', 'echo hi'], {
      cols: 80,
      rows: 24
    })
    const out = await new Promise<string>((resolve) => {
      let buf = ''
      p.onData((d) => {
        buf += d
        if (buf.includes('hi')) resolve(buf)
      })
      setTimeout(() => resolve(buf), 4500)
    })
    p.kill()
    expect(out).toContain('hi')
  }, 5000)
})
