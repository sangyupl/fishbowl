import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { loadConfig, watchRootDirs } from '../src/main/config'

let dir: string
let file: string
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cfg-'))
  file = path.join(dir, 'config.json')
})
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

describe('loadConfig', () => {
  it('missing file gives default', () => {
    expect(loadConfig(file)).toEqual({ freeCookProfiles: [] })
  })
  it('valid file gives values, dropping non-strings', () => {
    fs.writeFileSync(file, JSON.stringify({ freeCookProfiles: ['C:\\p\\free', 5, null] }))
    expect(loadConfig(file)).toEqual({ freeCookProfiles: ['C:\\p\\free'] })
  })
  it('invalid json gives default', () => {
    fs.writeFileSync(file, '{nope')
    expect(loadConfig(file)).toEqual({ freeCookProfiles: [] })
  })
  it('wrong shape gives default', () => {
    fs.writeFileSync(file, JSON.stringify({ freeCookProfiles: 'x' }))
    expect(loadConfig(file)).toEqual({ freeCookProfiles: [] })
  })
})

describe('watchRootDirs', () => {
  it('home projects plus each profile projects', () => {
    expect(watchRootDirs('C:\\Users\\example', { freeCookProfiles: ['C:\\p\\free'] })).toEqual([
      path.join('C:\\Users\\example', '.claude', 'projects'),
      path.join('C:\\p\\free', 'projects')
    ])
  })
})
