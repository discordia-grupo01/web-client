import type { ServerSummary } from "@discordia/client-shared";

import { describe, expect, it } from "vitest";

import {
  channelCard,
  directMessageCard,
} from "@/components/home/utils/desktopNotifications";

const servers = [
  {
    id: "s1",
    name: "Grupo 1",
    channels: [{ id: "c1", name: "general" }],
  },
] as unknown as ServerSummary[];

describe("directMessageCard", () => {
  it("usa el nombre de quien escribe y el texto sin formato", () => {
    expect(directMessageCard("ana", "Ana", "**hola**")).toEqual({
      title: "Ana",
      body: "hola",
      tag: "dm:ana",
      target: { kind: "conversation", partnerId: "ana" },
    });
  });

  it("si el mensaje no tiene texto dice que te escribió", () => {
    expect(directMessageCard("ana", "Ana", "").body).toBe(
      "Te envió un mensaje",
    );
  });
});

describe("channelCard", () => {
  it("una mención nombra el canal y el servidor", () => {
    expect(channelCard("mention", servers, "s1", "c1")).toEqual({
      title: "Te mencionaron en #general",
      body: "Grupo 1",
      tag: "channel:c1",
      target: { kind: "channel", serverId: "s1", channelId: "c1" },
    });
  });

  it("los mensajes nuevos nombran el canal", () => {
    expect(channelCard("unread", servers, "s1", "c1").title).toBe(
      "Nuevos mensajes en #general",
    );
  });

  it("si no conoce el canal no deja el título vacío", () => {
    expect(channelCard("unread", servers, "s9", "c9")).toMatchObject({
      title: "Nuevos mensajes en un canal",
      body: "",
    });
  });
});
