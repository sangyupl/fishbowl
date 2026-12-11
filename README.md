# Agent Wall

A Windows desktop app that shows every Claude Code agent working, side by side. It opens a pane when an agent starts, lets you type into the agents it launched, shows Claude's plan and a to-do list of things Claude needs from you, and notifies you when an agent needs you.

**Status:** early development, not ready for daily use.

## Requirements

- Windows 10/11
- Node 20+
- Claude Code CLI

## Run from source

```bash
npm install
npm run dev
npm test
```

## How it works

- Reads Claude Code session files under `%USERPROFILE%\.claude\projects`.
- Sessions it launches get per-launch hooks via `claude --settings`.
- Hook events arrive on a localhost-only, token-guarded endpoint.
- Optional to-do helper: `node bin/todo.mjs "<text>"`.

## Configuration

Optional file `%APPDATA%\Agent Wall\config.json`:

```json
{ "freeCookProfiles": ["C:\\Users\\you\\.claude\\profiles\\other-provider"] }
```

`freeCookProfiles` lists extra Claude Code config dirs (for example a `CLAUDE_CONFIG_DIR` used with another model provider). Their sessions are watched and linked to the agent that launched them.

## Privacy

Everything stays on your machine. No telemetry. Agent Wall never edits your Claude settings.

Not affiliated with Anthropic.

## License

MIT
