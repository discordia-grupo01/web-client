"use client";

import {
  DIRECT_MESSAGES_TITLE,
  type MessageAuthor,
  type ServerSummary,
  type User,
} from "@discordia/client-shared";

import { type ReactNode, useEffect, useState } from "react";

import { MobileNavButton } from "@/components/layout/MobileNavButton";
import { useMobilePanels } from "@/contexts/MobilePanelsContext";
import { SidePanel } from "@/components/layout/SidePanel";
import { UserPanel } from "@/components/profile/UserPanel";
import { PublicProfileModal } from "@/components/profile/PublicProfileModal";
import { useDmCandidates } from "@/components/direct-messages/hooks/useDmCandidates";
import type { useDirectMessages } from "@/hooks/useDirectMessages";

import { DmConversation } from "./DmConversation";
import { DmListEmpty } from "./DmListEmpty";
import { DmRailList } from "./DmRailList";
import { StartDmModal } from "./StartDmModal";

interface DirectMessagesViewProps {
  currentAuthor: MessageAuthor | null;
  ownProfile: User | null;
  onOpenOwnProfile: () => void;
  servers: ServerSummary[];
  directMessages: ReturnType<typeof useDirectMessages>;
  /** Reemplaza el panel principal cuando no hay nada que mostrar; la lista de DMs queda vacia, sin acciones. */
  welcome?: ReactNode;
}

/** Puramente presentacional: el estado de los DMs vive en `HomeShell` (`useDirectMessages`), para que sobreviva a cambiar de vista. */
export function DirectMessagesView({
  currentAuthor,
  ownProfile,
  onOpenOwnProfile,
  servers,
  directMessages,
  welcome = null,
}: DirectMessagesViewProps) {
  const { openPanel, close: closeMobilePanel } = useMobilePanels();
  const [isStartModalOpen, setIsStartModalOpen] = useState(false);
  const [profileUserId, setProfileUserId] = useState<string | null>(null);
  const {
    conversations,
    isLoading,
    loadError,
    activeSummary,
    openConversation,
    sendMessage,
    isConnected,
    retry,
  } = directMessages;
  const isListDocked = !activeSummary && !welcome;

  // Con la lista fija no hay drawer: si venia abierto, su backdrop la taparia.
  useEffect(() => {
    if (isListDocked && openPanel === "nav") closeMobilePanel();
  }, [isListDocked, openPanel, closeMobilePanel]);

  const { candidates, isLoading: isLoadingCandidates } = useDmCandidates(
    servers,
    currentAuthor?.id ?? null,
    isStartModalOpen,
  );

  if (welcome) {
    return (
      <div className="flex min-w-0 flex-1 overflow-hidden">
        <SidePanel position="afterRail" isOpen={openPanel === "nav"}>
          <div
            className="flex w-60 shrink-0 flex-col overflow-hidden"
            style={{ background: "var(--bg-channels)" }}
          >
            <div
              className="flex h-12 shrink-0 items-center px-4"
              style={{ borderBottom: "1px solid var(--border)" }}
            >
              <span className="font-display text-content text-sm font-semibold">
                {DIRECT_MESSAGES_TITLE}
              </span>
            </div>
            <DmListEmpty />
            {ownProfile ? (
              <UserPanel user={ownProfile} onClick={onOpenOwnProfile} />
            ) : null}
          </div>
        </SidePanel>
        <div
          className="flex min-w-0 flex-1 flex-col overflow-hidden"
          style={{ background: "var(--bg-chat)" }}
        >
          <div className="border-line flex h-12 shrink-0 items-center gap-1 border-b px-2 md:hidden">
            <MobileNavButton />
          </div>
          {welcome}
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-1 overflow-hidden">
      {/* Sin conversacion abierta, en mobile la lista ocupa la pantalla en vez
        de dejar un estado vacio detras del drawer. */}
      <SidePanel
        position="afterRail"
        isOpen={openPanel === "nav"}
        isDocked={isListDocked}
        className={isListDocked ? "flex-1 md:flex-none" : undefined}
      >
        <DmRailList
          className={isListDocked ? "w-full md:w-60" : undefined}
          conversations={conversations}
          isLoading={isLoading}
          loadError={loadError}
          isOffline={loadError !== null && !isConnected}
          onRetryLoad={retry}
          activePartnerId={activeSummary?.partner.id ?? null}
          onSelect={(id) => {
            openConversation(id);
            closeMobilePanel();
          }}
          onStartNew={() => setIsStartModalOpen(true)}
          ownProfile={ownProfile}
          onOpenOwnProfile={onOpenOwnProfile}
        />
      </SidePanel>

      {currentAuthor ? (
        <DmConversation
          currentAuthor={currentAuthor}
          activeSummary={activeSummary}
          onSend={sendMessage}
          isConnected={isConnected}
          isOffline={loadError !== null && !isConnected}
          onRetryLoad={retry}
          onOpenPartnerProfile={setProfileUserId}
          onOpenProfile={(userId) =>
            userId === currentAuthor.id
              ? onOpenOwnProfile()
              : setProfileUserId(userId)
          }
        />
      ) : null}

      {profileUserId ? (
        <PublicProfileModal
          userId={profileUserId}
          canBlock
          onClose={() => setProfileUserId(null)}
        />
      ) : null}

      {isStartModalOpen ? (
        <StartDmModal
          partners={candidates}
          isLoading={isLoadingCandidates}
          onClose={() => setIsStartModalOpen(false)}
          onStart={(partner) => {
            openConversation(partner.id, partner);
            setIsStartModalOpen(false);
          }}
        />
      ) : null}
    </div>
  );
}
