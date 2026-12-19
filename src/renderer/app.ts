import type {
  AppConfig,
  CaptureSource,
  DiscorjaAPI,
  UpdateState,
  RoomState,
  MultiRoomState,
} from '../shared/protocol';
import { errorFields } from '../shared/logs';
import { SignalConnection } from './transport/signal';
import { initializeBackgroundEffect } from './ui/media/background-effect';
import { RoomPeers } from './media/rtc';
import { type FilteredAudioPipeline } from './media/audio-capture';
import { createPreferenceStore } from './state/preference-store';
import { type AppPage } from './views/design';
import { Sidebar } from './views/sidebar';
import { type AppModal } from './views/modals';
import { type SettingsSection } from './views/settings-view';
import { createAppSettingsController } from './features/settings/app-controller';
import { liveAudioTracks as liveAudio, stopTracks } from './features/capture';
import { createAppCaptureController } from './features/capture/app-controller';
import { createFilteredAudioStopper } from './features/capture/pipeline-controller';
import {
  clearPendingRoom as clearPending,
  getPendingRoomKind,
  hasPendingRoom,
  setPendingRoom,
} from './features/session/room-state/pending-room';
import { createNotifier } from './ui/feedback/notifications';
import { syncRoomMembers, createRoomMemberState } from './features/session';
import { createAppRoomTransport } from './features/session/connection/app-room-transport';
import { createSessionTerminationController } from './features/session/lifecycle/termination-controller';
import { createAutoRejoin } from './features/session/lifecycle/auto-rejoin';
import { createQualityLog } from './features/quality/quality-log';
import { createApplicationMessages } from './features/session/messaging/application-messages';
import { createApplicationPeerRuntime } from './features/session/peers/application-peer-runtime';
import { createConnectionController } from './features/session/connection/connection-controller';
import { saveLastRoomCode } from './features/session/last-room-code';
import { createAppSnapshotController } from './features/session/room-state/app-snapshot-controller';
import { createApplicationViewBindings } from './ui/application/application-view-bindings';
import { startApplicationRuntime } from './ui/application/application-runtime';
import { createAppMedia } from './ui/application/app-media';
import {
  bindRendererErrorLogging,
  createRendererLogger,
} from './ui/feedback/renderer-logging';
import { createInterfaceActions } from './ui/actions/interface-actions';
import { bindAppActionRouter } from './ui/application/app-action-bindings';
import { bindBugReportFields, createBugReport } from './features/bug-report';
import { BugReportModal } from './views/bug-report';
import { bindApplicationInputEvents } from './ui/application/application-input-bindings';
import type { ProfileCameraState } from './features/profile/profile-camera';
import {
  bindParticipantPhotoPreview,
  closeParticipantPhoto,
} from './ui/application/participant-photo-preview';
import { createRoomSwitchActions } from './ui/actions/room-switch';
import { compactProfileAvatar } from './features/profile/profile-avatar';
import { CHANGELOG, type ChangelogEntry } from './features/whats-new/changelog';
import { decideWhatsNew, entriesSince } from './features/whats-new/whats-new';
import { bindExtraActions } from './ui/application/extra-actions';
import { createAvatarCache } from './features/profile/avatar-cache';
import { createGroupsFeature } from './features/groups/groups-feature';
import { createHotkeyRunner, createHotkeySettings } from './features/hotkeys';
import { HotkeySettingsPanel } from './views/hotkeys-settings';
import {
  createRoomSoundTracker,
  createSoundPlayer,
  normalizeSoundPreferences,
  SOUND_CATEGORIES,
  type RoomSoundSnapshot,
  type SoundCategory,
} from './features/sounds';
import { SoundSettingsPanel } from './views/sound-settings';
import { isHotkeyAction } from '../shared/hotkeys';
import {
  AddGroupModal,
  GroupHome,
  LeaveGroupModal,
  groupInitials,
} from './views/groups';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { createAimSounds, createAimTrainer } from './features/aim-trainer';
import { AIM_TRAINER_CLASSES, AimTrainerView } from './views/aim-trainer';
import { createRoomBoard } from './features/room-board';
import { ROOM_BOARD_CLASSES, RoomBoardView } from './views/room-board';
import type { RoomParticipant } from '../shared/protocol';
import { MAX_LOCAL_GROUPS } from '../shared/groups';
import { DISPLAY_NAME_MAX } from '../shared/validation';
import { type StreamPreferences, type PeerMetrics } from '../shared/quality';

declare global {
  interface Window {
    discorja?: DiscorjaAPI;
  }
}

const api = window.discorja;
const root = document.querySelector<HTMLDivElement>('#app')!;
if (api?.framelessWindow) {
  document.body.classList.add('frameless-window');
  document
    .querySelector<HTMLElement>('#window-chrome')
    ?.addEventListener('click', (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const control = target.closest<HTMLButtonElement>(
        '[data-window-control]',
      );
      if (!control || control.disabled) return;
      if (control.dataset.windowControl === 'minimize')
        void api.minimizeWindow();
      else if (control.dataset.windowControl === 'maximize')
        void api.toggleMaximizeWindow();
      else if (control.dataset.windowControl === 'close')
        void api.closeWindow();
    });
}
bindParticipantPhotoPreview(root);
initializeBackgroundEffect();
const announcements = document.createElement('div');
announcements.id = 'session-announcement';
announcements.className = 'sr-only';
announcements.setAttribute('role', 'status');
announcements.setAttribute('aria-live', 'polite');
announcements.setAttribute('aria-atomic', 'true');
document.body.append(announcements);
let sessionEpoch = 0;
let persistentStorage: Storage | undefined;
try {
  persistentStorage = localStorage;
} catch {
  /* The interface still works without browser storage. */
}
const preferenceStore = createPreferenceStore(persistentStorage);
let soundPreferences = normalizeSoundPreferences(
  preferenceStore.soundPreferences(),
);
const soundPlayer = createSoundPlayer({ preferences: () => soundPreferences });
const roomSounds = createRoomSoundTracker((cue) => soundPlayer.play(cue));
/** Everything a full-window layer makes inert; the window controls stay usable. */
const appLayers = (layerClass: string) =>
  Array.from(document.body.children).filter(
    (element): element is HTMLElement =>
      element instanceof HTMLElement &&
      element.id !== 'window-chrome' &&
      !element.classList.contains(layerClass),
  );
