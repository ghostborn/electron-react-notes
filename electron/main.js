process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
const { app, BrowserWindow, ipcMain, dialog, Tray, Menu } = require("electron");
const { autoUpdater } = require("electron-updater");
const fs = require("fs");
const path = require("path");
const { stat } = require("fs/promises");
const semver = require("semver"); // 关键：用内置semver做版本对比

// ✅ Windows系统专属：设置AppUserModelId（托盘气泡必加，否则气泡异常）
if (process.platform === 'win32') {
  // 格式随便写，保证唯一即可（建议用你的appId）
  app.setAppUserModelId('com.ghost.notes');
}

let tray;
const trayIcon = path.resolve(__dirname, "../src/assets/tray.ico");
app.commandLine.appendSwitch("disable-web-security");
app.commandLine.appendSwitch("allow-file-access-from-files");

// 笔记存储目录
const notesDir = path.join(app.getPath("userData"), "notes");
if (!fs.existsSync(notesDir)) {
  fs.mkdirSync(notesDir, { recursive: true });
}

let mainWindow = null;
app.isQuiting = false; // 全局退出标记，用于区分正常关闭和更新重启
const isDev = process.env.NODE_ENV === "development";
let checkUpdateInProgress = false; // 新增：标记检测是否进行中，避免重复检测
let downloadNotice = null; // 全局：下载弹窗实例，方便跨事件关闭

// 官方默认缓存目录：%AppData%/../{appName}-updater/（固定路径，无版本差异）
function clearUpdaterCache() {
  try {
    const appUpdaterDir = path.join(
      app.getPath("userData"),
      "..",
      `${app.getName()}-updater`,
    );
    if (fs.existsSync(appUpdaterDir)) {
      fs.rmSync(appUpdaterDir, { recursive: true, force: true }); // 强制递归删除
      console.log(`成功清理更新缓存：${appUpdaterDir}`);
    }
  } catch (err) {
    console.warn("清理更新缓存（无缓存/目录不存在）：", err.message);
  }
}

// ====================== 核心：初始化更新事件（官方事件，兜底触发下载/安装） ======================
function initUpdaterEvents() {
  // 事件1：检测到新版本（核心！触发下载的关键）
  autoUpdater.on("update-available", (info) => {
    console.log(`检测到新版本：${info.version}，开始强制触发下载`);
    // 显示下载弹窗（无按钮，禁用ESC）
    downloadNotice = dialog.showMessageBox({
      type: "info",
      title: "应用更新中",
      message: `发现新版本 ${info.version}`,
      detail: "正在后台下载，完成后将自动安装重启，请勿关闭应用",
      buttons: [],
      cancelId: -1,
      noLink: true,
    });
    // 手动调用下载（兜底autoDownload: true，确保100%触发）
    autoUpdater.downloadUpdate().catch((err) => {
      console.error("主动触发下载失败：", err);
      if (downloadNotice && typeof downloadNotice.close === "function")
        downloadNotice.close();
      dialog.showMessageBox({
        type: "error",
        title: "下载触发失败",
        message: "新版本检测到，但下载启动失败",
        detail: err.message || "请手动重启应用后再次尝试",
      });
    });
  });

  // 事件2：下载进度（可选发送到前端）
  autoUpdater.on("download-progress", (p) => {
    const progress = Math.round(p.percent);
    console.log(
      `下载进度：${progress}% | 已下载：${(p.transferred / 1024 / 1024).toFixed(2)}MB`,
    );
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("update-progress", progress);
    }
  });

  // 事件3：下载完成（自动关弹窗+清资源+安装重启）
  autoUpdater.on("update-downloaded", () => {
    console.log("更新包下载完成，开始自动安装重启");
    // 关闭下载弹窗
    if (downloadNotice && typeof downloadNotice.close === "function")
      downloadNotice.close();
    // 标记主动退出，阻断托盘隐藏逻辑
    app.isQuiting = true;
    // 清理所有资源
    if (tray && !tray.isDestroyed()) tray.destroy();
    BrowserWindow.getAllWindows().forEach(
      (win) => !win.isDestroyed() && win.destroy(),
    );
    // 强制安装+自动重启（双true核心）
    autoUpdater.quitAndInstall(true, true);
    app.quit(); // 兜底
  });

  // 事件4：无新版本（仅日志，不弹窗）
  autoUpdater.on("update-not-available", () => {
    console.log("当前已是最新版本，无需更新");
    checkUpdateInProgress = false; // 重置检测标记
  });

  // 事件5：更新相关错误（统一捕获）
  autoUpdater.on("error", (err) => {
    console.error("更新流程错误：", err);
    checkUpdateInProgress = false; // 重置检测标记
    if (downloadNotice && typeof downloadNotice.close === "function")
      downloadNotice.close();
    // 仅在下载/检测失败时弹窗，避免干扰
    if (err.message.includes("download") || err.message.includes("check")) {
      dialog.showMessageBox({
        type: "error",
        title: "更新错误",
        message: err.message.includes("download") ? "下载失败" : "检测失败",
        detail: err.message || "网络异常或安装包损坏，请稍后尝试",
      });
    }
  });
}

