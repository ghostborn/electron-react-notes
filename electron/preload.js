const { contextBridge, ipcRenderer } = require("electron");

// 向 React 渲染进程暴露安全的 IPC API
contextBridge.exposeInMainWorld("electronAPI", {
  getNotesList: () => ipcRenderer.invoke("get-notes-list"),
  saveNote: (content, name) => ipcRenderer.invoke("save-note", content, name),
  readNote: (path) => ipcRenderer.invoke("read-note", path),
  deleteNote: (fullName) => ipcRenderer.invoke("delete-note", fullName),
});
