"use client";

import {
  type ConversationSummary,
  isMentionHighlighted,
  type MentionEventPayload,
  type NewDmPayload,
  NO_NOTIFICATION_SETTINGS,
  type NotificationSettings,
  type ServerSummary,
  UNKNOWN_USER_NAME,
  type UnreadUpdatedPayload,
} from "@discordia/client-shared";

import { useEffect, useMemo, useRef } from "react";

import {
  channelCard,
  type DesktopNotificationCard,
  type DesktopNotificationTarget,
  directMessageCard,
} from "@/components/home/utils/desktopNotifications";
import { useBlockedUsersContext } from "@/contexts/BlockedUsersContext";
import { desktopBridge } from "@/lib/desktopBridge";
import { getPublicProfileRequest } from "@/services/profile/client";
import { isDesktopDeviceEnabled } from "@/utils/desktopNotificationPreferences";

const ICON_PATH = "/push-icon.png";

interface DesktopNotificationsOptions {
  currentUserId: string | null;
  servers: readonly ServerSummary[];
  suspendedServerIds: ReadonlySet<string>;
  conversations: readonly ConversationSummary[];
  settings: NotificationSettings | undefined;
  isDoNotDisturb: () => boolean;
  isViewing: (target: DesktopNotificationTarget) => boolean;
  open: (target: DesktopNotificationTarget) => void;
}

async function partnerName(
  conversations: readonly ConversationSummary[],
  partnerId: string,
): Promise<string> {
  const known = conversations.find(
    (conversation) => conversation.partner.id === partnerId,
  );
  if (known) return known.partner.name;
  const result = await getPublicProfileRequest(partnerId);
  return result.ok ? result.user.name : UNKNOWN_USER_NAME;
}

export function useDesktopNotifications(options: DesktopNotificationsOptions) {
  const { blockedIds } = useBlockedUsersContext();
  const latest = useRef({ ...options, blockedIds });
  useEffect(() => {
    latest.current = { ...options, blockedIds };
  });

  return useMemo(() => {
    function show(card: DesktopNotificationCard) {
      const bridge = desktopBridge();
      const current = latest.current;
      if (!bridge || Notification.permission !== "granted") return;
      if (!current.currentUserId) return;
      if (!isDesktopDeviceEnabled(current.currentUserId)) return;
      if (current.isDoNotDisturb()) return;
      if (document.hasFocus() && current.isViewing(card.target)) return;

      const notification = new Notification(card.title, {
        body: card.body,
        icon: ICON_PATH,
        tag: card.tag,
      });
      notification.onclick = () => {
        bridge.showWindow();
        latest.current.open(card.target);
      };
    }

    function isChannelSilenced(serverId: string, authorId?: string) {
      const current = latest.current;
      return (
        current.suspendedServerIds.has(serverId) ||
        (authorId !== undefined && current.blockedIds.has(authorId))
      );
    }

    return {
      directMessage: async ({ partner_id, message }: NewDmPayload) => {
        const current = latest.current;
        if (!desktopBridge()) return;
        if (message.user_id === current.currentUserId) return;
        if (current.blockedIds.has(partner_id)) return;
        const name = await partnerName(current.conversations, partner_id);
        show(directMessageCard(partner_id, name, message.content));
      },
      mention: ({ server_id, channel_id, message }: MentionEventPayload) => {
        const settings = latest.current.settings ?? NO_NOTIFICATION_SETTINGS;
        if (isChannelSilenced(server_id, message.user_id)) return;
        if (!isMentionHighlighted(settings, server_id, channel_id)) return;
        show(
          channelCard("mention", latest.current.servers, server_id, channel_id),
        );
      },
      unread: (payload: UnreadUpdatedPayload, wasUnread: boolean) => {
        const { server_id, channel_id } = payload;
        if (wasUnread || !payload.unread || payload.mention) return;
        if (!payload.notify || payload.muted || !server_id) return;
        if (isChannelSilenced(server_id)) return;
        show(
          channelCard("unread", latest.current.servers, server_id, channel_id),
        );
      },
    };
  }, []);
}