// ====================== 更新配置 ======================
if (!isDev) {
  autoUpdater.logger = require("electron-log");
  autoUpdater.logger.transports.file.level = "info";
  autoUpdater.autoDownload = false; // 手动触发下载
  autoUpdater.useDifferentialDownload = false; // 禁用差分更新，避免校验失败
  autoUpdater.allowDowngrade = false; // 不允许降级
  autoUpdater.autoInstallOnAppQuit = true; // 退出时自动安装（核心）

  clearUpdaterCache();
  initUpdaterEvents(); // 初始化所有更新事件（核心）
}

// 创建主窗口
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

  // 加载页面
  if (isDev) {
    mainWindow.loadURL("http://localhost:5173");
    mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadFile(path.join(__dirname, "../dist/index.html"));
  }

  // 窗口关闭事件：区分更新重启和正常隐藏
  mainWindow.on("close", (e) => {
    if (!app.isQuiting) {
      // 非主动退出（更新/托盘退出），隐藏窗口而非关闭
      e.preventDefault();
      mainWindow.hide();
      if (tray && !tray.isDestroyed()) {
        tray.displayBalloon({
          title: "笔记应用",
          content: "应用已最小化到系统托盘",
        });
      }
    } else {
      // 主动退出，销毁窗口
      mainWindow.destroy();
      mainWindow = null;
    }
  });
}

async function checkForUpdates() {
  if (isDev || checkUpdateInProgress) {
    console.log("开发环境跳过更新检测");
    return;
  }

  try {
    // 每次检测前先清除缓存（彻底解决版本误报问题）
    // await autoUpdater.clearCache();
    // await autoUpdater.removeCache();
    checkUpdateInProgress = true; // 标记检测开始
    clearUpdaterCache();
    await autoUpdater.checkForUpdates(); // 单次检测，无重复 检测更新（实时请求GitHub，不读本地缓存）
  } catch (err) {
    console.error("更新检测失败：", err);
    checkUpdateInProgress = false; // 异常时重置标记
    // 仅日志，不弹错（避免干扰用户）
  }
}

