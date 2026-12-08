const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('api', {
  info: () => ipcRenderer.invoke('info'),
  getConfig: () => ipcRenderer.invoke('cfg:get'),
  saveConfig: c => ipcRenderer.invoke('cfg:save', c),
  importMedia: kind => ipcRenderer.invoke('media:import', kind),
  fetchText: url => ipcRenderer.invoke('fetch:text', url),
  win: action => ipcRenderer.invoke('win', action),
  onConfig: fn => ipcRenderer.on('cfg', (e, c) => fn(c)),
  onFullscreen: fn => ipcRenderer.on('fs', (e, v) => fn(v)),
  onUpdating: fn => ipcRenderer.on('updating', (e, v) => fn(v)),
  onUpd: fn => ipcRenderer.on('upd', (e, v) => fn(v)),
  updGet: () => ipcRenderer.invoke('upd:get'),
  updCheck: () => ipcRenderer.invoke('upd:check'),
  updInstall: () => ipcRenderer.invoke('upd:install'),
})
