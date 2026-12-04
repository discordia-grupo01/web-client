import {
  NOTIFICATIONS_UNKNOWN_CHANNEL,
  type ServerSummary,
  stripMessageMarkdown,
} from "@discordia/client-shared";

export type DesktopNotificationTarget =
  | { kind: "channel"; serverId: string; channelId: string }
  | { kind: "conversation"; partnerId: string };

export interface DesktopNotificationCard {
  title: string;
  body: string;
  tag: string;
  target: DesktopNotificationTarget;
}

const DM_WITHOUT_TEXT = "Te envió un mensaje";

function channelPlace(
  servers: readonly ServerSummary[],
  serverId: string,
  channelId: string,
) {
  const server = servers.find((candidate) => candidate.id === serverId);
  const channel = server?.channels.find(
    (candidate) => candidate.id === channelId,
  );
  return {
    channel: channel ? `#${channel.name}` : NOTIFICATIONS_UNKNOWN_CHANNEL,
    server: server?.name ?? "",
  };
}

export function directMessageCard(
  partnerId: string,
  partnerName: string,
  content: string,
): DesktopNotificationCard {
  return {
    title: partnerName,
    body: stripMessageMarkdown(content).trim() || DM_WITHOUT_TEXT,
    tag: `dm:${partnerId}`,
    target: { kind: "conversation", partnerId },
  };
}

export function channelCard(
  kind: "mention" | "unread",
  servers: readonly ServerSummary[],
  serverId: string,
  channelId: string,
): DesktopNotificationCard {
  const place = channelPlace(servers, serverId, channelId);
  return {
    title:
      kind === "mention"
        ? `Te mencionaron en ${place.channel}`
        : `Nuevos mensajes en ${place.channel}`,
    body: place.server,
    tag: `channel:${channelId}`,
    target: { kind: "channel", serverId, channelId },
  };
}