const aimSounds = createAimSounds({ preferences: () => soundPreferences });
const aimTrainer = createAimTrainer({
  host: document.body,
  background: () => appLayers('aim-trainer'),
  mountView: (element) => {
    const viewRoot = createRoot(element);
    return {
      // Synchronous, so the trainer can focus the buttons it just drew.
      render: (state) =>
        flushSync(() => viewRoot.render(createElement(AimTrainerView, state))),
      unmount: () => viewRoot.unmount(),
    };
  },
  classes: AIM_TRAINER_CLASSES,
  loadBest: () => preferenceStore.aimBest(),
  saveBest: (score) => preferenceStore.saveAimBest(score),
  reducedMotion: () =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  sound: (sound, combo) => aimSounds.play(sound, combo),
});
const roomBoard = createRoomBoard({
  host: document.body,
  background: () => appLayers('room-board'),
  mountView: (element) => {
    const viewRoot = createRoot(element);
    return {
      render: (state) =>
        flushSync(() => viewRoot.render(createElement(RoomBoardView, state))),
      unmount: () => viewRoot.unmount(),
    };
  },
  classes: ROOM_BOARD_CLASSES,
  send: (message) => send(message),
  notify: (text) => notify(text, 'error'),
  sound: (kind) => aimSounds.play(kind),
  reducedMotion: () =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches,
});
const recordLog = createRendererLogger(api, () => sessionEpoch);
/** Periodic stream quality, numbers only, for the exported report. */
const qualityLog = createQualityLog(({ role, ...details }) =>
  recordLog('stream.quality', { role, ...details }),
);
bindRendererErrorLogging(recordLog);
let nativeForeground = !api;
let config: AppConfig = {
  signalingUrl: 'ws://127.0.0.1:8787',
  iceServers: [],
  version: 'prévia',
  updatesConfigured: false,
  systemAudioSupported: false,
};
let loaded = !api;
let displayName = preferenceStore.displayName();
let profilePhoto = preferenceStore.profilePhoto();
// Profile changes stay here until saved; leaving Configurações drops them.
let profileDraft: { name: string; photo: string } | null = null;
const currentProfileDraft = () =>
  profileDraft ?? { name: displayName, photo: profilePhoto };
let afterRender: () => void = () => undefined;
let profileCamera: () => ProfileCameraState = () => ({
  active: false,
  starting: false,
  processing: false,
  status: '',
});
const avatarCache = createAvatarCache({
  request: (peerId, avatarId) => {
    send({ type: 'get-avatar', peerId, avatarId });
  },
  onChange: () => render(),
  reducedMotion: () => matchMedia('(prefers-reduced-motion: reduce)').matches,
});
/** Protocol 4 carries the image inline; protocol 5 only its hash. */
const resolveAvatar = (person: RoomParticipant): string | undefined =>
  person.avatar ??
  (person.avatarId
    ? avatarCache.urlFor(person.peerId, person.avatarId)
    : undefined);
let joinCode = '';
let settingUrl = config.signalingUrl;
let activePage: AppPage = 'home';
let previousPage: AppPage = 'home';
let settingsSection: SettingsSection = 'transmissao';
let sidebarCollapsed = preferenceStore.sidebarCollapsed();
let testingConnection = false;
let connectionCheck = '';
let filteredAudioPipeline: FilteredAudioPipeline | null = null;
let removeFilteredAudioErrorListener: (() => void) | null = null;
preferenceStore.clearObsoletePreferences();
let modal: AppModal = null;
let switchTarget: {
  kind: 'create' | 'join';
  code?: string;
} | null = null;

let requestRoomSwitch: (target: NonNullable<typeof switchTarget>) => void;
let confirmRoomSwitch: () => Promise<void>;
let updateDismissed = false;
let updatePrompted = false;
// Renders may run before the groups feature is created further below.
let groupsReady = false;
/** The one popover menu open at a time: the profile or the group options. */
let openMenu: 'profile' | 'group' | null = null;
let whatsNewChecked = false;
let whatsNewPending = false;
let whatsNewEntries: ChangelogEntry[] = [];
let resumeToken = '';
let signalRecovering = false;
let resumeTimer: ReturnType<typeof setTimeout> | undefined;
let resumeDeadline: ReturnType<typeof setTimeout> | undefined;
let returnFocusAction = 'settings';
let busy: 'room' | 'sources' | 'capture' | 'settings' | null = null;
let notice: { text: string; kind: 'error' | 'info' | 'success' } | null = null;
let toastTimer: ReturnType<typeof setTimeout> | undefined;
let update: UpdateState = { status: 'disabled' };
let socket: SignalConnection | null = null;
let peers: RoomPeers | null = null;
let captureEpoch = 0;
let remoteTimer: ReturnType<typeof setTimeout> | undefined;
let room: {
  role: 'host' | 'viewer';
  code: string;
  selfId: string;
  hostId?: string;
  hostName: string;
  maxViewers: number;
} | null = null;
const viewers = new Map<
  string,
  { name: string; connected: boolean; failed: boolean; reconnecting: boolean }
>();
let preferences: StreamPreferences = preferenceStore.streamPreferences();
let pendingPreferences: StreamPreferences | null = null;
let applyingPreferences = false;
let qualityEpoch = 0;
let qualityStatus = '';
let latestMetrics: PeerMetrics[] = [];
let metricsStartedAt = 0;
let connectionReconnecting = false;
let deferredRender = false;
let sources: CaptureSource[] = [];
let sourcePage: 'screen' | 'window' = 'screen';
let selectedSource = '';
let sharedSourceName = '';
let localStream: MediaStream | null = null;
let remoteStream: MediaStream | null = null;
let sharing = false;
let remoteSharing = false;
let connectionIssue = '';
let roomState: RoomState | null = null;
let localPublicationId = '';
let publicationConfirmed = false;
const isLocalSharing = () => sharing || !!localStream || !!localPublicationId;
const multiState = (): MultiRoomState | null =>
  roomState && roomState.protocol >= 3 ? (roomState as MultiRoomState) : null;
const { publicationWatcher, createPeers, clearWatchMedia, createWatchPeers } =
  createApplicationPeerRuntime({
    getIceServers: () => config.iceServers,
    getPreferences: () => preferences,
    getSessionEpoch: () => sessionEpoch,
    getMultiState: multiState,
    isRecovering: () => signalRecovering,
    send,
    getRemoteStream: () => remoteStream,
    setRemoteStream: (stream) => {
      remoteStream = stream;
    },
    setReceiveMuted: (muted) => {
      receiveMuted = muted;
    },
    setRemoteSharing: (value) => {
      remoteSharing = value;
    },
    setConnectionReconnecting: (value) => {
      connectionReconnecting = value;
    },
    setConnectionIssue: (value) => {
      connectionIssue = value;
    },
    clearRemoteTimer: () => clearTimeout(remoteTimer),
    waitForVideo,
    render,
    logFailure: (details) => recordLog('rtc.failed', details),
    patchMetrics: () => patchMetrics(),
    getCurrent: () => peers,
    setCurrent: (value) => {
      peers = value;
    },
    getPublicationId: () => localPublicationId,
    getRoomRole: () => room?.role,
    getRemoteSharing: () => remoteSharing,
    getViewers: () => viewers,
    setMetrics: (value) => {
      latestMetrics = value;
      qualityLog.observe(value, Date.now());
    },
  });