// ====================== IPC 通信（保留原有逻辑+新增更新触发） ======================
// 原有笔记相关IPC
ipcMain.handle("get-notes-list", async () => {
  try {
    if (!fs.existsSync(notesDir))
      return { success: false, msg: "笔记目录不存在" };
    const files = fs
      .readdirSync(notesDir)
      .filter((file) => path.extname(file).toLowerCase() === ".txt");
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

ipcMain.handle("save-note", async (_, content, noteName) => {
  try {
    let filePath = "";
    if (!noteName) {
      const { filePath: newPath, canceled } = await dialog.showSaveDialog({
        defaultPath: path.join(notesDir, "未命名笔记.txt"),
        filters: [{ name: "文本文件", extensions: ["txt"] }],
      });
      if (canceled || !newPath) return { success: false, msg: "取消保存" };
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

ipcMain.handle("read-note", async (_, notePath) => {
  try {
    let filePath = notePath;
    if (!filePath) {
      const { filePaths, canceled } = await dialog.showOpenDialog({
        defaultPath: notesDir,
        filters: [{ name: "文本文件", extensions: ["txt"] }],
      });
      if (canceled || filePaths.length === 0)
        return { success: false, msg: "取消选择" };
      filePath = filePaths[0];
    }
    if (!fs.existsSync(filePath))
      return { success: false, msg: "笔记文件不存在" };
    const content = fs.readFileSync(filePath, "utf8");
    return { success: true, content, msg: "读取成功" };
  } catch (err) {
    return { success: false, msg: `读取失败：${err.message}` };
  }
});

ipcMain.handle("delete-note", async (_, fullName) => {
  try {
    const filePath = path.join(notesDir, fullName);
    if (!fs.existsSync(filePath))
      return { success: false, msg: "笔记文件不存在" };
    const { response } = await dialog.showMessageBox({
      type: "warning",
      title: "确认删除",
      message: `是否确定删除笔记「${path.basename(fullName, ".txt")}」？`,
      buttons: ["取消", "删除"],
      defaultId: 0,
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

// 前端手动触发更新检测
ipcMain.handle("check-update-manually", async () => {
  try {
    // 强制清理缓存（避免生产环境本地缓存干扰，必加）
    clearUpdaterCache();
    // 生产环境真实请求GitHub检测更新
    const updateInfo = await autoUpdater.checkForUpdates();
    // 1. 兜底判断：无有效更新信息（极端情况，如网络错误）
    if (
      !updateInfo ||
      !updateInfo.updateInfo ||
      !updateInfo.updateInfo.version
    ) {
      console.log("当前已是最新版本，无需更新");
      return { success: true, msg: "当前已是最新版本，无需更新" };
    }
    // 2. 核心判断：对比检测到的版本 和 应用当前版本（生产环境关键）
    const remoteVersion = updateInfo.updateInfo.version; // GitHub上的版本
    const localVersion = app.getVersion(); // 本地应用版本（package.json的version）

    // semver.gt(a, b) → 判断a是否大于b，返回布尔值
    if (semver.gt(remoteVersion, localVersion)) {
      // 远程版本 > 本地版本 → 检测到新版本
      console.log(`检测到新版本v${remoteVersion}，开始触发下载`);
      // 自动触发下载（和应用启动的自动更新逻辑一致）
      // autoUpdater.downloadUpdate().catch((err) => {
      //   console.error("手动触发下载失败：", err);
      // });
      return {
        success: true,
        msg: `检测到新版本v${remoteVersion}，正在后台自动下载...`,
      };
    } else {
      // 远程版本 ≤ 本地版本 → 无新版本（同版本/降级）
      return { success: true, msg: `当前已是最新版本（v${localVersion}）` };
    }
    // 若需要触发自动下载，直接加这行：autoUpdater.downloadUpdate();
  } catch (err) {
    console.error("手动检查更新失败：", err);
    return { success: false, msg: `检查更新失败：${err.message}` };
  }
});

// ====================== 应用生命周期 ======================
app.whenReady().then(() => {
  createWindow();
  // 启动后延迟检测更新（避免启动卡顿）
  setTimeout(checkForUpdates, 2000);

  // 创建托盘
  tray = new Tray(trayIcon);
  const contextMenu = Menu.buildFromTemplate([
    {
      label: "退出",
      click: () => {
        app.isQuiting = true;
        if (tray) tray.destroy();
        app.quit();
      },
    },
  ]);
  tray.setToolTip("React笔记应用");
  tray.setContextMenu(contextMenu);
  tray.on("click", () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.isVisible() ? mainWindow.hide() : mainWindow.show();
      mainWindow.focus();
    }
  });
});

// 所有窗口关闭时退出（macOS除外）
app.on("window-all-closed", () => {
  app.isQuiting = true;
  if (process.platform !== "darwin") app.quit();
});

// macOS 激活应用时重建窗口
app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

// 退出前标记
app.on("before-quit", () => {
  app.isQuiting = true;
});
