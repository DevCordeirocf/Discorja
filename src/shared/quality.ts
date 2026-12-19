export type QualityPresetId = '720p30' | '1080p30' | '1080p60' | '1080p120';
export type FrameRate = 30 | 60 | 75 | 90 | 120;
export type ContentMode = 'motion' | 'detail';
export type VideoCodecName = 'H264' | 'VP8' | 'VP9' | 'AV1';
/** Where the video is encoded. Absent means automatic. */
export type VideoEncoderMode = 'gpu' | 'cpu';

export interface StreamPreferences {
  preferredCodec?: VideoCodecName;
  /**
   * GPU sends H264, which Chromium hands to the graphics card's media encoder
   * when there is one; CPU sends VP8, encoded in software. Changes apply live.
   */
  encoder?: VideoEncoderMode;
  /**
   * `high` raises Discorja above normal priority while transmitting, so a
   * game does not starve capture and encoding. Absent means normal.
   */
  processPriority?: 'high';
  preset: QualityPresetId;
  fps?: FrameRate;
  content: ContentMode;
  adaptive: boolean;
  /** Total media budget shared by viewers, including audio and transport headroom. */
  maxUploadMbps: number;
  /** Optional video ceiling per viewer; absent uses the selected preset. */
  videoBitrateMbps?: number;
}

export const QUALITY_PRESETS = {
  '720p30': {
    label: '720p · 30 FPS',
    width: 1280,
    height: 720,
    fps: 30,
    bitrate: 4_000_000,
  },
  '1080p30': {
    label: '1080p · 30 FPS',
    width: 1920,
    height: 1080,
    fps: 30,
    bitrate: 8_000_000,
  },
  '1080p60': {
    label: '1080p · 60 FPS',
    width: 1920,
    height: 1080,
    fps: 60,
    bitrate: 12_000_000,
  },
  '1080p120': {
    label: '1080p · 120 FPS',
    width: 1920,
    height: 1080,
    fps: 120,
    bitrate: 30_000_000,
  },
} as const;

export const FRAME_RATE_OPTIONS: readonly FrameRate[] = [30, 60, 75, 90, 120];

/** Rates offered before 0.12; saved values move to the closest current option. */
const LEGACY_FRAME_RATES: Readonly<Record<number, FrameRate>> = {
  45: 30,
  70: 75,
};

function normalizeFrameRate(value: unknown): FrameRate | undefined {
  if (typeof value !== 'number') return undefined;
  if (FRAME_RATE_OPTIONS.includes(value as FrameRate))
    return value as FrameRate;
  return Object.hasOwn(LEGACY_FRAME_RATES, value)
    ? LEGACY_FRAME_RATES[value]
    : undefined;
}

export const DEFAULT_STREAM_PREFERENCES: StreamPreferences = {
  preset: '720p30',
  content: 'detail',
  adaptive: true,
  maxUploadMbps: 100,
};

export function normalizePreferences(input: unknown): StreamPreferences {
  const value =
    input && typeof input === 'object'
      ? (input as Partial<StreamPreferences>)
      : {};
  const fps = normalizeFrameRate(value.fps);
  return {
    ...(fps ? { fps } : {}),
    ...(typeof value.videoBitrateMbps === 'number' &&
    Number.isFinite(value.videoBitrateMbps) &&
    value.videoBitrateMbps > 0
      ? { videoBitrateMbps: Math.max(1, Math.min(100, value.videoBitrateMbps)) }
      : {}),
    ...(value.encoder === 'gpu' || value.encoder === 'cpu'
      ? { encoder: value.encoder }
      : {}),
    ...(value.processPriority === 'high' ? { processPriority: 'high' } : {}),
    ...(value.preferredCodec &&
    ['H264', 'VP8', 'VP9', 'AV1'].includes(value.preferredCodec)
      ? { preferredCodec: value.preferredCodec }
      : {}),
    preset:
      value.preset && Object.hasOwn(QUALITY_PRESETS, value.preset)
        ? value.preset
        : DEFAULT_STREAM_PREFERENCES.preset,
    content: value.content === 'motion' ? 'motion' : 'detail',
    adaptive: typeof value.adaptive === 'boolean' ? value.adaptive : true,
    maxUploadMbps:
      typeof value.maxUploadMbps === 'number' &&
      Number.isFinite(value.maxUploadMbps)
        ? Math.max(4, Math.min(500, value.maxUploadMbps))
        : 100,
  };
}

/**
 * Codec sent for the chosen encoder. Automatic keeps a chosen format and
 * otherwise prefers H264, the format with a hardware encoder on most Windows
 * graphics cards. VP8 is encoded by the processor in Chromium.
 */
export function preferredVideoCodec(
  preferences: Pick<StreamPreferences, 'encoder' | 'preferredCodec'>,
): VideoCodecName {
  if (preferences.encoder === 'gpu') return 'H264';
  if (preferences.encoder === 'cpu') return 'VP8';
  return preferences.preferredCodec ?? 'H264';
}

export function captureConstraints(
  preset: QualityPresetId,
  fps: number = QUALITY_PRESETS[preset].fps,
): MediaTrackConstraints {
  const profile = QUALITY_PRESETS[preset];
  return {
    width: { ideal: profile.width, max: profile.width },
    height: { ideal: profile.height, max: profile.height },
    frameRate: { ideal: fps, max: fps },
  };
}

export type PeerConnectionStatus = 'connected' | 'reconnecting' | 'failed';

export interface PeerMetrics {
  peerId: string;
  direction: 'outbound' | 'inbound';
  timestamp: number;
  width?: number;
  height?: number;
  fps?: number;
  bitrateMbps?: number;
  rttMs?: number;
  packetLossPercent?: number;
  codec?: string;
  encoderImplementation?: string;
  decoderImplementation?: string;
  powerEfficientEncoder?: boolean;
  powerEfficientDecoder?: boolean;
  jitterMs?: number;
  framesDropped?: number;
  freezeCount?: number;
  totalFreezesDuration?: number;
  availableOutgoingMbps?: number;
  audioCodec?: string;
  audioBitrateKbps?: number;
  audioJitterMs?: number;
  audioPacketLossPercent?: number;
  audioConcealedSamples?: number;
  audioBufferMs?: number;
  route?: 'direct' | 'relay' | 'unknown';
  limitation?: 'none' | 'cpu' | 'bandwidth' | 'other';
  levelLabel?: string;
  adaptive: boolean;
  recovering: boolean;
  parameterError?: boolean;
}
