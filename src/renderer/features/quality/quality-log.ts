import type { PeerMetrics } from '../../../shared/quality';

/** One summary per direction at most this often, so a stream adds few lines. */
export const QUALITY_LOG_INTERVAL_MS = 30_000;

type Limitation = 'none' | 'cpu' | 'bandwidth' | 'other';

export interface QualitySummary {
  role: 'host' | 'viewer';
  participants: number;
  durationMs: number;
  fps?: number;
  bitrateKbps?: number;
  height?: number;
  rttMs?: number;
  lossPermille?: number;
  framesDropped?: number;
  freezeCount?: number;
  limitation: Limitation;
  processing?: 'gpu' | 'cpu';
}

interface Window {
  startedAt: number;
  peers: Set<string>;
  fps: number[];
  bitrate: number[];
  rtt: number[];
  loss: number[];
  height: number;
  framesDropped: number;
  freezes: number;
  limitations: Record<Limitation, number>;
  efficient: number;
  software: number;
}

const average = (values: number[]): number | undefined =>
  values.length
    ? values.reduce((sum, value) => sum + value, 0) / values.length
    : undefined;

const finite = (value: number | undefined): value is number =>
  typeof value === 'number' && Number.isFinite(value);

function emptyWindow(now: number): Window {
  return {
    startedAt: now,
    peers: new Set(),
    fps: [],
    bitrate: [],
    rtt: [],
    loss: [],
    height: 0,
    framesDropped: 0,
    freezes: 0,
    limitations: { none: 0, cpu: 0, bandwidth: 0, other: 0 },
    efficient: 0,
    software: 0,
  };
}

/**
 * Turns the metrics sampled every couple of seconds into a periodic summary
 * for the exported logs: only numbers and fixed labels, never peer ids,
 * names, codecs strings or addresses, so a report shows how a stream went.
 */
export function createQualityLog(
  record: (summary: QualitySummary) => void,
  interval = QUALITY_LOG_INTERVAL_MS,
) {
  const windows: Partial<Record<PeerMetrics['direction'], Window>> = {};

  function summarize(
    direction: PeerMetrics['direction'],
    window: Window,
    now: number,
  ): void {
    if (!window.peers.size) return;
    const limited = (['cpu', 'bandwidth', 'other'] as const)
      .filter((name) => window.limitations[name] > 0)
      .sort((a, b) => window.limitations[b] - window.limitations[a])[0];
    // A limitation present in under a fifth of the samples is noise.
    const samples = Object.values(window.limitations).reduce((a, b) => a + b);
    const limitation: Limitation =
      limited && window.limitations[limited] * 5 >= samples ? limited : 'none';
    const round = (value: number | undefined) =>
      value === undefined ? undefined : Math.round(value);
    const fps = round(average(window.fps));
    const bitrateKbps = round(average(window.bitrate));
    const rttMs = round(average(window.rtt));
    const lossPermille = round(average(window.loss));
    record({
      role: direction === 'outbound' ? 'host' : 'viewer',
      participants: window.peers.size,
      durationMs: Math.max(0, Math.round(now - window.startedAt)),
      ...(fps !== undefined ? { fps } : {}),
      ...(bitrateKbps !== undefined ? { bitrateKbps } : {}),
      ...(window.height ? { height: window.height } : {}),
      ...(rttMs !== undefined ? { rttMs } : {}),
      ...(lossPermille !== undefined ? { lossPermille } : {}),
      framesDropped: window.framesDropped,
      freezeCount: window.freezes,
      limitation,
      ...(window.efficient || window.software
        ? { processing: window.efficient >= window.software ? 'gpu' : 'cpu' }
        : {}),
    } satisfies QualitySummary);
  }

  return {
    observe(metrics: readonly PeerMetrics[], now: number): void {
      for (const metric of metrics) {
        const window = (windows[metric.direction] ??= emptyWindow(now));
        window.peers.add(metric.peerId);
        if (finite(metric.fps)) window.fps.push(metric.fps);
        if (finite(metric.bitrateMbps))
          window.bitrate.push(metric.bitrateMbps * 1000);
        if (finite(metric.rttMs)) window.rtt.push(metric.rttMs);
        if (finite(metric.packetLossPercent))
          window.loss.push(metric.packetLossPercent * 10);
        if (finite(metric.height))
          window.height = Math.max(window.height, metric.height);
        // Counters are cumulative per connection; keep the largest seen.
        if (finite(metric.framesDropped))
          window.framesDropped = Math.max(
            window.framesDropped,
            metric.framesDropped,
          );
        if (finite(metric.freezeCount))
          window.freezes = Math.max(window.freezes, metric.freezeCount);
        window.limitations[metric.limitation ?? 'none'] += 1;
        const efficient =
          metric.direction === 'outbound'
            ? metric.powerEfficientEncoder
            : metric.powerEfficientDecoder;
        if (efficient === true) window.efficient += 1;
        if (efficient === false) window.software += 1;
      }
      for (const direction of ['outbound', 'inbound'] as const) {
        const window = windows[direction];
        if (window && now - window.startedAt >= interval) {
          summarize(direction, window, now);
          delete windows[direction];
        }
      }
    },
    /** Writes what was gathered so far, for example when a stream stops. */
    flush(now: number): void {
      for (const direction of ['outbound', 'inbound'] as const) {
        const window = windows[direction];
        if (window && now - window.startedAt >= 5_000)
          summarize(direction, window, now);
        delete windows[direction];
      }
    },
  };
}
