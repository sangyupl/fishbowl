import fs from 'node:fs'

export class Tail {
  private offset = 0
  private carry: Buffer = Buffer.alloc(0)
  private primed: boolean

  constructor(
    private path: string,
    startAt: 'start' | 'end' = 'start'
  ) {
    this.primed = startAt === 'start'
  }

  read(): string[] {
    let fd: number
    try {
      fd = fs.openSync(this.path, 'r')
    } catch {
      return []
    }
    try {
      const size = fs.fstatSync(fd).size
      if (!this.primed) {
        this.offset = size
        this.primed = true
        return []
      }
      if (size < this.offset) {
        this.offset = 0
        this.carry = Buffer.alloc(0)
      }
      const buf = Buffer.alloc(size - this.offset)
      const n = fs.readSync(fd, buf, 0, buf.length, this.offset)
      this.offset += n
      // Carry raw bytes, not text, so a multi-byte character split across reads decodes intact.
      const all = Buffer.concat([this.carry, buf.subarray(0, n)])
      const cut = all.lastIndexOf(0x0a)
      this.carry = all.subarray(cut + 1)
      if (cut < 0) return []
      return all
        .subarray(0, cut)
        .toString('utf8')
        .split('\n')
        .map((l) => l.replace(/\r$/, ''))
        .filter((l) => l !== '')
    } catch {
      return []
    } finally {
      fs.closeSync(fd)
    }
  }
}
