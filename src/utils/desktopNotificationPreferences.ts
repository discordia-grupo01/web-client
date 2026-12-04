const deviceOffKey = (userId: string) =>
  `discordia:desktop-notifications-off:${userId}`;

export function isDesktopDeviceEnabled(userId: string): boolean {
  try {
    return localStorage.getItem(deviceOffKey(userId)) !== "1";
  } catch {
    return true;
  }
}

export function setDesktopDeviceEnabled(userId: string, enabled: boolean) {
  try {
    if (enabled) localStorage.removeItem(deviceOffKey(userId));
    else localStorage.setItem(deviceOffKey(userId), "1");
  } catch {
    return;
  }
}