const roomTransport = createAppRoomTransport({
  getSocket: () => socket,
  getRoom: () => room,
  getWatcher: () => publicationWatcher,
  getRemoteSharing: () => remoteSharing,
  getRemoteStream: () => remoteStream,
  getRemoteTimer: () => remoteTimer,
  setRemoteTimer: (value) => {
    remoteTimer = value;
  },
  setConnectionIssue: (value) => {
    connectionIssue = value;
  },
  sendFailure: () =>
    leaveRoom(
      'A conexão com o servidor foi perdida. A transmissão foi encerrada.',
      'error',
      false,
    ),
  isRecovering: () => signalRecovering,
  render,
});
({ requestRoomSwitch, confirmRoomSwitch } = createRoomSwitchActions({
  isBusy: () => !!busy,
  isApplyingPreferences: () => applyingPreferences,
  isRecovering: () => signalRecovering,
  getDisplayName: () => displayName,
  getCurrentRoomCode: () => room?.code,
  getSwitchTarget: () => switchTarget,
  setSwitchTarget: (value) => {
    switchTarget = value;
  },
  setJoinCode: (value) => {
    joinCode = value;
  },
  setModal: (value) => {
    modal = value;
  },
  setActivePage: (value) => {
    activePage = value;
  },
  render,
  notify: (message) => notify(message),
  leaveRoom: () => {
    autoRejoin.cancel();
    leaveRoom();
  },
  connectRoom: (kind) => {
    autoRejoin.cancel();
    return connectRoom(kind);
  },
}));
function refreshAudioPublication(): void {
  if (multiState() && isLocalSharing() && localPublicationId)
    send({
      type: 'publish-state',
      publicationId: localPublicationId,
      sharing: true,
      audio: liveAudio(localStream).length > 0,
    });
}

let includeSystemAudio = false;
let excludeDiscordAudio = false;
let receiveMuted = true;
let receiveVolume = 1;
const appMedia = createAppMedia({
  root,
  getLocalStream: () => localStream,
  getRemoteStream: () => remoteStream,
  getActivePage: () => activePage,
  getNativeForeground: () => nativeForeground,
  hasDesktopApi: !!api,
  getMultiRoom: () => !!multiState(),
  getWatching: () => !!publicationWatcher.watching,
  getRoomRole: () => room?.role,
  getSharing: isLocalSharing,
  getReceiveMuted: () => receiveMuted,
  getReceiveVolume: () => receiveVolume,
  getFilteredAudioAvailable: () => !!filteredAudioPipeline,
});
const { syncPreviews, updatePlayback, sendAudioState, receiveAudioState } =
  appMedia;

const stopFilteredAudioPipeline = createFilteredAudioStopper({
  api,
  getPipeline: () => filteredAudioPipeline,
  setPipeline: (value) => {
    filteredAudioPipeline = value;
  },
  getRemoveErrorListener: () => removeFilteredAudioErrorListener,
  setRemoveErrorListener: (value) => {
    removeFilteredAudioErrorListener = value;
  },
});
const notify = createNotifier({
  getTimer: () => toastTimer,
  setTimer: (value) => {
    toastTimer = value;
  },
  setNotice: (value) => {
    notice = value;
  },
  render,
});

let stopCaptureSession: (announce?: boolean) => void = () => undefined;
const { stopSharing, leaveRoom } = createSessionTerminationController(
  () => ({
    room,
    ownerId: roomState?.ownerId,
  }),
  {
    stopSharing: (announce) => stopCaptureSession(announce),
    logLeft: (reason) => recordLog('room.left', { reason }),
    clearSessionTimers: () => {
      clearTimeout(toastTimer);
      clearTimeout(resumeTimer);
      clearTimeout(resumeDeadline);
    },
    clearResumeState: () => {
      resumeToken = '';
      signalRecovering = false;
    },
    sendRoomClose: (type) => socket?.send({ type }),
    advanceSession: () => {
      sessionEpoch++;
    },
    clearPending,
    clearRemoteTimer: () => clearTimeout(remoteTimer),
    clearWatchMedia,
    resetWatchSelection: () => {
      publicationWatcher.setWatching(null);
      publicationWatcher.clearWatchRequest();
    },
    disposePeers: () => {
      peers?.dispose();
      peers = null;
    },
    disconnectSocket: () => {
      socket?.disconnect();
      socket = null;
    },
    stopRemoteMedia: () => {
      stopTracks(remoteStream);
      remoteStream = null;
    },
    resetRoomState: (nextNotice) => {
      closeParticipantPhoto();
      avatarCache.clear();
      room = null;
      activePage = 'home';
      roomState = null;
      receiveMuted = true;
      viewers.clear();
      remoteSharing = false;
      connectionIssue = '';
      connectionReconnecting = false;
      busy = null;
      modal = null;
      notice = nextNotice;
    },
    render,
  },
);

function send(message: Parameters<SignalConnection['send']>[0]): boolean {
  return roomTransport.send(message);
}

function waitForVideo(): void {
  roomTransport.waitForVideo();
}

const { applyRoomState } = createAppSnapshotController({
  getMultiContext: () => ({
    roomCode: room?.code,
    selfId: room?.selfId,
    pendingKind: getPendingRoomKind(),
    signalRecovering,
    localPublicationId,
    publicationConfirmed,
    sharing: isLocalSharing(),
    hasLocalStream: !!localStream,
    watchRequest: publicationWatcher.watchRequest,
    watching: publicationWatcher.watching,
    hasPeers: !!peers,
    connectedSubscribers: peers?.connectedPeers() ?? new Set(),
    watchHealthy:
      !!remoteStream &&
      (publicationWatcher.watchPeers?.connectedPeers().size ?? 0) > 0,
  }),
  getLegacyContext: () => ({
    roomCode: room?.code,
    selfId: room?.selfId,
    pendingKind: getPendingRoomKind(),
    signalRecovering,
    previousPublisherId: roomState?.publisherId,
    hasPeers: !!peers,
    sharing: isLocalSharing(),
    hasLocalStream: !!localStream,
    remoteSharing,
  }),
  activateRoom: () => socket?.setRoomActive(true),
  finishInitialConnection: () => {
    clearPending();
    busy = null;
  },
  finishRecovery: () => {
    clearTimeout(resumeTimer);
    clearTimeout(resumeDeadline);
    signalRecovering = false;
    connectionReconnecting = false;
  },
  saveMultiSnapshot: (snapshot, nextRoom) => {
    roomState = snapshot;
    resumeToken = snapshot.resumeToken;
    room = nextRoom;
    saveLastRoomCode(nextRoom.code);
    // Joining an older room drops a GIF avatar; send its JPEG version instead.
    const self = snapshot.participants.find(
      (person) => person.peerId === snapshot.selfId,
    );
    if (
      snapshot.reason === 'joined' &&
      snapshot.protocol === 4 &&
      profilePhoto &&
      !self?.avatar
    )
      updateRoomProfile(displayName, profilePhoto);
  },
  confirmPublication: () => {
    publicationConfirmed = true;
  },
  stopUnconfirmedPublication: () => {
    stopSharing(false);
    notice = {
      text: 'Sua transmissão foi encerrada. As outras telas continuam na sala.',
      kind: 'info',
    };
  },
  syncSubscribers: (members) =>
    syncRoomMembers(members, viewers, (id) => peers?.remove(id)),
  createPeers,
  offerSubscriber: (id) => {
    if (localStream) void peers?.offer(id, localStream);
  },
  setWatching: (selected) => publicationWatcher.setWatching(selected),
  clearWatchMedia,
  clearWatchRequest: () => publicationWatcher.clearWatchRequest(),
  createWatchPeers,
  requestPublication: (publicationId, requestId) =>
    send({ type: 'watch-publication', publicationId, requestId }),
  resetChangedPublisher: () => {
    stopSharing(false);
    peers?.dispose();
    peers = null;
    stopTracks(remoteStream);
    remoteStream = null;
    receiveMuted = true;
    latestMetrics = [];
    qualityLog.flush(Date.now());
    clearTimeout(remoteTimer);
  },
  saveLegacySnapshot: (snapshot, nextRoom) => {
    resumeToken = snapshot.resumeToken;
    roomState = snapshot;
    room = nextRoom;
    saveLastRoomCode(nextRoom.code);
  },
  syncViewers: (members) =>
    syncRoomMembers(members, viewers, (id) => peers?.remove(id)),
  sendHostState: (value) => send({ type: 'host-state', sharing: value }),
  offerViewer: (peerId) => {
    if (localStream) void peers?.offer(peerId, localStream);
  },
  setRemoteSharing: (value) => {
    remoteSharing = value;
  },
  stopRemotePlayback: () => {
    peers?.clear();
    stopTracks(remoteStream);
    remoteStream = null;
    latestMetrics = [];
    qualityLog.flush(Date.now());
    metricsStartedAt = 0;
    clearTimeout(remoteTimer);
  },
  startRemotePlayback: () => {
    metricsStartedAt = Date.now();
    waitForVideo();
  },
  notifyRecovered: () =>
    notify('Conexão com a sala recuperada.', 'success', true),
  render,
});

