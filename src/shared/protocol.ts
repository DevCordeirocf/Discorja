export interface IceCandidate {
  candidate: string;
  sdpMid?: string | null;
  sdpMLineIndex?: number | null;
  usernameFragment?: string | null;
}

export type SignalPayload =
  | { type: 'offer' | 'answer'; sdp: string }
  | { type: 'ice'; candidate: IceCandidate };

export const ROOM_PROTOCOL_VERSION = 5;
/** Protocols this app offers, newest first, so older servers still work. */
export const CLIENT_PROTOCOLS: readonly number[] = [ROOM_PROTOCOL_VERSION, 4];
/**
 * The group listing socket only: 6 adds photos to "Online agora". Rooms stay
 * on 5, and older servers answer 6 with PROTOCOL_MISMATCH, so 5 is offered next.
 */
export const LOBBY_PROTOCOL_VERSION = 6;
export const LOBBY_PROTOCOLS: readonly number[] = [LOBBY_PROTOCOL_VERSION, 5];
export interface RoomParticipant {
  peerId: string;
  name: string;
  /** Protocol 4: small JPEG inside every snapshot. */
  avatar?: string;
  /** Protocol 5: content hash; the image is fetched once with get-avatar. */
  avatarId?: string;
  role: 'owner' | 'moderator' | 'participant';
  connected: boolean;
}
export interface LegacyRoomState {
  type: 'room-state';
  reason: 'created' | 'joined' | 'resumed' | 'updated';
  protocol: 2;
  code: string;
  name: string;
  selfId: string;
  ownerId: string;
  publisherId: string;
  maxParticipants: number;
  participants: RoomParticipant[];
  sharing: boolean;
  resumeToken: string;
}
export interface Publication {
  publicationId: string;
  publisherId: string;
  audio: boolean;
  connected: boolean;
  watchers: number;
}
interface MultiRoomStateFields extends Omit<LegacyRoomState, 'protocol'> {
  publications: Publication[];
  maxPublishers: number;
  watching: string | null;
  watchRequestId: string | null;
  subscribers: string[];
}
export interface MultiRoomStateV3 extends MultiRoomStateFields {
  protocol: 3;
}
export interface MultiRoomStateV4 extends MultiRoomStateFields {
  protocol: 4;
}
export interface MultiRoomStateV5 extends MultiRoomStateFields {
  protocol: 5;
}
export type MultiRoomState =
  MultiRoomStateV3 | MultiRoomStateV4 | MultiRoomStateV5;

/** A live room listed to the members of its group. */
export interface GroupRoom {
  code: string;
  name: string;
  ownerName: string;
  participants: number;
  maxParticipants: number;
  publications: number;
  members: string[];
}
export type RoomState = LegacyRoomState | MultiRoomState;

export type ClientMessage =
  | { type: 'hello'; protocol: number }
  | { type: 'set-publisher'; peerId: string }
  | { type: 'set-moderator'; peerId: string; enabled: boolean }
  | {
      type: 'publish-state';
      publicationId: string;
      sharing: boolean;
      audio: boolean;
    }
  | {
      type: 'watch-publication';
      publicationId: string | null;
      requestId: string;
    }
  | { type: 'stop-publication'; peerId: string }
  | {
      type: 'stream-signal';
      publicationId: string;
      peerId: string;
      signal: SignalPayload;
    }
  | { type: 'resume-room'; token: string }
  | {
      type: 'create-room';
      name: string;
      roomName?: string;
      avatar?: string;
      code?: string;
      /** Protocol 5: lists the room to holders of this group key. */
      groupKey?: string;
    }
  | { type: 'get-avatar'; peerId: string; avatarId: string }
  | { type: 'subscribe-group'; groupKey: string; name: string }
  | { type: 'unsubscribe-group'; groupKey: string }
  /** Lobby protocol 6: the photo shown in "Online agora"; '' removes it. */
  | { type: 'set-group-profile'; avatar: string }
  | { type: 'get-group-avatar'; groupKey: string; avatarId: string }
  | { type: 'join-room'; code: string; name: string; avatar?: string }
  | { type: 'update-profile'; name: string; avatar: string }
  | { type: 'signal'; peerId: string; signal: SignalPayload }
  | { type: 'kick'; peerId: string }
  | { type: 'host-state'; sharing: boolean }
  | { type: 'close-room' }
  | { type: 'leave-room' }
  /** "Quadro da sala": only sent after the server answered a `board-open`. */
  | { type: 'board-open' }
  | { type: 'board-close' }
  | { type: 'board-paint'; pixels: import('./board.js').BoardPixel[] }
  | { type: 'board-clear' };

