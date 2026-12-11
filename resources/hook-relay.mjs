// Forwards a Claude Code hook's stdin JSON to Fishbowl. Never blocks, never prints.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

try {
  let port = process.env.FISHBOWL_PORT
  let token = process.env.FISHBOWL_TOKEN
  if (!port || !token) {
    const appData = process.env.FISHBOWL_DIR || join(process.env.APPDATA || '', 'Fishbowl')
    ;({ port, token } = JSON.parse(readFileSync(join(appData, 'endpoint.json'), 'utf8')))
  }
  const chunks = []
  for await (const c of process.stdin) chunks.push(c)
  await fetch(`http://127.0.0.1:${port}/hook`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-fishbowl-token': String(token), 'x-fishbowl-launch': process.env.FISHBOWL_SESSION || '' },
    body: Buffer.concat(chunks),
    signal: AbortSignal.timeout(2000)
  })
} catch {
  // a hook must never fail Claude
}
process.exit(0)
