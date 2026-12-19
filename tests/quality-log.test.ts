import { describe, expect, it, vi } from 'vitest';
import { createQualityLog } from '../src/renderer/features/quality/quality-log';
import { sanitizeLogEvent } from '../src/shared/logs';
import type { PeerMetrics } from '../src/shared/quality';

const outbound = (overrides: Partial<PeerMetrics> = {}): PeerMetrics => ({
  peerId: 'peer-a',
  direction: 'outbound',
  timestamp: 0,
  adaptive: true,
  recovering: false,
  fps: 58,
  bitrateMbps: 6,
  height: 1080,
  rttMs: 40,
  packetLossPercent: 0.5,
  limitation: 'none',
  powerEfficientEncoder: true,
  codec: 'H264',
  ...overrides,
});

describe('Resumo de qualidade nos logs', () => {
  it('resume a transmissão a cada intervalo, só com números e rótulos', () => {
    const record = vi.fn();
    const log = createQualityLog(record, 30_000);
    log.observe([outbound({ fps: 60 })], 0);
    log.observe([outbound({ fps: 50, limitation: 'cpu' })], 10_000);
    log.observe(
      [outbound({ fps: 40, limitation: 'cpu', framesDropped: 12 })],
      20_000,
    );
    expect(record).not.toHaveBeenCalled();
    log.observe(
      [outbound({ fps: 50, peerId: 'peer-b', limitation: 'cpu' })],
      30_000,
    );
    expect(record).toHaveBeenCalledOnce();
    expect(record.mock.calls[0]![0]).toEqual({
      role: 'host',
      participants: 2,
      durationMs: 30_000,
      fps: 50,
      bitrateKbps: 6000,
      height: 1080,
      rttMs: 40,
      lossPermille: 5,
      framesDropped: 12,
      freezeCount: 0,
      limitation: 'cpu',
      processing: 'gpu',
    });
    // A new window starts afterwards.
    log.observe([outbound()], 31_000);
    expect(record).toHaveBeenCalledOnce();
  });

  it('ignora limitação rara e registra o restante ao parar', () => {
    const record = vi.fn();
    const log = createQualityLog(record, 30_000);
    for (let i = 0; i < 9; i++)
      log.observe(
        [
          outbound({
            direction: 'inbound',
            powerEfficientEncoder: undefined,
            powerEfficientDecoder: false,
            limitation: i === 0 ? 'bandwidth' : 'none',
          }),
        ],
        i * 1000,
      );
    log.flush(9_000);
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({
        role: 'viewer',
        limitation: 'none',
        processing: 'cpu',
      }),
    );
    // Too short to say anything useful.
    log.observe([outbound()], 20_000);
    log.flush(21_000);
    expect(record).toHaveBeenCalledOnce();
  });

  it('o filtro de logs mantém os campos do resumo e descarta o resto', () => {
    expect(
      sanitizeLogEvent({
        event: 'stream.quality',
        details: {
          role: 'host',
          participants: 2,
          fps: 50,
          bitrateKbps: 6000,
          limitation: 'cpu',
          processing: 'gpu',
          peerId: 'peer-a',
          codec: 'H264',
          limitationText: 'x',
        },
      }),
    ).toEqual({
      event: 'stream.quality',
      details: {
        role: 'host',
        participants: 2,
        fps: 50,
        bitrateKbps: 6000,
        limitation: 'cpu',
        processing: 'gpu',
      },
    });
  });
});

describe('Resumo de qualidade vindo da interface', () => {
  it('o processo principal aceita o resumo e a volta para a sala', async () => {
    const { rendererLogEvent } = await import('../src/shared/logs');
    expect(
      rendererLogEvent({ event: 'stream.quality', details: { fps: 30 } }),
    ).toEqual({ event: 'stream.quality', details: { fps: 30 } });
    expect(
      rendererLogEvent({ event: 'signal.rejoin', details: { attempt: 1 } }),
    ).toEqual({ event: 'signal.rejoin', details: { attempt: 1 } });
  });
});
