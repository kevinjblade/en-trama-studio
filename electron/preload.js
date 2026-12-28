const { contextBridge, ipcRenderer, webFrame, webUtils } = require("electron");
const listen = (channel) => (run) => {
  const heard = () => run();
  ipcRenderer.on(channel, heard);
  return () => ipcRenderer.off(channel, heard);
};
contextBridge.exposeInMainWorld("entrama", {
  platform: process.platform,
  version: ipcRenderer.sendSync("version"),
  load: () => ipcRenderer.invoke("load"),
  save: (text) => ipcRenderer.invoke("save", text),
  backup: (reason) => ipcRenderer.invoke("backup", reason),
  openDataFolder: () => ipcRenderer.invoke("open-data-folder"),
  inbox: () => ipcRenderer.invoke("inbox"),
  inboxDone: (ids) => ipcRenderer.invoke("inbox-done", ids),
  onInbox: listen("inbox"),
  setTargets: (list) => ipcRenderer.invoke("targets", list),
  browser: () => ipcRenderer.invoke("browser"),
  onBrowser: listen("browser"),
  showExtension: () => ipcRenderer.invoke("extension"),
  addFile: async (file) => {
    const path = webUtils.getPathForFile(file);
    return path
      ? ipcRenderer.invoke("add-path", { path, name: file.name })
      : ipcRenderer.invoke("add-bytes", { bytes: new Uint8Array(await file.arrayBuffer()), name: file.name });
  },
  storage: (free) => ipcRenderer.invoke("storage", free === true),
  letGo: () => webFrame.clearCache(),
  thumbnail: (wanted) => ipcRenderer.invoke("thumbnail", wanted),
  about: (url) => ipcRenderer.invoke("about", url),
  openFile: (stored) => ipcRenderer.invoke("open-file", stored),
  saveBoard: (name, kind, bytes) => ipcRenderer.invoke("save-board", { name, kind, bytes }),
  saveDocument: (name, text) => ipcRenderer.invoke("save-document", { name, text }),
});
