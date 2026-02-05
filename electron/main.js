const { app, BrowserWindow, ipcMain, dialog } = require("electron");
const fs = require("fs");
const path = require("path");
const { stat } = require("fs/promises");

// 解决路径中文/特殊字符问题
app.commandLine.appendSwitch("disable-web-security");
app.commandLine.appendSwitch("allow-file-access-from-files");

// 笔记存储目录（用户数据目录，无特殊字符）
const notesDir = path.join(app.getPath("userData"), "notes");
if (!fs.existsSync(notesDir)) {
  fs.mkdirSync(notesDir, { recursive: true });
}

let mainWindow = null;
const isDev = process.env.NODE_ENV === "development";

// 创建窗口
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1000,
    height: 700,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
      preload: path.join(__dirname, "preload.js"),
      webSecurity: true,
    },
  });

  // 加载页面（适配开发/生产环境）
  if (isDev) {
    mainWindow.loadURL("http://localhost:5173");
    mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadFile(path.join(__dirname, "../dist/index.html"));
  }

  // 窗口关闭时销毁
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

// ========== IPC 通信实现 ==========
// 1. 获取笔记列表
ipcMain.handle("get-notes-list", async () => {
  try {
    if (!fs.existsSync(notesDir)) {
      return { success: false, msg: "笔记目录不存在" };
    }
    const files = fs.readdirSync(notesDir).filter((file) => {
      return path.extname(file).toLowerCase() === ".txt";
    });
    const notesList = await Promise.all(
      files.map(async (file) => {
        const filePath = path.join(notesDir, file);
        const stats = await stat(filePath);
        return {
          name: path.basename(file, ".txt"),
          fullName: file,
          path: filePath,
          mtime: stats.mtime.toLocaleString(),
        };
      }),
    );

    notesList.sort((a, b) => new Date(b.mtime) - new Date(a.mtime));
    return { success: true, list: notesList };
  } catch (err) {
    return { success: false, msg: `获取列表失败：${err.message}` };
  }
});

// 2. 保存笔记
ipcMain.handle("save-note", async (_, content, noteName) => {
  try {
    let filePath = "";
    if (!noteName) {
      const { filePath: newPath, canceled } = await dialog.showSaveDialog({
        defaultPath: path.join(notesDir, "未命名笔记.txt"),
        filters: [{ name: "文本文件", extensions: ["txt"] }],
      });
      if (canceled || !newPath) {
        return { success: false, msg: "取消保存" };
      }
      filePath = newPath;
    } else {
      filePath = path.join(notesDir, `${noteName}.txt`);
    }
    fs.writeFileSync(filePath, content, "utf8");
    return { success: true, msg: `保存成功:${path.basename(filePath)}` };
  } catch (err) {
    return { success: false, msg: `保存失败:${err.message}` };
  }
});

// 3. 读取笔记
ipcMain.handle("read-note", async (_, notePath) => {
  try {
    let filePath = notePath;
    if (!filePath) {
      const { filePaths, canceled } = await dialog.showOpenDialog({
        defaultPath: notesDir,
        filters: [{ name: "文本文件", extensions: ["txt"] }],
      });
      if (canceled || filePaths.length === 0) {
        return { success: false, msg: "取消选择" };
      }
      filePath = filePaths[0];
    }
    if (!fs.existsSync(filePath)) {
      return { success: false, msg: "笔记文件不存在" };
    }
    const content = fs.readFileSync(filePath, "utf8");
    return { success: true, content, msg: "读取成功" };
  } catch (err) {
    return { success: false, msg: `读取失败：${err.message}` };
  }
});

// 4. 删除笔记
ipcMain.handle("delete-note", async (_, fullName) => {
  try {
    const filePath = path.join(notesDir, fullName);
    if (!fs.existsSync(filePath)) {
      return { success: false, msg: "笔记文件不存在" };
    }
    const { response } = await dialog.showMessageBox({
      type: "warning",
      title: "确认删除",
      message: `是否确定删除笔记「${path.basename(fullName, ".txt")}」？`,
      buttons: ["取消", "删除"],
      defaultId: 0,
      cancelId: 0,
    });
    if (response === 1) {
      fs.unlinkSync(filePath);
      return { success: true, msg: "删除成功" };
    } else {
      return { success: false, msg: "取消删除" };
    }
  } catch (err) {
    return { success: false, msg: `删除失败：${err.message}` };
  }
});

// ========== 应用生命周期 ==========
app.whenReady().then(createWindow);

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
