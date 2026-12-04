import { contextBridge, ipcRenderer } from "electron";

/** What Sloth's settings (`apps/web/src/sloth`) use to talk to its watcher (`./index.js`). */
export function exposeSloth() {
  contextBridge.exposeInMainWorld("sloth", {
    call: (name, ...args) => ipcRenderer.invoke(`sloth:${name}`, ...args),
    onChange: (fn) => {
      const listener = () => fn();
      ipcRenderer.on("sloth:changed", listener);
      return () => ipcRenderer.removeListener("sloth:changed", listener);
    },
  });
}