const onMessage = createApplicationMessages({
  getState: () => ({
    room,
    signalRecovering,
    sharing: isLocalSharing(),
    hasLocalStream: !!localStream,
    pendingKind: getPendingRoomKind(),
    displayName,
    viewers,
    remoteStream,
    connectionIssue,
    connectionReconnecting,
    latestMetrics,
    metricsStartedAt,
    multiRoom: !!multiState(),
    hasPendingRequest: hasPendingRoom(),
    hasRoom: !!room,
    localPublicationId,
    watchRequest: publicationWatcher.watchRequest,
    watching: publicationWatcher.watching,
    peers,
    watchPeers: publicationWatcher.watchPeers,
    remoteSharing,
    resumeToken,
  }),
  updateState: (patch) => {
    if (patch.room !== undefined) {
      room = patch.room;
      if (patch.room) saveLastRoomCode(patch.room.code);
    }
    if (patch.signalRecovering !== undefined)
      signalRecovering = patch.signalRecovering;
    if (patch.remoteStream !== undefined) remoteStream = patch.remoteStream;
    if (patch.connectionIssue !== undefined)
      connectionIssue = patch.connectionIssue;
    if (patch.connectionReconnecting !== undefined)
      connectionReconnecting = patch.connectionReconnecting;
    if (patch.latestMetrics !== undefined) latestMetrics = patch.latestMetrics;
    if (patch.metricsStartedAt !== undefined)
      metricsStartedAt = patch.metricsStartedAt;
    if (patch.remoteSharing !== undefined) remoteSharing = patch.remoteSharing;
    if (patch.resumeToken !== undefined) resumeToken = patch.resumeToken;
  },
  effects: {
    activateRoom: () => socket?.setRoomActive(true),
    clearResumeTimers: () => {
      clearTimeout(resumeTimer);
      clearTimeout(resumeDeadline);
    },
    clearPending,
    createPeers,
    clearViewers: () => viewers.clear(),
    addViewer: (viewer) => {
      viewers.set(viewer.peerId, createRoomMemberState(viewer.name));
    },
    offerViewer: (peerId) => {
      if (localStream) void peers?.offer(peerId, localStream);
    },
    sendHostState: (value) => send({ type: 'host-state', sharing: value }),
    waitForVideo,
    notifyRecovered: () =>
      notify('Conexão com a sala recuperada.', 'success', true),
    render,
    setReady: () => {
      busy = null;
    },
    removePeer: (peerId) => peers?.remove(peerId),
    log: recordLog,
    leaveRoom: (text, kind, tellServer) =>
      leaveLostRoom(text, kind, tellServer),
    stopSharing,
    clearWatchMedia,
    clearWatchSelection: () => {
      publicationWatcher.setWatching(null);
      publicationWatcher.clearWatchRequest();
    },
    notifyError: (text, kind) => notify(text, kind),
    applyRoomState,
    stopRemotePlayback: (stream) => {
      latestMetrics = [];
      qualityLog.flush(Date.now());
      metricsStartedAt = 0;
      clearTimeout(remoteTimer);
      peers?.clear();
      stopTracks(stream);
    },
  },
});
/** Group of the room this person created, to recreate it there. */
let createdGroupKey: string | undefined;

/**
 * Leaves the room as before; when the link was being recovered (resume
 * refused or past its deadline), also starts entering the same room again.
 */
function leaveLostRoom(
  text: string,
  kind: 'error' | 'info',
  tellServer: false,
): void {
  const lost =
    signalRecovering && room
      ? {
          role: room.role,
          code: room.code,
          ...(room.role === 'host' && createdGroupKey
            ? { groupKey: createdGroupKey }
            : {}),
        }
      : null;
  leaveRoom(text, kind, tellServer);
  if (lost) autoRejoin.start(lost);
}

const autoRejoin = createAutoRejoin({
  rejoin: async (lost) => {
    if (lost.role === 'viewer') {
      joinCode = lost.code;
      await connectRoom('join');
    } else await connectRoom('create', lost.code, lost.groupKey);
    // The room is confirmed by a later server message, not by connectRoom.
    const deadline = Date.now() + 15_000;
    while (busy === 'room' && Date.now() < deadline)
      await new Promise((resolve) => setTimeout(resolve, 250));
  },
  inRoom: () => !!room,
  busy: () => busy === 'room',
  notify: (message, kind) => notify(message, kind),
  log: (event, details) => recordLog(event, details),
});

