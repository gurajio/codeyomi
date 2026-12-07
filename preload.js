// レンダラー（画面）に公開する API。Node.js の機能は直接渡さず、必要な操作だけを橋渡しする
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getSettings: () => ipcRenderer.invoke('settings:get'),
  getDefaults: () => ipcRenderer.invoke('settings:defaults'),
  saveSettings: (s) => ipcRenderer.invoke('settings:save', s),
  pickFolder: () => ipcRenderer.invoke('folder:pick'),
  openFolder: (p) => ipcRenderer.invoke('folder:open', p),
  readFile: (rel) => ipcRenderer.invoke('file:read', rel),
  runAI: (req) => ipcRenderer.invoke('ai:run', req),
  cancelAI: (id) => ipcRenderer.invoke('ai:cancel', id),
  onAIEvent: (cb) => ipcRenderer.on('ai:event', (_e, ev) => cb(ev)),
  onMenu: (cb) => ipcRenderer.on('menu', (_e, cmd) => cb(cmd)),
});
