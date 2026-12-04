export interface DesktopBridge {
  showWindow: () => void;
}

declare global {
  interface Window {
    discordiaDesktop?: DesktopBridge;
  }
}

/** Solo existe dentro de la app de escritorio: lo expone su `preload.js`. */
export function desktopBridge(): DesktopBridge | null {
  if (typeof window === "undefined") return null;
  return window.discordiaDesktop ?? null;
}