const { connectRoom } = createConnectionController({
  getState: () => ({
    api,
    loaded,
    busy: !!busy,
    hasRoom: !!room,
    displayName,
    profilePhoto,
    joinCode,
    signalingUrl: config.signalingUrl,
    sessionEpoch,
    resumeToken,
    signalRecovering,
    roomProtocol: roomState?.protocol,
  }),
  setSocket: (connection) => {
    socket = connection;
  },
  setPending: setPendingRoom,
  setBusy: (value) => {
    busy = value;
  },
  setActivePage: (value) => {
    activePage = value;
  },
  setNotice: (value) => {
    notice = value;
  },
  saveDisplayName: (value) => preferenceStore.saveDisplayName(value),
  beginSession: () => ++sessionEpoch,
  isCurrentSession: (epoch) => epoch === sessionEpoch,
  onMessage: (message) => {
    // Avatars and the room board are side channels; room logic never sees them.
    if (message.type === 'participant-avatar')
      void avatarCache.receive(message);
    else if (message.type === 'board-state' || message.type === 'board-pixels')
      roomBoard.receive(message);
    else if (
      message.type === 'error' &&
      roomBoard.handleError(message.code, message.message)
    )
      return;
    else {
      onMessage(message);
      if (message.type === 'room-state' && message.reason === 'resumed')
        roomBoard.resumed();
    }
  },
  recordLog,
  render,
  notify,
  leaveRoom: (message, kind, tellServer) =>
    leaveLostRoom(message, kind, tellServer),
  disconnectCurrentSocket: () => socket?.disconnect(),
  stopPeers: () => {
    peers?.dispose();
    peers = null;
  },
  clearWatchMedia,
  stopRemoteMedia: () => {
    stopTracks(remoteStream);
    remoteStream = null;
  },
  clearMetrics: () => {
    latestMetrics = [];
    qualityLog.flush(Date.now());
  },
  setConnectionReconnecting: (value) => {
    connectionReconnecting = value;
  },
  setRecovering: (value) => {
    signalRecovering = value;
  },
  setResumeTimer: (timer) => {
    resumeTimer = timer;
  },
  setResumeDeadline: (timer) => {
    resumeDeadline = timer;
  },
  focusDisplayName: () =>
    (
      document.querySelector<HTMLInputElement>('#profile-name') ??
      document.querySelector<HTMLInputElement>('#display-name')
    )?.focus(),
  focusJoinCode: () =>
    document.querySelector<HTMLInputElement>('#room-code')?.focus(),
  focusCreateCode: () =>
    document.querySelector<HTMLInputElement>('#create-room-code')?.focus(),
});

const captureActions = createAppCaptureController({
  getState: () => ({
    api,
    role: room?.role,
    sharing: isLocalSharing(),
    busy,
    applyingPreferences,
    pendingPreferences,
    qualityStatus,
    sessionEpoch,
    captureEpoch,
    qualityEpoch,
    modal,
    returnFocusAction,
    sources,
    sourcePage,
    selectedSource,
    preferences,
    captureSystemAudio: includeSystemAudio,
    excludeAppAudio: excludeDiscordAudio,
    config,
    multiRoom: !!multiState(),
    publicationCount: multiState()?.publications.length ?? 0,
    maxPublishers: multiState()?.maxPublishers ?? 0,
    localStream,
    filteredAudioPipeline,
    peers,
    viewers,
    receiveMuted,
    metricsStartedAt,
    latestMetrics,
    sharedSourceName,
    connectionIssue,
    localPublicationId,
    publicationConfirmed,
    removeRuntimeErrorListener: removeFilteredAudioErrorListener,
  }),
  setters: {
    busy: (value) => (busy = value),
    applyingPreferences: (value) => (applyingPreferences = value),
    pendingPreferences: (value) => (pendingPreferences = value),
    qualityStatus: (value) => (qualityStatus = value),
    captureEpoch: (value) => (captureEpoch = value),
    qualityEpoch: (value) => (qualityEpoch = value),
    modal: (value) => (modal = value),
    returnFocusAction: (value) => (returnFocusAction = value),
    sources: (value) => (sources = value),
    sourcePage: (value) => (sourcePage = value),
    selectedSource: (value) => (selectedSource = value),
    captureSystemAudio: (value) => (includeSystemAudio = value),
    excludeAppAudio: (value) => (excludeDiscordAudio = value),
    localStream: (value) => (localStream = value),
    filteredAudioPipeline: (value) => (filteredAudioPipeline = value),
    receiveMuted: (value) => (receiveMuted = value),
    metricsStartedAt: (value) => (metricsStartedAt = value),
    latestMetrics: (value) => (latestMetrics = value),
    sharedSourceName: (value) => (sharedSourceName = value),
    connectionIssue: (value) => (connectionIssue = value),
    localPublicationId: (value) => (localPublicationId = value),
    publicationConfirmed: (value) => (publicationConfirmed = value),
    removeRuntimeErrorListener: (value) =>
      (removeFilteredAudioErrorListener = value),
  },
  effects: {
    render,
    notify,
    send,
    updatePlayback,
    stopFilteredAudioPipeline,
    refreshAudioPublication,
    recordCaptureFailure: (error) =>
      recordLog('capture.failed', errorFields(error)),
    clearNotice: () => {
      notice = null;
    },
  },
});
const {
  openSources,
  cancelSources,
  startSharing,
  stopSharing: stopCaptureAction,
} = captureActions;
stopCaptureSession = stopCaptureAction;

const settingsController = createAppSettingsController({
  getState: () => ({
    api,
    busy: !!busy,
    inRoom: !!room,
    settingUrl,
    role: room?.role,
    preferences,
    applying: applyingPreferences,
    sessionEpoch,
    captureEpoch,
    qualityEpoch,
    localStream,
    peers,
  }),
  setters: {
    busy: (value) => (busy = value ? 'settings' : null),
    config: (value) => (config = value),
    settingUrl: (value) => (settingUrl = value),
    closeModal: () => (modal = null),
    qualityEpoch: (value) => (qualityEpoch = value),
    preferences: (value) => (preferences = value),
    savePreferences: (value) => preferenceStore.saveStreamPreferences(value),
    pendingPreferences: (value) => (pendingPreferences = value),
    applying: (value) => (applyingPreferences = value),
    status: (value) => (qualityStatus = value),
  },
  document,
  root,
  render,
  notify,
});
const { saveSettings, applyPreferences, readQualityControls } =
  settingsController;

const hotkeySettings = createHotkeySettings({
  api,
  notify,
  render,
  systemAudioSupported: () => config.systemAudioSupported,
  focus: (selector) =>
    requestAnimationFrame(() =>
      root.querySelector<HTMLElement>(selector)?.focus(),
    ),
});
const hotkeyRunner = createHotkeyRunner({
  api,
  readiness: () =>
    !room
      ? 'no-room'
      : room.role !== 'host'
        ? 'not-host'
        : busy || applyingPreferences
          ? 'busy'
          : 'ready',
  isSharing: isLocalSharing,
  systemAudioSupported: () => config.systemAudioSupported,
  sharingAudio: () => liveAudio(localStream).length > 0,
  shareOptions: () => hotkeySettings.view().settings.share,
  prepareSource: (source, audio) => {
    if (modal === 'sources') modal = null;
    sources = [source];
    sourcePage = 'screen';
    selectedSource = source.id;
    includeSystemAudio = audio.system;
    excludeDiscordAudio = audio.excludeDiscord;
  },
  startSharing,
  stopSharing: () => stopCaptureAction(),
  notify,
});
api?.onHotkey((action) => void hotkeyRunner.run(action));
void hotkeySettings.load();
root.addEventListener('focusin', (event) => {
  if ((event.target as Element | null)?.id === 'hotkey-share-screen')
    void hotkeySettings.refreshScreens();
});
root.addEventListener('change', (event) => {
  const target = event.target;
  if (
    target instanceof HTMLSelectElement &&
    target.id === 'hotkey-share-screen'
  )
    hotkeySettings.setScreen(target.value);
  if (!(target instanceof HTMLInputElement)) return;
  if (target.name === 'hotkey-share-audio' && target.checked)
    hotkeySettings.setAudio(target.value);
  if (target.id === 'hotkeys-enabled')
    hotkeySettings.setEnabled(target.checked);
  if (target.id === 'sound-enabled')
    updateSoundPreferences({ enabled: target.checked });
  const category = SOUND_CATEGORIES.find(
    (item) => target.id === `sound-category-${item}`,
  );
  if (category)
    updateSoundPreferences({ category: [category, target.checked] });
});
root.addEventListener('input', (event) => {
  const target = event.target;
  if (target instanceof HTMLInputElement && target.id === 'sound-volume')
    updateSoundPreferences({ volume: Number(target.value) });
});

