const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("screenPicker", {
  getSources: () => ipcRenderer.invoke("screen-picker:sources"),
  choose: (id) => ipcRenderer.send("screen-picker:choose", id),
});
