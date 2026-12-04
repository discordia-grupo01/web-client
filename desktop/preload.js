const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("discordiaDesktop", {
  showWindow: () => ipcRenderer.send("window:show"),
});