const appViewController = createApplicationViewBindings({
  root,
  announcements,
  getState: () => ({
    preferences,
    pendingPreferences,
    applyingPreferences,
    sharing: isLocalSharing(),
    qualityStatus,
    room,
    roomState,
    multi: multiState(),
    resolveAvatar,
    viewers,
    watchingPublisherId: publicationWatcher.watching?.publisherId,
    watchingRemote: !!publicationWatcher.watching,
    remoteStream,
    localStream,
    sharedSourceName,
    remoteSharing,
    busy,
    connectionIssue,
    connectionReconnecting,
    signalRecovering,
    metrics: latestMetrics,
    incomingMetrics: publicationWatcher.incomingMetrics,
    metricsStartedAt,
    incomingMetricsStartedAt: publicationWatcher.incomingMetricsStartedAt,
    update,
    config,
    serverUrl: settingUrl,
    apiAvailable: !!api,
    loaded,
    testingConnection,
    connectionCheck,
    displayName,
    profilePhoto,
    profileDraft: currentProfileDraft(),
    profileCamera: profileCamera(),
    modal,
    isRoomOwner: roomState?.ownerId === room?.selfId,
    sources,
    selectedSource,
    sourcePage,
    page: activePage,
    previousPage,
    settingsSection,
    settingsDirty: profileDirty() || serverDirty(),
    notice,
    updateDismissed,
    updatePrompted,
    whatsNewPending,
    whatsNew: whatsNewEntries,
    includeSystemAudio,
    excludeDiscordAudio,
    returnFocusAction,
  }),
  sendAudioState,
  receiveAudioState,
  setModal: (value) => {
    modal = value;
  },
  setUpdatePrompted: (value) => {
    updatePrompted = value;
  },
  setWhatsNewShown: () => {
    whatsNewPending = false;
    preferenceStore.saveLastSeenVersion(config.version);
  },
  setDeferredRender: (value) => {
    deferredRender = value;
  },
  renderHome: () =>
    groupsReady
      ? createElement(GroupHome, {
          view: {
            ...groups.view(),
            enabled: !!api && loaded && !busy,
            displayName,
            currentRoomCode: room?.code ?? null,
            menuOpen: openMenu === 'group',
          },
        })
      : null,
  renderSidebar: () => {
    const view = groupsReady ? groups.view() : null;
    return createElement(Sidebar, {
      page: activePage === 'room' && !room ? 'home' : activePage,
      hasRoom: !!room,
      groups: (view?.groups ?? []).map((group) => ({
        secret: group.secret,
        name: group.name,
        initials: groupInitials(group.name),
        selected: group.secret === view?.selected?.secret,
        live: !!view?.liveGroups.includes(group.secret),
      })),
      canAddGroup: !!view && view.groups.length < MAX_LOCAL_GROUPS,
      displayName,
      profilePhoto,
      version: config.version,
      profileMenuOpen: openMenu === 'profile',
    });
  },
  renderFeatureModal: (value) => {
    if (value === 'bug-report')
      return createElement(BugReportModal, { view: bugReport.view() });
    if (value === 'add-group') {
      const view = groups.view();
      return createElement(AddGroupModal, {
        view: {
          tab: view.addTab,
          draftName: view.draftName,
          draftInvite: view.draftInvite,
          enabled: !!api && loaded && !busy,
        },
      });
    }
    const leaving = value === 'leave-group' ? groups.view().leaving : null;
    return leaving ? createElement(LeaveGroupModal, { group: leaving }) : null;
  },
  renderHotkeysPanel: () =>
    createElement(HotkeySettingsPanel, { view: hotkeySettings.view() }),
  renderSoundsPanel: () =>
    createElement(SoundSettingsPanel, { preferences: soundPreferences }),
  updatePlayback,
  syncPreviews,
});
const patchMetrics = appViewController.patchMetrics;

const { toggleSidebar, testConnection } = createInterfaceActions({
  root,
  sidebarCollapsed: () => sidebarCollapsed,
  setSidebarCollapsed: (value) => {
    sidebarCollapsed = value;
  },
  saveSidebarCollapsed: (value) => preferenceStore.saveSidebarCollapsed(value),
  connection: () => ({
    api,
    settingUrl,
    busy: !!busy,
    inRoom: !!room,
    testing: testingConnection,
    setTesting: (value) => {
      testingConnection = value;
    },
    setConnectionCheck: (value) => {
      connectionCheck = value;
    },
    getSettingUrl: () => settingUrl,
    render,
    notify: (message, kind) => notify(message, kind),
  }),
});

/** Unsaved edits in Configurações › Perfil. */
function profileDirty(): boolean {
  return (
    !!profileDraft &&
    (profileDraft.name !== displayName || profileDraft.photo !== profilePhoto)
  );
}

/** A server address typed but not saved; it can only change outside a room. */
function serverDirty(): boolean {
  return !room && settingUrl.trim() !== config.signalingUrl;
}

function updateRoomProfile(name: string, photo: string): void {
  if (!room || (roomState?.protocol ?? 0) < 4) return;
  const epoch = sessionEpoch;
  void compactProfileAvatar(photo, roomState?.protocol).then((avatar) => {
    if (room && sessionEpoch === epoch)
      send({ type: 'update-profile', name, avatar });
  });
}

/** Decides once per run, after the real version is known, whether to show the notes. */
function checkWhatsNew(): void {
  if (whatsNewChecked || !loaded) return;
  whatsNewChecked = true;
  const lastSeen = preferenceStore.lastSeenVersion();
  const decision = decideWhatsNew({
    current: config.version,
    lastSeen,
    freshInstall: !lastSeen && !preferenceStore.displayName(),
  });
  if (decision === 'mark-seen')
    preferenceStore.saveLastSeenVersion(config.version);
  if (decision === 'show') {
    whatsNewEntries = entriesSince(CHANGELOG, config.version, lastSeen);
    whatsNewPending = whatsNewEntries.length > 0;
    if (!whatsNewPending) preferenceStore.saveLastSeenVersion(config.version);
  }
}

