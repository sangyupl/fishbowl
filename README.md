# Fishbowl

A Windows desktop app that shows every Claude Code agent working, side by side. It opens a pane when an agent starts, lets you type into the agents it launched, shows Claude's plan and a to-do list of things Claude needs from you, and notifies you when an agent needs you.

**Status:** early; used daily by the author.

## Requirements

- Windows 11 (tested on 11 only)
- Node 20+
- Claude Code native install (`claude.exe` on PATH)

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

Notifications and typing work only for sessions Fishbowl launched; other sessions are watch-only.

## Owner to-dos

Ticking a to-do types `Owner finished: <text>.` into the waiting agent once it is idle, and never while it is working or at a permission prompt. Don't leave a half-typed message in that agent's prompt box when you tick: it would be sent along with it.

## Settings

Open Settings with the gear at the bottom left or `Ctrl+,`. Changes apply live; only extra config folders need a restart.

- Appearance: theme (black or dark grey), accent colour, interface font and size, pane font size, density.
- Agents: max live panes (past this, the oldest running agents become chips), extra config folders (`freeCookProfiles`).
- Notifications: needs-you notifications, taskbar flash, a notice when a background job fails, quiet hours.
- Hooks: detect-only status of whether global Fishbowl hooks are installed in your Claude settings.
- Data: shows the data folder.

## Configuration

`%APPDATA%\Fishbowl\config.json` is written by the app. Keys it does not know are kept. `freeCookProfiles` (editable in Settings > Agents) lists extra Claude Code config dirs, for example a `CLAUDE_CONFIG_DIR` used with another model provider; their sessions are watched and linked to the agent that launched them. Local folders only (no network paths).

```json
{ "freeCookProfiles": ["C:\\Users\\you\\.claude\\profiles\\other-provider"] }
```

## Layout

Drag the sidebar edge, the sidebar sections or the panes' dividers to resize. Arrow keys move a focused divider 16 px; double-click resets it. Saved in `%APPDATA%\Fishbowl\layout.json`.

## Data files

All in `%APPDATA%\Fishbowl\`: `config.json` (settings), `layout.json` (sizes), `owner-todos.jsonl` (your to-dos and delivery records).

## Behaviour

- Finished agents leave the grid and fold into the "N finished" row.
- A launched pane whose process exited stays until you press Close, open another agent, switch tab or start a new agent.
- The Background tab stays quiet unless a job fails.
- To start Fishbowl without a console window, run `bin/fishbowl-hidden.vbs`.

## Privacy

Everything stays on your machine. No telemetry. Fishbowl never edits your Claude settings. It reads `~/.claude/settings.json` only to show whether global hooks are installed.

## Third-party notices

Some icon paths are from Lucide (https://lucide.dev), ISC License, (c) Lucide Contributors; portions (c) Cole Bemis 2013-2022 as part of Feather (MIT).

Not affiliated with Anthropic.

## License

MIT
