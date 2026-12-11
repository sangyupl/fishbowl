import { app, shell, BrowserWindow, ipcMain } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import { randomBytes } from 'node:crypto'
import { startHookServer, writeEndpoint, removeEndpoint } from './hooks/server'
import { Launcher } from './pty/launcher'
import { Registry } from './agents/registry'
import { loadConfig, watchRootDirs } from './config'
import { watchRoots } from './watch/watcher'
import os from 'node:os'

function createWindow(): void {
  // Create the browser window.
  const mainWindow = new BrowserWindow({
    width: 900,
    height: 670,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow.show()
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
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
  electronApp.setAppUserModelId('dev.agentwall.app')

  // Default open or close DevTools by F12 in development
  // and ignore CommandOrControl + R in production.
  // see https://github.com/alex8088/electron-toolkit/tree/master/packages/utils
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  // IPC test
  ipcMain.on('ping', () => console.log('pong'))

  startBackend().catch((e) => console.error('[backend] failed to start', e))
  createWindow()

})

app.on('window-all-closed', () => app.quit())

// In this file you can include the rest of your app's specific main process
// code. You can also put them in separate files and require them here.

const dataDir = join(process.env.APPDATA ?? app.getPath('appData'), 'Agent Wall')

async function startBackend(): Promise<void> {
  const token = randomBytes(32).toString('hex')
  const hooks = await startHookServer(token)
  writeEndpoint(dataDir, hooks.port, token)
  app.on('will-quit', () => {
    removeEndpoint(dataDir)
    hooks.close()
  })
  hooks.on((h) => console.log('[hook]', JSON.stringify(h)))
  const config = loadConfig()
  const registry = new Registry({ freeCookProfiles: config.freeCookProfiles })
  const stopWatch = watchRoots(watchRootDirs(os.homedir(), config), (e) => console.log('[watch]', e.type, e.sessionId))
  app.on('will-quit', stopWatch)
  const relayPath = is.dev
    ? join(app.getAppPath(), 'resources', 'hook-relay.mjs')
    : join(process.resourcesPath, 'hook-relay.mjs')
  const launcher = new Launcher({ registry, port: hooks.port, token, relayPath })
  if (process.env.AGENT_WALL_DEV === '1' && process.env.AGENT_WALL_DEV_CWD) {
    // dev-only manual check: launch one session and type `hi`
    const { sessionId } = launcher.launch({ cwd: process.env.AGENT_WALL_DEV_CWD })
    launcher.on('data', (_id, d) => console.log('[pty]', JSON.stringify(d).slice(0, 200)))
    setTimeout(() => launcher.write(sessionId, 'hi\r'), 8000)
  }
}
