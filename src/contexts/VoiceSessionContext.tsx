"use client";

import {
  initialVoiceSessionState,
  type PrivateCallCredentials,
  type PrivateCallTarget,
  VOICE_CONNECT_FAILED,
  type VoiceChannelTarget,
  voiceDisconnectMessage,
  type VoiceMediaError,
  voiceMediaErrorMessage,
  voiceMediaErrorOf,
  voiceSessionReducer,
  type VoiceSessionState,
  type VoiceSessionTarget,
  voiceTargetKey,
} from "@discordia/client-shared";

import {
  ConnectionState,
  type DisconnectReason,
  type LocalTrackPublication,
  type Participant,
  type RemoteTrack,
  Room,
  RoomEvent,
  Track,
} from "livekit-client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { VoiceMediaErrorDialog } from "@/components/voice/VoiceMediaErrorDialog";
import { playSound, SOUNDS } from "@/lib/sounds";
import {
  leaveVoiceSessionRequest,
  requestVoiceTokenRequest,
} from "@/services/voice/client";
import {
  audioOwnerOf,
  PARTICIPANT_EVENTS,
  roomParticipants,
  type TileVideo,
  tileVideoOf,
  toVoiceDisconnectReason,
} from "@/utils/livekitParticipants";

interface VoiceSessionValue {
  state: VoiceSessionState;
  mediaError: string | null;
  dismissMediaError: () => void;
  isAudioBlocked: boolean;
  leaveSettledCount: number;
  join: (target: VoiceChannelTarget) => void;
  connectWith: (
    target: PrivateCallTarget,
    credentials: PrivateCallCredentials,
  ) => void;
  leave: () => void;
  toggleMute: () => void;
  toggleDeafen: () => void;
  toggleCamera: () => void;
  toggleScreenShare: () => void;
  toggleMutedForMe: (identity: string) => void;
  focusConnectedChannel: () => void;
  dismissNotice: () => void;
  startAudio: () => void;
  videoOf: (identity: string) => TileVideo | null;
}

const VoiceSessionContext = createContext<VoiceSessionValue | null>(null);

type CredentialsResult =
  ({ ok: true } & PrivateCallCredentials) | { ok: false; message: string };

function channelIdOf(target: VoiceSessionTarget | null): string | null {
  return target?.kind === "channel" ? target.channelId : null;
}

function isSameTarget(
  current: VoiceSessionTarget | null,
  next: VoiceSessionTarget,
): boolean {
  return current !== null && voiceTargetKey(current) === voiceTargetKey(next);
}

