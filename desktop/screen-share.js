const {
  BrowserWindow,
  desktopCapturer,
  ipcMain,
  session,
} = require("electron");
const path = require("node:path");

const SOURCES_CHANNEL = "screen-picker:sources";
const CHOOSE_CHANNEL = "screen-picker:choose";
const THUMBNAIL_SIZE = { width: 320, height: 180 };

function pickSource(parent, sources) {
  return new Promise((resolve) => {
    const picker = new BrowserWindow({
      parent: parent ?? undefined,
      modal: Boolean(parent),
      width: 760,
      height: 600,
      show: false,
      resizable: false,
      autoHideMenuBar: true,
      title: "Compartir pantalla",
      webPreferences: {
        preload: path.join(__dirname, "screen-picker-preload.js"),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    const fromPicker = (event) => event.sender === picker.webContents;
    const options = sources.map((source) => ({
      id: source.id,
      name: source.name,
      isScreen: source.id.startsWith("screen:"),
      thumbnail: source.thumbnail.toDataURL(),
    }));

    let isDone = false;
    function finish(source) {
      if (isDone) return;
      isDone = true;
      ipcMain.removeHandler(SOURCES_CHANNEL);
      ipcMain.removeListener(CHOOSE_CHANNEL, onChoose);
      if (!picker.isDestroyed()) picker.close();
      resolve(source);
    }
    function onChoose(event, id) {
      if (!fromPicker(event)) return;
      finish(sources.find((source) => source.id === id) ?? null);
    }

    ipcMain.handle(SOURCES_CHANNEL, (event) =>
      fromPicker(event) ? options : [],
    );
    ipcMain.on(CHOOSE_CHANNEL, onChoose);
    picker.on("closed", () => finish(null));
    picker.once("ready-to-show", () => picker.show());
    picker.loadFile(path.join(__dirname, "screen-picker.html"));
  });
}

function setupScreenShare(isAppOrigin) {
  session.defaultSession.setDisplayMediaRequestHandler(
    async (request, callback) => {
      if (!isAppOrigin(request.securityOrigin)) {
        callback(null);
        return;
      }
      try {
        const sources = await desktopCapturer.getSources({
          types: ["screen", "window"],
          thumbnailSize: THUMBNAIL_SIZE,
        });
        // En Wayland ya eligió el selector del sistema y llega una sola fuente.
        const source =
          sources.length === 1
            ? sources[0]
            : await pickSource(BrowserWindow.getFocusedWindow(), sources);
        if (!source) {
          callback(null);
          return;
        }
        // Solo Windows puede capturar el audio del sistema.
        callback(
          process.platform === "win32"
            ? { video: source, audio: "loopback" }
            : { video: source },
        );
      } catch {
        callback(null);
      }
    },
  );
}

module.exports = { setupScreenShare };
