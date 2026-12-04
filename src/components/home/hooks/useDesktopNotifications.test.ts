import type {
  ConversationSummary,
  Message,
  ServerSummary,
  UnreadUpdatedPayload,
} from "@discordia/client-shared";

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/contexts/BlockedUsersContext", () => ({
  useBlockedUsersContext: () => ({ blockedIds: new Set(["blocked"]) }),
}));
vi.mock("@/services/profile/client", () => ({
  getPublicProfileRequest: vi.fn(),
}));

import { useDesktopNotifications } from "@/components/home/hooks/useDesktopNotifications";
import { getPublicProfileRequest } from "@/services/profile/client";
import { setDesktopDeviceEnabled } from "@/utils/desktopNotificationPreferences";

const shown: { title: string; options: NotificationOptions }[] = [];
let lastNotification: { onclick: (() => void) | null } | null = null;

class FakeNotification {
  static permission: NotificationPermission = "granted";
  onclick: (() => void) | null = null;
  constructor(title: string, options: NotificationOptions) {
    shown.push({ title, options });
    lastNotification = this;
  }
}

const servers = [
  { id: "s1", name: "Grupo 1", channels: [{ id: "c1", name: "general" }] },
] as unknown as ServerSummary[];

const conversations = [
  { partner: { id: "ana", name: "Ana" } },
] as unknown as ConversationSummary[];

function message(userId: string, content = "hola"): Message {
  return {
    id: "m1",
    channel_id: "c1",
    server_id: "s1",
    user_id: userId,
    content,
    inserted_at: "2026-12-04T12:00:00.000Z",
  };
}

function unreadUpdate(
  extra: Partial<UnreadUpdatedPayload> = {},
): UnreadUpdatedPayload {
  const flags = {
    unread: true,
    mention: false,
    mention_count: 0,
    notify: true,
    muted: false,
  };
  return {
    server_id: "s1",
    channel_id: "c1",
    ...flags,
    server: flags,
    ...extra,
  };
}

const showWindow = vi.fn();
const open = vi.fn();

function mount(
  overrides: Partial<Parameters<typeof useDesktopNotifications>[0]> = {},
) {
  return renderHook(() =>
    useDesktopNotifications({
      currentUserId: "me",
      servers,
      suspendedServerIds: new Set(),
      conversations,
      settings: undefined,
      isDoNotDisturb: () => false,
      isViewing: () => false,
      open,
      ...overrides,
    }),
  ).result;
}

beforeEach(() => {
  vi.clearAllMocks();
  shown.length = 0;
  lastNotification = null;
  FakeNotification.permission = "granted";
  vi.stubGlobal("Notification", FakeNotification);
  window.discordiaDesktop = { showWindow };
  localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete window.discordiaDesktop;
});

describe("useDesktopNotifications", () => {
  it("un DM muestra quién escribió y qué dijo", async () => {
    const result = mount();

    await act(() =>
      result.current.directMessage({
        conversation_id: "conv1",
        partner_id: "ana",
        message: message("ana"),
      }),
    );

    expect(shown).toEqual([
      { title: "Ana", options: expect.objectContaining({ body: "hola" }) },
    ]);
  });

  it("si no conoce a quien escribe pide su perfil", async () => {
    vi.mocked(getPublicProfileRequest).mockResolvedValue({
      ok: true,
      user: { id: "beto", name: "Beto", avatar_url: null },
    } as never);
    const result = mount();

    await act(() =>
      result.current.directMessage({
        conversation_id: "conv2",
        partner_id: "beto",
        message: message("beto"),
      }),
    );

    expect(shown[0].title).toBe("Beto");
  });

  it("no avisa los DMs propios ni los de alguien bloqueado", async () => {
    const result = mount();

    await act(() =>
      result.current.directMessage({
        conversation_id: "conv1",
        partner_id: "ana",
        message: message("me"),
      }),
    );
    await act(() =>
      result.current.directMessage({
        conversation_id: "conv3",
        partner_id: "blocked",
        message: message("blocked"),
      }),
    );

    expect(shown).toEqual([]);
  });

  it("una mención nombra el canal", async () => {
    const result = mount();

    await act(async () =>
      result.current.mention({
        server_id: "s1",
        channel_id: "c1",
        message: message("ana"),
      }),
    );

    expect(shown[0].title).toBe("Te mencionaron en #general");
  });

  it("no avisa una mención de un canal silenciado", async () => {
    const result = mount({
      settings: {
        mutedServers: {},
        mutedChannels: {},
        serverLevels: {},
        channelLevels: { c1: "none" },
      },
    });

    await act(async () =>
      result.current.mention({
        server_id: "s1",
        channel_id: "c1",
        message: message("ana"),
      }),
    );

    expect(shown).toEqual([]);
  });

  it("avisa solo cuando un canal pasa a tener mensajes sin leer", async () => {
    const result = mount();

    await act(async () => result.current.unread(unreadUpdate(), true));
    await act(async () =>
      result.current.unread(unreadUpdate({ notify: false }), false),
    );
    await act(async () =>
      result.current.unread(unreadUpdate({ mention: true }), false),
    );
    expect(shown).toEqual([]);

    await act(async () => result.current.unread(unreadUpdate(), false));
    expect(shown[0].title).toBe("Nuevos mensajes en #general");
  });

  it("no avisa lo de un servidor suspendido", async () => {
    const result = mount({ suspendedServerIds: new Set(["s1"]) });

    await act(async () => result.current.unread(unreadUpdate(), false));

    expect(shown).toEqual([]);
  });

  it("no avisa en No molestar", async () => {
    const result = mount({ isDoNotDisturb: () => true });

    await act(async () => result.current.unread(unreadUpdate(), false));

    expect(shown).toEqual([]);
  });

  it("no avisa lo que ya estás mirando con la ventana enfocada", async () => {
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const result = mount({ isViewing: () => true });

    await act(async () => result.current.unread(unreadUpdate(), false));

    expect(shown).toEqual([]);
  });

  it("avisa lo que estás mirando si la ventana no está enfocada", async () => {
    vi.spyOn(document, "hasFocus").mockReturnValue(false);
    const result = mount({ isViewing: () => true });

    await act(async () => result.current.unread(unreadUpdate(), false));

    expect(shown).toHaveLength(1);
  });

  it("fuera de la app de escritorio no muestra nada", async () => {
    delete window.discordiaDesktop;
    const result = mount();

    await act(async () => result.current.unread(unreadUpdate(), false));

    expect(shown).toEqual([]);
  });

  it("no muestra nada si se desactivó en este dispositivo", async () => {
    setDesktopDeviceEnabled("me", false);
    const result = mount();

    await act(async () => result.current.unread(unreadUpdate(), false));

    expect(shown).toEqual([]);
  });

  it("al hacer clic trae la ventana y abre el canal", async () => {
    const result = mount();
    await act(async () => result.current.unread(unreadUpdate(), false));

    lastNotification?.onclick?.();

    expect(showWindow).toHaveBeenCalled();
    expect(open).toHaveBeenCalledWith({
      kind: "channel",
      serverId: "s1",
      channelId: "c1",
    });
  });
});
