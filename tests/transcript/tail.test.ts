import { afterEach, beforeEach, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Tail } from '../../src/main/transcript/tail'

let dir: string
let file: string
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-'))
  file = path.join(dir, 't.jsonl')
})
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

it('tail_reads_new_lines', () => {
  fs.writeFileSync(file, 'a\nb\n')
  const t = new Tail(file)
  expect(t.read()).toEqual(['a', 'b'])
  fs.appendFileSync(file, 'c\n')
  expect(t.read()).toEqual(['c'])
  expect(t.read()).toEqual([])
})

it('tail_partial_line', () => {
  fs.writeFileSync(file, '')
  const t = new Tail(file)
  fs.appendFileSync(file, '{"a":')
  expect(t.read()).toEqual([])
  fs.appendFileSync(file, '1}\n')
  expect(t.read()).toEqual(['{"a":1}'])
})

it('tail_start_at_end', () => {
  fs.writeFileSync(file, 'old\n')
  const t = new Tail(file, 'end')
  expect(t.read()).toEqual([])
  fs.appendFileSync(file, 'new\n')
  expect(t.read()).toEqual(['new'])
})

it('tail_missing_file_then_created', () => {
  const t = new Tail(file)
  expect(t.read()).toEqual([])
  fs.writeFileSync(file, 'x\n')
  expect(t.read()).toEqual(['x'])
})

it('tail_multibyte_split_across_reads', () => {
  const bytes = Buffer.from('é\n')
  fs.writeFileSync(file, bytes.subarray(0, 1))
  const t = new Tail(file)
  expect(t.read()).toEqual([])
  fs.appendFileSync(file, bytes.subarray(1))
  expect(t.read()).toEqual(['é'])
})
