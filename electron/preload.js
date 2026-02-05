const { contextBridge, ipcRenderer } = require("electron");

// 向 React 渲染进程暴露安全的 IPC API
contextBridge.exposeInMainWorld("electronAPI", {
  getNotesList: () => ipcRenderer.invoke("get-notes-list"),
  saveNote: (content, name) => ipcRenderer.invoke("save-note", content, name),
  readNote: (path) => ipcRenderer.invoke("read-note", path),
  deleteNote: (fullName) => ipcRenderer.invoke("delete-note", fullName),

  // 新增更新API
  // checkUpdate: () => ipcRenderer.invoke("check-update-manually"), // 手动检查更新
  // onUpdateProgress: (callback) =>
  //   ipcRenderer.on("update-progress", (_, progress) => callback(progress)), // 监听下载进度
  // removeUpdateProgressListener: () =>
  //   ipcRenderer.removeAllListeners("update-progress"),
});