export type ServerMessage =
  | { type: 'hello'; protocol: 2 | 3 | 4 | 5 | 6 }
  | {
      type: 'participant-avatar';
      peerId: string;
      avatarId: string;
      avatar: string;
    }
  | {
      type: 'group-state';
      groupKey: string;
      rooms: GroupRoom[];
      online: string[];
      /** Lobby protocol 6: avatarId for each name in `online`, '' without photo. */
      avatars?: string[];
    }
  | {
      type: 'group-avatar';
      groupKey: string;
      avatarId: string;
      avatar: string;
    }
  | {
      type: 'stream-signal';
      publicationId: string;
      peerId: string;
      signal: SignalPayload;
    }
  | RoomState
  | {
      type: 'room-created';
      code: string;
      selfId: string;
      maxViewers: number;
      resumeToken?: string;
    }
  | {
      type: 'room-resumed';
      code: string;
      selfId: string;
      hostId: string;
      hostName: string;
      maxViewers: number;
      sharing: boolean;
      role: 'host' | 'viewer';
      resumeToken: string;
      viewers: { peerId: string; name: string }[];
    }
  | {
      type: 'room-joined';
      code: string;
      selfId: string;
      hostId: string;
      hostName: string;
      sharing: boolean;
      resumeToken?: string;
    }
  | { type: 'viewer-joined'; peerId: string; name: string }
  | { type: 'viewer-left'; peerId: string }
  | { type: 'signal'; peerId: string; signal: SignalPayload }
  | { type: 'room-closed'; reason: 'host-left' | 'host-closed' | 'expired' }
  | { type: 'kicked' }
  | { type: 'host-state'; sharing: boolean }
  | { type: 'error'; code: string; message: string }
  /** Whole board, base64 of one byte per cell; `people` have it open. */
  | { type: 'board-state'; cells: string; people: number }
  | {
      type: 'board-pixels';
      pixels: import('./board.js').BoardPixel[];
      people: number;
    };

export interface CaptureSource {
  id: string;
  name: string;
  kind: 'screen' | 'window';
  thumbnail: string;
}

export interface AppConfig {
  signalingUrl: string;
  iceServers: RTCIceServer[];
  version: string;
  updatesConfigured: boolean;
  systemAudioSupported: boolean;
}

export interface UpdateState {
  status:
    | 'disabled'
    | 'idle'
    | 'checking'
    | 'available'
    | 'downloading'
    | 'downloaded'
    | 'error'
    | 'current';
  version?: string;
  percent?: number;
  message?: string;
}

/** Outcome of `sendBugReport`; the message is fixed text in Portuguese. */
export type BugReportResult = { ok: true } | { ok: false; message: string };

export interface DiscorjaAPI {
  framelessWindow: boolean;
  minimizeWindow(): Promise<void>;
  toggleMaximizeWindow(): Promise<void>;
  closeWindow(): Promise<void>;
  recordLog(event: import('./logs.js').LogEvent): Promise<void>;
  exportLogs(): Promise<boolean>;
  getForeground(): Promise<boolean>;
  onForeground(callback: (foreground: boolean) => void): () => void;
  getConfig(): Promise<AppConfig>;
  saveConfig(config: { signalingUrl: string }): Promise<void>;
  getSources(): Promise<CaptureSource[]>;
  /**
   * The screen chosen for the share shortcut, ready for `selectSource`; no
   * thumbnail. Reports a chosen monitor that is no longer connected.
   */
  getHotkeyScreenSource(): Promise<import('./hotkeys.js').HotkeySourceResult>;
  /**
   * Raises Discorja's processes above normal priority while transmitting, or
   * restores them. Resolves with whether any process was changed.
   */
  setStreamPriority(value: 'high' | 'normal'): Promise<boolean>;
  /** Connected monitors, for the shortcut's screen choice. */
  getHotkeyScreens(): Promise<import('./hotkeys.js').HotkeyScreen[]>;
  getHotkeys(): Promise<import('./hotkeys.js').HotkeyState>;
  saveHotkeys(
    settings: import('./hotkeys.js').HotkeySettings,
  ): Promise<import('./hotkeys.js').HotkeyState>;
  /** Pauses global shortcuts while a new key is recorded (at most 30 s). */
  pauseHotkeys(paused: boolean): Promise<void>;
  onHotkey(
    callback: (action: import('./hotkeys.js').HotkeyAction) => void,
  ): () => void;
  selectSource(id: string, audio?: boolean): Promise<void>;
  startDiscordAudioCapture(): Promise<number>;
  stopDiscordAudioCapture(): Promise<void>;
  onFilteredAudioData(callback: (data: Uint8Array) => void): () => void;
  onFilteredAudioError(callback: (message: string) => void): () => void;
  cancelCapture(): Promise<void>;
  setSharing(sharing: boolean): Promise<void>;
  copyCode(code: string): Promise<void>;
  copyGroupInvite(invite: string): Promise<void>;
  checkUpdates(): Promise<void>;
  downloadUpdate(): Promise<void>;
  getUpdateState(): Promise<UpdateState>;
  exportDiagnostics(report: unknown): Promise<void>;
  /**
   * Build the report shown for consent: sanitized logs plus, when given, the
   * same diagnostics input as `exportDiagnostics`. Nothing is sent yet.
   */
  previewBugReport(diagnostics: unknown): Promise<{ id: string; json: string }>;
  /** Send the previewed draft, with the typed description, to the signaling service. */
  sendBugReport(id: string, description: string): Promise<BugReportResult>;
  installUpdate(): Promise<void>;
  onUpdate(callback: (state: UpdateState) => void): () => void;
}
