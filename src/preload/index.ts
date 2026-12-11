import { contextBridge, ipcRenderer } from 'electron'
import { Channels, type WallApi } from '../shared/types'

const on =
  <A extends unknown[]>(ch: string) =>
  (cb: (...a: A) => void): (() => void) => {
    const h = (_e: unknown, ...a: unknown[]): void => cb(...(a as A))
    ipcRenderer.on(ch, h)
    return () => void ipcRenderer.removeListener(ch, h)
  }

const wall: WallApi = {
  onAgents: on(Channels.agents),
  onEvents: on(Channels.events),
  onPtyData: on(Channels.ptyData),
  onPtyExit: on(Channels.ptyExit),
  onTodos: on(Channels.todos),
  onPlan: on(Channels.plan),
  onFocusAgent: on(Channels.focusAgent),
  launch: (opts) => ipcRenderer.invoke(Channels.launch, opts),
  write: (id, data) => ipcRenderer.send(Channels.write, id, data),
  interrupt: (id) => ipcRenderer.send(Channels.interrupt, id),
  stop: (id) => ipcRenderer.send(Channels.stop, id),
  resize: (id, c, r) => ipcRenderer.send(Channels.resize, id, c, r),
  tick: (id, note) => ipcRenderer.send(Channels.tick, id, note),
  getSettings: () => ipcRenderer.invoke(Channels.settingsGet),
  setSettings: (patch) => ipcRenderer.invoke(Channels.settingsSet, patch),
  openDataDir: () => ipcRenderer.invoke(Channels.openDataDir),
  getLayout: () => ipcRenderer.invoke(Channels.layoutGet),
  setLayout: (patch) => ipcRenderer.invoke(Channels.layoutSet, patch)
}

contextBridge.exposeInMainWorld('wall', wall)
