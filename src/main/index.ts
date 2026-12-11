import { app, shell, BrowserWindow, ipcMain } from 'electron'
import { join, dirname } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import { randomBytes } from 'node:crypto'
import { startHookServer, writeEndpoint, removeEndpoint } from './hooks/server'
import { Launcher } from './pty/launcher'
import { Registry, STALE_MS } from './agents/registry'
import { loadLayout, saveLayout } from './layout'
import { loadConfig, saveConfig, globalHooksInstalled, watchRootDirs } from './config'
import { watchRoots } from './watch/watcher'
import os from 'node:os'
import fs from 'node:fs'
import { Tail } from './transcript/tail'
import { parseLine } from './transcript/parse'
import { statusFromHook, EarlyStatus } from './hooks/status'
import { Channels, type Agent, type AgentEvent, type LaunchOpts, type PlanUpdate, type AgentStatus } from '../shared/types'
import { routeHook } from './hooks/route'
import { slimEvent } from '../shared/slim'
import { extractPlan } from './plan/extract'
import { shouldNotify, notifyNeedsYou, exitStatus, inQuietHours } from './notify'
import { Delivery } from './todos/delivery'
import { TODO_FILE, appendRecord, loadTodos } from './todos/store'
import { classify as classifyPath, type WatchEvent } from './watch/watcher'

let win: BrowserWindow | null = null