const groups = createGroupsFeature({
  storage: persistentStorage,
  getSignalingUrl: () => config.signalingUrl,
  getDisplayName: () => displayName,
  getProfilePhoto: () => profilePhoto,
  reducedMotion: () => matchMedia('(prefers-reduced-motion: reduce)').matches,
  render,
  notify: (message, kind) => notify(message, kind),
  copyInvite: async (invite) => {
    if (!api) throw new Error('Indisponível na prévia.');
    await api.copyGroupInvite(invite);
  },
  createRoom: (groupKey) => {
    if (room) {
      notify('Saia da sala atual antes de criar outra.', 'error');
      return;
    }
    autoRejoin.cancel();
    createdGroupKey = groupKey;
    void connectRoom('create', '', groupKey);
  },
  joinRoom: (code) => {
    autoRejoin.cancel();
    if (room) requestRoomSwitch({ kind: 'join', code });
    else {
      joinCode = code;
      void connectRoom('join');
    }
  },
  openLeaveConfirm: () => {
    returnFocusAction = 'leave-group';
    modal = 'leave-group';
    render();
  },
  closeModal: () => {
    modal = null;
  },
});
groupsReady = true;

root.addEventListener('input', (event) => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;
  const field = target.dataset.groupField;
  if (field === 'name' || field === 'invite')
    groups.setDraft(field, target.value);
});
root.addEventListener('submit', (event) => {
  const form = (event.target as HTMLElement).dataset.groupForm;
  if (form !== 'create' && form !== 'join') return;
  event.preventDefault();
  void submitGroupForm(form);
});

/** Creates or joins a group; the welcome screen also asks for the name. */
async function submitGroupForm(form: 'create' | 'join'): Promise<void> {
  const name = displayName.trim();
  if (!name || name.length > DISPLAY_NAME_MAX) {
    notify(`Digite seu nome com até ${DISPLAY_NAME_MAX} caracteres.`, 'error');
    root.querySelector<HTMLInputElement>('#display-name')?.focus();
    return;
  }
  if (name !== preferenceStore.displayName())
    preferenceStore.saveDisplayName(name);
  const saved =
    form === 'create' ? await groups.createGroup() : await groups.joinGroup();
  if (!saved) return;
  if (modal === 'add-group') modal = null;
  activePage = 'home';
  render();
}

bindExtraActions(root, {
  'record-hotkey': (button) => {
    if (isHotkeyAction(button.dataset.hotkey))
      hotkeySettings.startRecording(button.dataset.hotkey);
  },
  'clear-hotkey': (button) => {
    if (isHotkeyAction(button.dataset.hotkey))
      hotkeySettings.clear(button.dataset.hotkey);
  },
  'reset-hotkeys': () => hotkeySettings.restoreDefaults(),
  'open-aim-trainer': () => aimTrainer.open(),
  'open-room-board': () => roomBoard.open(),
  'test-sound': () => {
    soundPlayer.play('user-join', true);
  },
  'select-group': (button) => {
    activePage = 'home';
    modal = null;
    groups.select(button.dataset.group ?? null);
  },
  'add-group': () => {
    returnFocusAction = 'add-group';
    groups.setAddTab('join');
    modal = 'add-group';
    render();
  },
  'add-group-tab': (button) => {
    groups.setAddTab(button.dataset.tab === 'create' ? 'create' : 'join');
    render();
    root
      .querySelector<HTMLButtonElement>(
        `#add-group-tab-${groups.view().addTab}`,
      )
      ?.focus();
  },
  'toggle-profile-menu': () => {
    openMenu = openMenu === 'profile' ? null : 'profile';
    render();
  },
  'toggle-group-menu': () => {
    openMenu = openMenu === 'group' ? null : 'group';
    render();
  },
  'create-group-room': () => groups.createRoomInGroup(),
  'join-group-room': (button) => {
    if (button.dataset.code) groups.joinListedRoom(button.dataset.code);
  },
  'copy-group-invite': () => void groups.copyInvite(),
  'leave-group': () => {
    openMenu = null;
    groups.askLeave();
  },
  'confirm-leave-group': () => void groups.confirmLeave(),
  'cancel-leave-group': () => groups.cancelLeave(),
  'open-whats-new': () => {
    whatsNewEntries = entriesSince(CHANGELOG, config.version, null);
    returnFocusAction = 'open-whats-new';
    modal = 'whats-new';
    render();
  },
  'close-whats-new': () => {
    modal = null;
    render();
  },
  'discard-settings': () => {
    profileDraft = null;
    settingUrl = config.signalingUrl;
    connectionCheck = '';
    render();
  },
});

/** Closes the open menu on a click outside it or on an item that acts. */
function closeMenuAfterClick(event: MouseEvent): void {
  if (!openMenu) return;
  const target = event.target as Element;
  if (target.closest('[data-menu-toggle]')) return;
  if (target.closest('[data-menu]') && !target.closest('[data-action]')) return;
  openMenu = null;
  render();
}
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || !openMenu) return;
  const toggle =
    openMenu === 'profile' ? 'toggle-profile-menu' : 'toggle-group-menu';
  openMenu = null;
  render();
  root.querySelector<HTMLButtonElement>(`[data-action="${toggle}"]`)?.focus();
});

/** The room as the sound cues see it; `null` outside a room. */
function roomSoundSnapshot(): RoomSoundSnapshot | null {
  if (!room) return null;
  const self = room.selfId;
  const multi = multiState();
  const sharingNow = isLocalSharing();
  return {
    roomKey: room.code,
    ready: !!roomState || room.role === 'host',
    others: roomState
      ? roomState.participants
          .map((person) => person.peerId)
          .filter((id) => id !== self)
      : [...viewers.keys()],
    liveOthers: multi
      ? multi.publications
          .map((publication) => publication.publisherId)
          .filter((id) => id !== self)
      : room.role === 'viewer' && remoteSharing
        ? [room.hostId ?? 'host']
        : [],
    sharing: sharingNow,
    watchers: multi
      ? (multi.publications.find(
          (publication) => publication.publisherId === self,
        )?.watchers ?? 0)
      : [...viewers.values()].filter((viewer) => viewer.connected).length,
  };
}

function updateSoundPreferences(
  patch: Partial<Omit<typeof soundPreferences, 'categories'>> & {
    category?: [SoundCategory, boolean];
  },
): void {
  const { category, ...rest } = patch;
  soundPreferences = normalizeSoundPreferences({
    ...soundPreferences,
    ...rest,
    categories: category
      ? { ...soundPreferences.categories, [category[0]]: category[1] }
      : soundPreferences.categories,
  });
  preferenceStore.saveSoundPreferences(soundPreferences);
  render();
}

/** Ties the room board to the current room and connection. */
function syncRoomBoard(): void {
  const state = multiState();
  if (!state || !room) {
    roomBoard.setRoom(null);
    return;
  }
  const self = state.participants.find(
    (person) => person.peerId === state.selfId,
  );
  roomBoard.setRoom({
    key: `${sessionEpoch}:${state.code}:${state.selfId}`,
    canClear: self?.role === 'owner' || self?.role === 'moderator',
  });
}

let appliedPriority: 'high' | 'normal' = 'normal';

