const {
  app,
  BrowserWindow,
  ipcMain,
  Menu,
  net,
  session,
  shell,
  Tray,
} = require("electron");
const path = require("node:path");

const { setupScreenShare } = require("./screen-share");

const PRODUCTION_URL = "https://discordia-g1.vercel.app";
const DEV_URL = "http://localhost:3000";

const APP_URL =
  process.env.DISCORDIA_URL || (app.isPackaged ? PRODUCTION_URL : DEV_URL);
const APP_ORIGIN = new URL(APP_URL).origin;

// El botón de Google abre su login en un popup que tiene que quedar dentro
// de la app para que la respuesta vuelva a la ventana principal.
const GOOGLE_ORIGIN = "https://accounts.google.com";

// Chromium lo dispara cuando una navegación pisa a otra, no por falta de red.
const ERR_ABORTED = -3;

const RETRY_MS = 5000;

const APP_ID = "com.discordia.desktop";
const ICON_PATH = path.join(__dirname, "icon.png");

// El micrófono (media) lo pide LiveKit al entrar a un canal de voz.
const ALLOWED_PERMISSIONS = new Set([
  "media",
  "display-capture",
  "notifications",
  "fullscreen",
  "clipboard-sanitized-write",
]);

function originOf(url) {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

function openInBrowser(url) {
  const { protocol } = new URL(url);
  if (protocol === "https:" || protocol === "http:") {
    shell.openExternal(url);
  }
}

function setupPermissions() {
  session.defaultSession.setPermissionRequestHandler(
    (_webContents, permission, callback, details) => {
      callback(
        originOf(details.requestingUrl) === APP_ORIGIN &&
          ALLOWED_PERMISSIONS.has(permission),
      );
    },
  );

  session.defaultSession.setPermissionCheckHandler(
    (_webContents, permission, requestingOrigin) =>
      originOf(requestingOrigin) === APP_ORIGIN &&
      ALLOWED_PERMISSIONS.has(permission),
  );
}

async function isAppReachable() {
  try {
    await net.fetch(APP_URL, { method: "HEAD", cache: "no-store" });
    return true;
  } catch {
    return false;
  }
}

function showOfflinePage(win) {
  win.loadFile(path.join(__dirname, "offline.html"));

  const retry = setInterval(async () => {
    if (win.isDestroyed()) {
      clearInterval(retry);
      return;
    }
    if (await isAppReachable()) {
      clearInterval(retry);
      win.loadURL(APP_URL);
    }
  }, RETRY_MS);
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 940,
    minHeight: 560,
    show: false,
    autoHideMenuBar: true,
    icon: ICON_PATH,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.once("ready-to-show", () => win.show());

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (originOf(url) === GOOGLE_ORIGIN) {
      return { action: "allow" };
    }
    openInBrowser(url);
    return { action: "deny" };
  });

  win.webContents.on(
    "did-fail-load",
    (_event, errorCode, _description, _url, isMainFrame) => {
      if (isMainFrame && errorCode !== ERR_ABORTED) {
        showOfflinePage(win);
      }
    },
  );

  win.on("close", (event) => {
    if (isQuitting) return;
    event.preventDefault();
    win.hide();
  });

  win.loadURL(APP_URL);
  return win;
}

function showWindow(win) {
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function createTray(win) {
  const tray = new Tray(ICON_PATH);
  tray.setToolTip("Discordia");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Abrir Discordia", click: () => showWindow(win) },
      { type: "separator" },
      { label: "Salir", click: () => app.quit() },
    ]),
  );
  tray.on("click", () => showWindow(win));
  return tray;
}

let isQuitting = false;

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  let mainWindow = null;
  let tray = null;

  app.setAppUserModelId(APP_ID);

  app.on("second-instance", () => {
    if (mainWindow) showWindow(mainWindow);
  });

  app.on("before-quit", () => {
    isQuitting = true;
  });

  ipcMain.on("window:show", (event) => {
    if (!mainWindow || event.sender !== mainWindow.webContents) return;
    if (originOf(event.senderFrame?.url) !== APP_ORIGIN) return;
    showWindow(mainWindow);
  });

  app.whenReady().then(() => {
    setupPermissions();
    setupScreenShare((origin) => originOf(origin) === APP_ORIGIN);
    mainWindow = createWindow();
    tray = createTray(mainWindow);

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        mainWindow = createWindow();
      }
    });
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
}
