import {
  normalizePreferences,
  QUALITY_PRESETS,
  type PeerMetrics,
  type StreamPreferences,
} from '../../shared/quality';

export interface EncodingTarget {
  width: number;
  height: number;
  fps: number;
  bitrate: number;
  degradationPreference: RTCDegradationPreference;
  label: string;
}

/** Below this height text and game HUDs stop being readable. */
const MIN_ADAPTED_HEIGHT = 360;

/**
 * A per-viewer controller. Quiet/static desktop frames are deliberately not
 * congestion signals. Network trouble (bandwidth, loss) and an overloaded
 * encoder are counted apart: only the network steps cut the bitrate, since a
 * lower bitrate barely relieves the processor, while both lower resolution
 * and frame rate.
 */
export class AdaptiveQuality {
  private preferences: StreamPreferences;
  private networkLevel = 0;
  private cpuLevel = 0;
  private bad = 0;
  private networkBad = 0;
  private good = 0;
  private changedAt = -Infinity;
  private startedAt: number | undefined;

  constructor(preferences: StreamPreferences) {
    this.preferences = normalizePreferences(preferences);
  }

  configure(preferences: StreamPreferences): void {
    const next = normalizePreferences(preferences);
    if (
      next.preset !== this.preferences.preset ||
      next.fps !== this.preferences.fps ||
      next.content !== this.preferences.content ||
      next.adaptive !== this.preferences.adaptive ||
      next.videoBitrateMbps !== this.preferences.videoBitrateMbps
    ) {
      this.networkLevel = this.cpuLevel = 0;
      this.bad = this.good = 0;
      this.changedAt = -Infinity;
      this.startedAt = undefined;
    }
    this.preferences = next;
  }

  observe(metrics: Partial<PeerMetrics>, now: number): boolean {
    if (!this.preferences.adaptive) return false;
    this.startedAt ??= now;
    // Let the native bandwidth estimator settle before adding our own reductions.
    if (now - this.startedAt < 10_000) return false;
    const loss = metrics.packetLossPercent;
    const network =
      metrics.limitation === 'bandwidth' ||
      (loss !== undefined &&
        (loss >= 8 || (loss >= 3 && (metrics.rttMs ?? 0) >= 350)));
    const bad = network || metrics.limitation === 'cpu';
    const hasMedia =
      metrics.fps !== undefined || metrics.bitrateMbps !== undefined;
    const good =
      hasMedia &&
      (metrics.limitation === 'none' || (loss !== undefined && loss < 2)) &&
      metrics.limitation !== 'cpu' &&
      metrics.limitation !== 'bandwidth' &&
      (loss === undefined || loss < 2);
    this.bad = bad ? this.bad + 1 : 0;
    this.networkBad = network ? this.networkBad + 1 : 0;
    this.good = !bad && good ? this.good + 1 : 0;
    if (now - this.changedAt < 10_000) return false;
    const level = this.networkLevel + this.cpuLevel;
    if (this.bad >= 3 && level < 3) {
      if (this.networkBad >= 3) this.networkLevel += 1;
      else this.cpuLevel += 1;
    } else if (this.good >= 15 && level > 0) {
      // The network recovers first: its bitrate cut is the costlier one.
      if (this.networkLevel > 0) this.networkLevel -= 1;
      else this.cpuLevel -= 1;
    } else return false;
    this.bad = this.good = this.networkBad = 0;
    this.changedAt = now;
    return true;
  }

  target(fairBitrate: number): EncodingTarget {
    const profile = QUALITY_PRESETS[this.preferences.preset];
    const motion = this.preferences.content === 'motion';
    const targetFps = this.preferences.fps ?? profile.fps;
    const highFramerate = targetFps >= 90;
    const prioritizeFramerate = motion || highFramerate;
    const adaptive = this.preferences.adaptive;
    const level = adaptive ? this.networkLevel + this.cpuLevel : 0;
    const networkLevel = adaptive ? this.networkLevel : 0;
    const floor = Math.min(1, MIN_ADAPTED_HEIGHT / profile.height);
    const spatial = Math.max(
      floor,
      (prioritizeFramerate ? [1, 0.75, 0.5, 0.375] : [1, 1, 0.75, 0.5])[level]!,
    );
    const temporal = (
      motion
        ? [1, 1, 0.75, 0.5]
        : highFramerate
          ? [1, 1, 0.9, 0.75]
          : [1, 2 / 3, 0.5, 1 / 3]
    )[level]!;
    const width = Math.floor((profile.width * spatial) / 2) * 2;
    const height = Math.floor((profile.height * spatial) / 2) * 2;
    const fps = Math.max(5, Math.round(targetFps * temporal));
    const bitrate = Math.max(
      1,
      Math.floor(
        Math.min(
          fairBitrate,
          (this.preferences.videoBitrateMbps
            ? this.preferences.videoBitrateMbps * 1_000_000
            : profile.bitrate) * [1, 0.65, 0.4, 0.25][networkLevel]!,
        ),
      ),
    );
    return {
      width,
      height,
      fps,
      bitrate,
      degradationPreference: prioritizeFramerate
        ? 'maintain-framerate'
        : 'maintain-resolution',
      label: `Até ${width}×${height} · ${fps} FPS`,
    };
  }
}

/** One scale factor preserves source aspect ratio and never requests an upscale. */
export function resolutionScale(
  settings: MediaTrackSettings,
  target: Pick<EncodingTarget, 'width' | 'height'>,
): number | undefined {
  if (
    !settings.width ||
    !settings.height ||
    !Number.isFinite(settings.width) ||
    !Number.isFinite(settings.height)
  )
    return;
  return Math.max(
    1,
    settings.width / target.width,
    settings.height / target.height,
  );
}