function createWindow(): void {
  const mainWindow = win = new BrowserWindow({
    width: 1400,
    height: 850,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow.show()
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    if (/^https?:\/\//i.test(details.url)) void shell.openExternal(details.url)
    return { action: 'deny' }
  })
  mainWindow.webContents.on('will-navigate', (e, url) => {
    if (url !== mainWindow.webContents.getURL()) e.preventDefault()
  })

  // HMR for renderer base on electron-vite cli.
  // Load the remote URL for development or the local html file for production.
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.whenReady().then(() => {
  // Set app user model id for windows
  electronApp.setAppUserModelId('dev.fishbowl.app')

  // Default open or close DevTools by F12 in development
  // and ignore CommandOrControl + R in production.
  // see https://github.com/alex8088/electron-toolkit/tree/master/packages/utils
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  startBackend().catch((e) => console.error('[backend] failed to start', e))
  createWindow()

})

app.on('window-all-closed', () => app.quit())

// In this file you can include the rest of your app's specific main process
// code. You can also put them in separate files and require them here.

const dataDir = join(process.env.APPDATA ?? app.getPath('appData'), 'Fishbowl')

const send = (ch: string, ...a: unknown[]): void => {
  if (win && !win.isDestroyed()) win.webContents.send(ch, ...a)
}

async function startBackend(): Promise<void> {
  const token = randomBytes(32).toString('hex')
  const hooks = await startHookServer(token)
  writeEndpoint(dataDir, hooks.port, token)
  let config = loadConfig() // watch roots + free-cook profiles are read once (restart to apply); the rest is live
  const registry = new Registry({ freeCookProfiles: config.freeCookProfiles })
  const roots = watchRootDirs(os.homedir(), config)
  const relayPath = is.dev
    ? join(app.getAppPath(), 'resources', 'hook-relay.mjs')
    : join(process.resourcesPath, 'hook-relay.mjs')
  const launcher = new Launcher({ registry, port: hooks.port, token, relayPath })

  // renderer pushes are batched so a busy transcript cannot flood IPC
  const pendingAgents = new Map<string, Agent>()
  const pendingEvents = new Map<string, AgentEvent[]>()
  const history = new Map<string, AgentEvent[]>() // replayed when the window (re)loads
  const tabCwd = new Map<string, string>()
  const early = new EarlyStatus()
  // plan tool calls only, kept apart from `history` so the 300-event cap cannot drop the latest plan write
  const planEvents = new Map<string, AgentEvent[]>()
  const lastPlan = new Map<string, string>() // tab -> JSON last sent
  let planDirty = true
  const prevStatus = new Map<string, AgentStatus>()
  const checkNotify = (a: Agent): void => {
    const prev = prevStatus.get(a.id)
    prevStatus.set(a.id, a.status)
    if (win && shouldNotify(prev, a.status, a, config) && !inQuietHours(config, new Date())) {
      notifyNeedsYou(a, win, a.status === 'needs-you' ? hookMsg.get(a.id) : undefined, config.flashTaskbar)
      hookMsg.delete(a.id)
    }
  }
  const hookMsg = new Map<string, string>()
  const stopped = new Set<string>() // sessions the user stopped; their exit is not a failure
  const queueAgent = (a: Agent): void => {
    pendingAgents.set(a.id, { ...a })
    planDirty = true
  }
  registry.on('agent-added', (a: Agent) => {
    const s = early.take(a.id)
    if (s) registry.setStatus(a.id, s) // emits agent-updated; queued below
    queueAgent(a)
    checkNotify(a)
  })
  registry.on('agent-updated', (a: Agent) => {
    queueAgent(a)
    checkNotify(a)
  })
  registry.on('events', (id: string, evs: AgentEvent[]) => {
    const slim = evs.map(slimEvent)
    pendingEvents.set(id, [...(pendingEvents.get(id) ?? []), ...slim].slice(-300))
    history.set(id, [...(history.get(id) ?? []), ...slim].slice(-300))
    const pe = evs.filter((e) => e.kind === 'tool_use' && (e.name === 'TodoWrite' || e.name.endsWith('work_state_write')))
    if (pe.length) (planEvents.set(id, [...(planEvents.get(id) ?? []), ...pe].slice(-1000)), (planDirty = true))
    const tab = registry.get(id)?.tab
    for (const e of evs) if (e.kind === 'meta' && e.cwd && tab && !tabCwd.has(tab)) tabCwd.set(tab, e.cwd)
  })
  const planUpdates = (all: boolean): PlanUpdate[] => {
    if (all) lastPlan.clear()
    const out: PlanUpdate[] = []
    for (const tab of new Set(registry.all().map((a) => a.tab))) {
      const lead = registry.leadOf(tab)
      const plan = lead ? extractPlan(planEvents.get(lead.id) ?? []) : null
      const key = JSON.stringify(plan)
      if (lastPlan.get(tab) === key) continue
      lastPlan.set(tab, key)
      out.push({ tab, plan })
    }
    return out
  }
  const flush = setInterval(() => {
    if (planDirty) {
      planDirty = false
      const u = planUpdates(false)
      if (u.length) send(Channels.plan, u)
    }
    if (pendingAgents.size) send(Channels.agents, [...pendingAgents.values()])
    if (pendingEvents.size) send(Channels.events, [...pendingEvents].map(([id, events]) => ({ id, events })))
    pendingAgents.clear()
    pendingEvents.clear()
  }, 100)
  // owner to-dos: tail the shared file (Claude sessions append via bin/todo.mjs), fold, push on change
  fs.mkdirSync(dirname(TODO_FILE), { recursive: true })
  const todoLines: string[] = []
  const todoTail = new Tail(TODO_FILE, 'start')
  let lastTodos = ''
  let lastSize = 0
  const pushTodos = (force = false): void => {
    const list = delivery.todos()
    const key = JSON.stringify(list)
    if (!force && key === lastTodos) return
    lastTodos = key
    send(Channels.todos, list)
  }
  const pollTodos = (): void => {
    try {
      const size = fs.statSync(TODO_FILE).size
      if (size < lastSize) todoLines.length = 0 // file truncated: Tail restarts from 0
      lastSize = size
    } catch {
      /* no file yet */
    }
    const fresh = todoTail.read()
    if (fresh.length) todoLines.push(...fresh)
  }
  const delivery = new Delivery({
    registry,
    write: (id, t) => launcher.write(id, t),
    owns: (id) => launcher.owns(id),
    leadOf: (tab) => registry.leadOf(tab),
    append: (r) => (appendRecord(r), pollTodos()),
    load: () => loadTodos(todoLines),
    onChange: () => pushTodos()
  })
  const todoTimer = setInterval(() => (pollTodos(), pushTodos()), 500)
  pollTodos()
  const snapshot = (): void => {
    pushTodos(true)
    send(Channels.agents, registry.all())
    send(Channels.events, [...history].map(([id, events]) => ({ id, events })))
    const u = planUpdates(true)
    if (u.length) send(Channels.plan, u)
  }
  win?.webContents.on('did-finish-load', snapshot)
  if (win && !win.webContents.isLoading()) snapshot()

  // watcher -> tails -> parse -> registry
  const tails = new Map<string, Tail>()
  const handle = (e: WatchEvent): void => {
    try {
      handleOne(e)
    } catch (err) {
      console.error('[watch] failed on', e.path, err)
    }
  }
  const handleOne = (e: WatchEvent): void => {
    const jsonl = e.type === 'subagent-meta' ? e.path.replace(/\.meta\.json$/, '.jsonl') : e.path
    let meta: object | undefined
    if (e.type === 'subagent-meta') {
      try {
        meta = JSON.parse(fs.readFileSync(e.path, 'utf8'))
      } catch {
        return // half-written; the next change event retries
      }
    }
    if (!fs.existsSync(jsonl) && !meta) return
    let tail = tails.get(jsonl)
    if (!tail) tails.set(jsonl, (tail = new Tail(jsonl, 'start')))
    const events = tail.read().flatMap(parseLine)
    registry.upsertFromWatch(e, events, meta)
  }
  const stopWatch = watchRoots(roots, handle)
  // pick up sessions already running before the app started (async so ready is not blocked)
  void (async () => {
    for (const root of roots) {
      try {
        for (const rel of (await fs.promises.readdir(root, { recursive: true })) as string[]) {
          const e = classifyPath(root, rel)
          if (!e) continue
          try {
            if (Date.now() - (await fs.promises.stat(e.path)).mtimeMs < STALE_MS) handle(e)
          } catch {
            /* vanished */
          }
        }
      } catch {
        /* missing root */
      }
    }
  })()

  hooks.on((raw) => {
    const h = routeHook(raw, (id) => launcher.owns(id))
    const s = statusFromHook(h)
    if (!s) return
    if (!launcher.owns(h.sessionId)) return delivery.onHook(h) // watched agent: permission to-dos only; delivery only targets launched
    if (s === 'needs-you' && typeof h.message === 'string') hookMsg.set(h.sessionId, h.message)
    else hookMsg.delete(h.sessionId)
    if (registry.get(h.sessionId)) registry.setStatus(h.sessionId, s)
    else early.record(h.sessionId, s)
    delivery.onHook(h)
  })
  launcher.on('data', (id: string, d: string) => send(Channels.ptyData, id, d))
  launcher.on('exit', (id: string, code: number) => {
    registry.setStatus(id, exitStatus(code, stopped.delete(id)))
    send(Channels.ptyExit, id, code)
    delivery.resolve()
  })

  ipcMain.handle(Channels.launch, (_e, o: LaunchOpts) => {
    const cwd = o.cwd ?? (o.tab ? tabCwd.get(o.tab) : undefined) ?? os.homedir()
    return launcher.launch({ cwd, tab: o.tab, name: o.name }).sessionId
  })
  ipcMain.on(Channels.write, (_e, id: string, d: string) => launcher.write(id, d))
  ipcMain.on(Channels.interrupt, (_e, id: string) => launcher.interrupt(id))
  ipcMain.on(Channels.stop, (_e, id: string) => (stopped.add(id), launcher.stop(id)))
  ipcMain.on(Channels.resize, (_e, id: string, c: number, r: number) => launcher.resize(id, c, r))
  ipcMain.on(Channels.tick, (_e, id: string, note?: string) => {
    if (typeof id === 'string') delivery.tick(id, typeof note === 'string' ? note : undefined)
  })

  ipcMain.handle(Channels.settingsGet, () => ({
    config,
    info: {
      version: app.getVersion(),
      dataDir,
      globalHooks: globalHooksInstalled(join(os.homedir(), '.claude', 'settings.json'))
    }
  }))
  ipcMain.handle(Channels.settingsSet, (_e, patch: unknown) => (config = saveConfig(patch)))
  ipcMain.handle(Channels.layoutGet, () => loadLayout())
  ipcMain.handle(Channels.layoutSet, (_e, patch: unknown) => saveLayout(patch))
  ipcMain.handle(Channels.openDataDir, async () => {
    await shell.openPath(dataDir)
  })

  app.on('will-quit', () => {
    clearInterval(flush)
    clearInterval(todoTimer)
    delivery.shutdown()
    stopWatch()
    launcher.removeAllListeners('exit') // app is quitting: no exit toasts
    launcher.stopAll()
    removeEndpoint(dataDir)
    hooks.close()
  })

  if (process.env.FISHBOWL_DEV === '1' && process.env.FISHBOWL_DEV_CWD) {
    // dev-only manual check: launch one session in a chosen folder
    launcher.launch({ cwd: process.env.FISHBOWL_DEV_CWD })
  }
}
