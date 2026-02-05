process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
const { app, BrowserWindow, ipcMain, dialog, Tray, Menu } = require("electron");
const { autoUpdater } = require("electron-updater"); // 新增：更新器

const fs = require("fs");
const path = require("path");
const { stat } = require("fs/promises");

// 为 Tray 对象保存一个全局引用以避免被垃圾回收
let tray;
const trayIcon = path.resolve(__dirname, "../src/assets/tray.ico");

// 解决路径中文/特殊字符问题
app.commandLine.appendSwitch("disable-web-security");
app.commandLine.appendSwitch("allow-file-access-from-files");

// 笔记存储目录（用户数据目录，无特殊字符）
const notesDir = path.join(app.getPath("userData"), "notes");
if (!fs.existsSync(notesDir)) {
  fs.mkdirSync(notesDir, { recursive: true });
}

let mainWindow = null;
app.isQuiting = false; // 新增：全局退出标记，默认false
const isDev = process.env.NODE_ENV === "development";

// ========== 新增：更新配置（核心） ==========
if (!isDev) {
  // 开启更新日志（调试用，生产可注释）
  autoUpdater.logger = require("electron-log");
  autoUpdater.logger.transports.file.level = "info";
  autoUpdater.autoDownload = false; // 禁用自动下载，手动控制
  autoUpdater.releaseType = "release"; // 仅检测正式Release
}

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
  mainWindow.on("close", (e) => {
    // mainWindow = null;
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (!app.isQuiting) {
      e.preventDefault();
      mainWindow.hide(); // 隐藏窗口
      // 可选：提示用户已最小化到托盘(不管用有可能是Windows 系统禁用了托盘气泡通知)
      // 打开 Windows 设置 → 系统 → 通知和操作；
      // 确保「显示通知横幅」「允许应用显示通知」开启；

      if (tray && !tray.isDestroyed()) {
        tray.displayBalloon({
          title: "笔记应用",
          content: "应用已最小化到系统托盘",
        });
      }
    } else {
      mainWindow = null;
    }
  });
}

// ========== 新增：更新检测核心函数 ==========
async function checkForUpdates() {
  if (isDev) {
    console.log("开发环境，跳过更新检测");
    return;
  }

  try {
    // 1. 检查GitHub Releases更新
    const updateInfo = await autoUpdater.checkForUpdates();
    if (!updateInfo || !updateInfo.updateInfo.version) {
      dialog.showMessageBox({
        type: "info",
        title: "更新检测",
        message: "当前已是最新版本",
      });
      return;
    }

    // 2. 发现新版本，弹窗通知
    const { response } = await dialog.showMessageBox({
      type: "info",
      title: "发现新版本",
      message: `检测到新版本 ${updateInfo.updateInfo.version}，是否立即更新？`,
      detail: updateInfo.updateInfo.releaseNotes || "优化体验，修复已知问题",
      buttons: ["稍后更新", "立即更新"],
      defaultId: 1,
    });

    if (response === 1) {
      // 3. 显示下载弹窗（无按钮，防止关闭）
      const downloadDialog = dialog.showMessageBox({
        type: "info",
        title: "更新中",
        message: "正在下载新版本，请稍候...",
        buttons: [],
      });

      // 4. 监听下载进度（可选：可传给前端显示）
      autoUpdater.on("download-progress", (progressObj) => {
        const progress = Math.round(progressObj.percent);
        console.log(`下载进度：${progress}%`);
        if (mainWindow) {
          mainWindow.webContents.send("update-progress", progress);
        }
      });

      // 5. 下载完成提示重启
      autoUpdater.once("update-downloaded", async () => {
        downloadDialog.close();
        const { response } = await dialog.showMessageBox({
          type: "info",
          title: "更新完成",
          message: "新版本已下载完成，是否立即重启应用？",
          buttons: ["稍后重启", "立即重启"],
          defaultId: 1,
        });

        if (response === 1) {
          autoUpdater.quitAndInstall(false, true); // 重启并安装
        }
      });

      // 开始下载更新包
      autoUpdater.downloadUpdate();
    }
  } catch (err) {
    dialog.showMessageBox({
      type: "error",
      title: "更新失败",
      message: `检测更新失败：${err.message}`,
    });
    console.error("更新错误：", err);
  }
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

// ========== 新增：手动触发更新检测（供前端调用） ==========
// ipcMain.handle("check-update-manually", () => {
//   checkForUpdates();
// });

// ========== 应用生命周期 ==========
app.whenReady().then(() => {
  createWindow();
  // 窗口创建后延迟2秒检测更新（避免阻塞启动）
  setTimeout(checkForUpdates, 2000);

  tray = new Tray(trayIcon);
  const contextMenu = Menu.buildFromTemplate([
    {
      label: "退出", // 替换原生role: "quit"，自定义点击逻辑
      click: () => {
        app.isQuiting = true; // 标记为主动退出，阻断close事件的隐藏逻辑
        // 可选：先销毁托盘，避免残留
        if (tray) tray.destroy();
        app.quit(); // 真正退出应用
      },
    },
  ]);

  // const contextMenu = Menu.buildFromTemplate([{ role: "quit" }]);
  tray.setToolTip("Electron 笔记应用");
  tray.setContextMenu(contextMenu);
  tray.on("click", () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.isVisible() ? mainWindow.hide() : mainWindow.show();
      mainWindow.focus();
    }
  });
});

app.on("window-all-closed", () => {
  app.isQuiting = true;
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