export function VoiceSessionProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(
    voiceSessionReducer,
    initialVoiceSessionState,
  );
  // El codigo y no el texto: el modal necesita saber si fue el mic o la camara.
  const [mediaErrorCode, setMediaErrorCode] = useState<VoiceMediaError | null>(
    null,
  );
  // Un error nuevo vuelve a abrir el modal aunque el anterior se haya cerrado.
  const [isMediaErrorDialogOpen, setIsMediaErrorDialogOpen] = useState(false);
  const setMediaError = useCallback((code: VoiceMediaError | null) => {
    setMediaErrorCode(code);
    if (code) setIsMediaErrorDialogOpen(true);
  }, []);
  const mediaError = mediaErrorCode
    ? voiceMediaErrorMessage(mediaErrorCode)
    : null;
  const [isAudioBlocked, setIsAudioBlocked] = useState(false);
  const [leaveSettledCount, setLeaveSettledCount] = useState(0);

  const roomRef = useRef<Room | null>(null);
  const audioHostRef = useRef<HTMLDivElement>(null);
  // Cada `join` o `leave` invalida lo que este en vuelo de antes.
  const attemptRef = useRef(0);
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const syncParticipants = useCallback((room: Room) => {
    dispatch({ type: "participants", participants: roomParticipants(room) });
  }, []);

  const applyVolumes = useCallback((room: Room) => {
    const { mutedForMe, deafened } = stateRef.current;
    room.remoteParticipants.forEach((participant) => {
      const owner = audioOwnerOf(participant.identity);
      participant.setVolume(deafened || mutedForMe.includes(owner) ? 0 : 1);
    });
  }, []);

  const teardown = useCallback(
    (room: Room) => {
      room.removeAllListeners();
      room.remoteParticipants.forEach((participant) => {
        participant.trackPublications.forEach((publication) => {
          publication.track?.detach().forEach((element) => element.remove());
        });
      });
      if (roomRef.current === room) roomRef.current = null;
      setIsAudioBlocked(false);
      setMediaError(null);
    },
    [setMediaError],
  );

  const applyMicrophone = useCallback(
    async (room: Room) => {
      // El permiso se lee de LiveKit: el estado puede no haberse actualizado.
      const canPublish =
        room.localParticipant.permissions?.canPublish !== false;
      const enabled = !stateRef.current.muted && canPublish;
      try {
        await room.localParticipant.setMicrophoneEnabled(enabled);
        if (enabled) setMediaError(null);
      } catch (error) {
        if (!enabled) return;
        setMediaError(voiceMediaErrorOf("mic", error));
        if (!stateRef.current.muted) dispatch({ type: "toggle_mute" });
      }
    },
    [setMediaError],
  );

  const listen = useCallback(
    (room: Room) => {
      const sync = () => syncParticipants(room);
      PARTICIPANT_EVENTS.forEach((event) => room.on(event, sync));

      room.on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
        if (track.kind === Track.Kind.Audio) {
          audioHostRef.current?.append(track.attach());
          applyVolumes(room);
        }
        sync();
      });
      room.on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => {
        track.detach().forEach((element) => element.remove());
        sync();
      });
      room.on(RoomEvent.ConnectionStateChanged, (connection) => {
        if (connection === ConnectionState.Connected) {
          dispatch({ type: "status", status: "connected" });
        } else if (
          connection === ConnectionState.Reconnecting ||
          connection === ConnectionState.SignalReconnecting
        ) {
          dispatch({ type: "status", status: "reconnecting" });
        }
      });
      room.on(
        RoomEvent.ParticipantPermissionsChanged,
        (_previous, participant: Participant) => {
          if (participant !== room.localParticipant) return;
          dispatch({
            type: "speak_permission",
            allowed: participant.permissions?.canPublish !== false,
          });
        },
      );
      room.on(
        RoomEvent.LocalTrackUnpublished,
        (publication: LocalTrackPublication) => {
          const { localParticipant } = room;
          const { screenSharing, cameraOn } = stateRef.current;
          if (
            publication.source === Track.Source.ScreenShare &&
            screenSharing &&
            !localParticipant.isScreenShareEnabled
          ) {
            dispatch({ type: "toggle_screen_share" });
          } else if (
            publication.source === Track.Source.Camera &&
            cameraOn &&
            !localParticipant.isCameraEnabled
          ) {
            dispatch({ type: "toggle_camera" });
          }
        },
      );
      room.on(RoomEvent.AudioPlaybackStatusChanged, () => {
        setIsAudioBlocked(!room.canPlaybackAudio);
      });
    },
    [applyVolumes, syncParticipants],
  );

  // Se escucha recien conectados: si `connect()` falla, LiveKit tambien
  // dispara `Disconnected` y el aviso tiene que ser "no pudimos conectarte".
  const listenForDisconnect = useCallback(
    (room: Room) => {
      room.on(RoomEvent.Disconnected, (reason?: DisconnectReason) => {
        if (roomRef.current !== room) return;
        playSound(SOUNDS.DISCONNECT);
        teardown(room);
        dispatch({
          type: "ended",
          notice: voiceDisconnectMessage(toVoiceDisconnectReason(reason)),
        });
      });
    },
    [teardown],
  );

  const connect = useCallback(
    async (
      target: VoiceSessionTarget,
      fetchCredentials: () => Promise<CredentialsResult>,
    ) => {
      if (isSameTarget(stateRef.current.target, target)) return;
      const attempt = ++attemptRef.current;

      const previousChannelId = channelIdOf(stateRef.current.target);
      if (previousChannelId && target.kind === "private_call") {
        void leaveVoiceSessionRequest(previousChannelId);
      }
      const previous = roomRef.current;
      if (previous) {
        teardown(previous);
        void previous.disconnect();
      }
      dispatch({ type: "join_requested", target });

      const result = await fetchCredentials();
      if (attempt !== attemptRef.current) return;
      if (!result.ok) {
        dispatch({ type: "ended", notice: result.message });
        return;
      }

      const room = new Room({ adaptiveStream: true, dynacast: true });
      roomRef.current = room;
      listen(room);
      try {
        await room.connect(result.url, result.token);
      } catch {
        if (roomRef.current !== room) return;
        teardown(room);
        dispatch({ type: "ended", notice: VOICE_CONNECT_FAILED });
        return;
      }
      if (attempt !== attemptRef.current) {
        teardown(room);
        void room.disconnect();
        return;
      }
      listenForDisconnect(room);

      dispatch({ type: "status", status: "connected" });
      dispatch({
        type: "speak_permission",
        allowed: room.localParticipant.permissions?.canPublish !== false,
      });
      syncParticipants(room);
      setIsAudioBlocked(!room.canPlaybackAudio);
      await applyMicrophone(room);
    },
    [applyMicrophone, listen, listenForDisconnect, syncParticipants, teardown],
  );

  const join = useCallback(
    (target: VoiceChannelTarget) =>
      connect(target, async () => {
        const result = await requestVoiceTokenRequest(target.channelId);
        return result.ok
          ? { ok: true, url: result.token.url, token: result.token.token }
          : result;
      }),
    [connect],
  );

  const connectWith = useCallback(
    (target: PrivateCallTarget, credentials: PrivateCallCredentials) =>
      connect(target, async () => ({ ok: true, ...credentials })),
    [connect],
  );

  const leave = useCallback(async () => {
    attemptRef.current += 1;
    if (stateRef.current.target !== null) {
      playSound(SOUNDS.DISCONNECT);
    }
    const channelId = channelIdOf(stateRef.current.target);
    const room = roomRef.current;
    if (room) {
      teardown(room);
      void room.disconnect();
    }
    dispatch({ type: "ended", notice: null });
    if (!channelId) return;

    const result = await leaveVoiceSessionRequest(channelId);
    setLeaveSettledCount((count) => count + 1);
    if (!result.ok && stateRef.current.target === null) {
      dispatch({ type: "ended", notice: result.message });
    }
  }, [teardown]);

  // El mic, la camara y la pantalla siguen al estado: el boton cambia el
  // estado y aca se aplica en LiveKit. Si falla, se vuelve atras.
  const { muted, canSpeak, cameraOn, screenSharing, mutedForMe, deafened } =
    state;
  useEffect(() => {
    const room = roomRef.current;
    if (room?.state !== ConnectionState.Connected) return;
    void applyMicrophone(room);
  }, [muted, canSpeak, applyMicrophone]);

  useEffect(() => {
    const room = roomRef.current;
    if (room?.state !== ConnectionState.Connected) return;
    room.localParticipant
      .setCameraEnabled(cameraOn)
      .then(() => {
        if (cameraOn) setMediaError(null);
      })
      .catch((error: unknown) => {
        if (stateRef.current.cameraOn !== cameraOn) return;
        if (cameraOn) setMediaError(voiceMediaErrorOf("camera", error));
        dispatch({ type: "toggle_camera" });
      });
  }, [cameraOn, setMediaError]);

  useEffect(() => {
    const room = roomRef.current;
    if (room?.state !== ConnectionState.Connected) return;
    // Cancelar el selector de pantalla del navegador tambien cae aca.
    room.localParticipant.setScreenShareEnabled(screenSharing).catch(() => {
      if (stateRef.current.screenSharing === screenSharing) {
        dispatch({ type: "toggle_screen_share" });
      }
    });
  }, [screenSharing]);

  useEffect(() => {
    const room = roomRef.current;
    if (room) applyVolumes(room);
  }, [mutedForMe, deafened, applyVolumes]);

  // Cerrar sesion (o salir de la home) corta la llamada.
  useEffect(
    () => () => {
      const room = roomRef.current;
      const channelId = channelIdOf(stateRef.current.target);
      if (room) {
        teardown(room);
        void room.disconnect();
      }
      if (channelId) void leaveVoiceSessionRequest(channelId);
    },
    [teardown],
  );

  const startJoin = useCallback(
    (target: VoiceChannelTarget) => void join(target),
    [join],
  );
  const startConnectWith = useCallback(
    (target: PrivateCallTarget, credentials: PrivateCallCredentials) =>
      void connectWith(target, credentials),
    [connectWith],
  );
  const startLeave = useCallback(() => void leave(), [leave]);
  const toggleMute = useCallback(() => dispatch({ type: "toggle_mute" }), []);
  const toggleDeafen = useCallback(
    () => dispatch({ type: "toggle_deafen" }),
    [],
  );
  const toggleCamera = useCallback(
    () => dispatch({ type: "toggle_camera" }),
    [],
  );
  const toggleScreenShare = useCallback(
    () => dispatch({ type: "toggle_screen_share" }),
    [],
  );
  const toggleMutedForMe = useCallback(
    (identity: string) => dispatch({ type: "toggle_muted_for_me", identity }),
    [],
  );
  const focusConnectedChannel = useCallback(
    () => dispatch({ type: "focus" }),
    [],
  );
  const dismissNotice = useCallback(
    () => dispatch({ type: "dismiss_notice" }),
    [],
  );
  const dismissMediaError = useCallback(
    () => setIsMediaErrorDialogOpen(false),
    [],
  );
  const startAudio = useCallback(() => {
    void roomRef.current?.startAudio();
  }, []);

  const videoOf = useCallback((identity: string): TileVideo | null => {
    const room = roomRef.current;
    return room ? tileVideoOf<Track>(room, identity) : null;
  }, []);

  const value = useMemo(
    () => ({
      state,
      mediaError,
      dismissMediaError,
      isAudioBlocked,
      leaveSettledCount,
      join: startJoin,
      connectWith: startConnectWith,
      leave: startLeave,
      toggleMute,
      toggleDeafen,
      toggleCamera,
      toggleScreenShare,
      toggleMutedForMe,
      focusConnectedChannel,
      dismissNotice,
      startAudio,
      videoOf,
    }),
    [
      state,
      mediaError,
      dismissMediaError,
      isAudioBlocked,
      leaveSettledCount,
      startJoin,
      startConnectWith,
      startLeave,
      toggleMute,
      toggleDeafen,
      toggleCamera,
      toggleScreenShare,
      toggleMutedForMe,
      focusConnectedChannel,
      dismissNotice,
      startAudio,
      videoOf,
    ],
  );

  return (
    <VoiceSessionContext.Provider value={value}>
      {children}
      {/* El audio de los demas: vive aca para seguir sonando en cualquier vista. */}
      <div ref={audioHostRef} hidden aria-hidden />
      {/* El boton del mic o la camara puede estar fuera de la vista de la llamada. */}
      {mediaErrorCode && isMediaErrorDialogOpen ? (
        <VoiceMediaErrorDialog
          error={mediaErrorCode}
          onClose={dismissMediaError}
        />
      ) : null}
    </VoiceSessionContext.Provider>
  );
}

export function useVoiceSession(): VoiceSessionValue {
  const value = useContext(VoiceSessionContext);
  if (!value) {
    throw new Error(
      "useVoiceSession debe usarse dentro de <VoiceSessionProvider>",
    );
  }
  return value;
}

/** Para piezas que tambien se usan fuera de la home (y en tests): sin provider, `null`. */
export function useOptionalVoiceSession(): VoiceSessionValue | null {
  return useContext(VoiceSessionContext);
}