/**
 * Keeps Discorja above normal priority only while this person transmits
 * with that option on; any other moment goes back to normal.
 */
function syncStreamPriority(): void {
  const wanted =
    isLocalSharing() && preferences.processPriority === 'high'
      ? 'high'
      : 'normal';
  if (!api || wanted === appliedPriority) return;
  appliedPriority = wanted;
  void api.setStreamPriority(wanted).catch(() => undefined);
}

function render(): void {
  syncStreamPriority();
  roomSounds.update(roomSoundSnapshot());
  syncRoomBoard();
  if (activePage !== 'settings') profileDraft = null;
  checkWhatsNew();
  if (groupsReady) groups.setVisible(activePage === 'home');
  appViewController.render();
  afterRender();
}

const bugReport = createBugReport({
  api: () => api,
  notify: (message, kind) => notify(message, kind),
  render,
  openModal: () => {
    modal = 'bug-report';
  },
  closeModal: () => {
    if (modal === 'bug-report') modal = null;
  },
  isOpen: () => modal === 'bug-report',
});
bindBugReportFields(root, bugReport);

bindAppActionRouter({
  root,
  getState: () => ({
    api,
    room,
    roomState,
    multi: multiState(),
    busy,
    sharing: isLocalSharing(),
    localStream,
    filteredAudioAvailable: !!filteredAudioPipeline,
    watching: publicationWatcher.watching,
    sourcePage,
    selectedSource,
    sources,
    activePage,
    previousPage,
    configUrl: config.signalingUrl,
    receiveMuted,
    receiveVolume,
    preferences,
    latestMetrics,
    incomingMetrics: publicationWatcher.incomingMetrics,
    signalRecovering,
  }),
  send,
  selectPublication:
    publicationWatcher.selectPublication.bind(publicationWatcher),
  cancelSources,
  openSources,
  startSharing,
  stopSharing,
  notify,
  leaveRoom,
  connectRoom,
  confirmRoomSwitch: () => void confirmRoomSwitch(),
  requestCreate: () => requestRoomSwitch({ kind: 'create' }),
  toggleSidebar,
  testConnection: () => void testConnection(),
  render,
  bugReport: {
    openBugReport: (diagnostics) => {
      returnFocusAction = 'open-bug-report';
      bugReport.open(diagnostics);
    },
    cancelBugReport: () => bugReport.cancel(),
    requestBugReportSend: () => bugReport.requestSend(),
    sendBugReport: () => void bugReport.send(),
    backBugReport: () => bugReport.back(),
  },
  updateState: (patch) => {
    if ('sourcePage' in patch) sourcePage = patch.sourcePage!;
    if ('selectedSource' in patch) selectedSource = patch.selectedSource!;
    if ('activePage' in patch) activePage = patch.activePage!;
    if ('previousPage' in patch) previousPage = patch.previousPage!;
    if ('modal' in patch) modal = patch.modal!;
    if ('settingsSection' in patch) settingsSection = patch.settingsSection!;
    if ('switchTarget' in patch) switchTarget = patch.switchTarget!;
    if ('returnFocusAction' in patch)
      returnFocusAction = patch.returnFocusAction!;
    if ('notice' in patch) notice = patch.notice!;
    if ('settingUrl' in patch) settingUrl = patch.settingUrl!;
    if ('connectionCheck' in patch) connectionCheck = patch.connectionCheck!;
    if ('updateDismissed' in patch) updateDismissed = patch.updateDismissed!;
    if ('joinCode' in patch) joinCode = patch.joinCode!;
    if ('receiveMuted' in patch) receiveMuted = patch.receiveMuted!;
    if ('receiveVolume' in patch) receiveVolume = patch.receiveVolume!;
  },
});

({ afterRender, profileCamera } = bindApplicationInputEvents({
  document,
  root,
  getState: () => ({
    displayName,
    profileDraft: currentProfileDraft(),
    profileDirty: profileDirty(),
    serverDirty: serverDirty(),
    joinCode,
    room,
    systemAudioSupported: config.systemAudioSupported,
    modal,
    activePage,
    previousPage,
    busy: !!busy,
    sourcePage,
  }),
  updateState: (patch) => {
    const profileChanged =
      ('displayName' in patch && patch.displayName !== displayName) ||
      ('profilePhoto' in patch && patch.profilePhoto !== profilePhoto);
    if ('displayName' in patch) displayName = patch.displayName!;
    if ('profilePhoto' in patch) profilePhoto = patch.profilePhoto!;
    if (profileChanged) groups.refreshProfile();
    if ('profileDraft' in patch)
      profileDraft = patch.profileDraft
        ? { ...currentProfileDraft(), ...patch.profileDraft }
        : null;
    if ('joinCode' in patch) joinCode = patch.joinCode!;
    if ('settingUrl' in patch) {
      settingUrl = patch.settingUrl!;
      connectionCheck = '';
    }
    if ('receiveVolume' in patch) receiveVolume = patch.receiveVolume!;
    if ('receiveMuted' in patch) receiveMuted = patch.receiveMuted!;
    if ('includeSystemAudio' in patch)
      includeSystemAudio = patch.includeSystemAudio!;
    if ('excludeDiscordAudio' in patch)
      excludeDiscordAudio = patch.excludeDiscordAudio!;
    if ('activePage' in patch) activePage = patch.activePage!;
    if ('modal' in patch) modal = patch.modal!;
    if ('updateDismissed' in patch) updateDismissed = patch.updateDismissed!;
  },
  updatePlayback,
  saveDisplayName: (name) => preferenceStore.saveDisplayName(name),
  saveProfilePhoto: (photo) => preferenceStore.saveProfilePhoto(photo),
  updateRoomProfile: (name, photo) => updateRoomProfile(name, photo),
  render,
  notify,
  requestRoomSwitch,
  connectRoom,
  saveSettings,
  changeQuality: (isVideoBitrate, prefix) =>
    void applyPreferences(readQualityControls(isVideoBitrate, prefix)),
  cancelSources,
}));

startApplicationRuntime({
  getState: () => ({
    api,
    deferredRender,
    sharing: isLocalSharing(),
    localStream,
    remoteStream,
    room,
    roomState,
    sessionEpoch,
    nativeForeground,
    config,
    settingUrl,
    loaded,
    update,
    peers,
    socket,
  }),
  updateState: (patch) => {
    if ('sessionEpoch' in patch) sessionEpoch = patch.sessionEpoch!;
    if ('nativeForeground' in patch) nativeForeground = patch.nativeForeground!;
    if ('config' in patch) config = patch.config!;
    if ('settingUrl' in patch) settingUrl = patch.settingUrl!;
    if ('loaded' in patch) loaded = patch.loaded!;
    if ('update' in patch) update = patch.update!;
  },
  render,
  syncPreviews,
  patchMetrics,
  publicationWatcher,
  hasLiveAudio: (stream) => liveAudio(stream).length > 0,
  stopTracks,
  notify: (message, kind) => notify(message, kind),
});

// Registered last so the clicked action runs before the menu closes.
root.addEventListener('click', closeMenuAfterClick);
