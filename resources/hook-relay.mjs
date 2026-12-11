// Forwards a Claude Code hook's stdin JSON to Agent Wall. Never blocks, never prints.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

try {
  let port = process.env.AGENT_WALL_PORT
  let token = process.env.AGENT_WALL_TOKEN
  if (!port || !token) {
    const appData = process.env.AGENT_WALL_DIR || join(process.env.APPDATA || '', 'Agent Wall')
    ;({ port, token } = JSON.parse(readFileSync(join(appData, 'endpoint.json'), 'utf8')))
  }
  const chunks = []
  for await (const c of process.stdin) chunks.push(c)
  await fetch(`http://127.0.0.1:${port}/hook`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-agent-wall-token': String(token) },
    body: Buffer.concat(chunks),
    signal: AbortSignal.timeout(2000)
  })
} catch {
  // a hook must never fail Claude
}
process.exit(0)
