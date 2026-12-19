import { describe, expect, it, vi } from 'vitest';
import {
  acquireWithAudioFallback,
  systemAudioStartFailed,
} from '../src/renderer/features/capture/audio-fallback';

const audioFailure = () =>
  new DOMException('Could not start audio source', 'NotReadableError');

describe('som do computador que não inicia', () => {
  it('tenta de novo só com vídeo e avisa uma vez', async () => {
    const acquire = vi.fn(async (withAudio: boolean) => {
      if (withAudio) throw audioFailure();
      return 'video';
    });
    const onAudioDropped = vi.fn();
    await expect(
      acquireWithAudioFallback({
        withAudio: true,
        acquire,
        isCurrent: () => true,
        onAudioDropped,
      }),
    ).resolves.toBe('video');
    expect(acquire.mock.calls).toEqual([[true], [false]]);
    expect(onAudioDropped).toHaveBeenCalledOnce();
  });

  it('não repete sem som pedido, com outro erro ou se o pedido ficou antigo', async () => {
    const cases = [
      { withAudio: false, error: audioFailure(), current: true },
      {
        withAudio: true,
        error: new DOMException('cancelado', 'NotAllowedError'),
        current: true,
      },
      { withAudio: true, error: new Error('outro'), current: true },
      { withAudio: true, error: audioFailure(), current: false },
    ];
    for (const { withAudio, error, current } of cases) {
      const acquire = vi.fn(async () => {
        throw error;
      });
      const onAudioDropped = vi.fn();
      await expect(
        acquireWithAudioFallback({
          withAudio,
          acquire,
          isCurrent: () => current,
          onAudioDropped,
        }),
      ).rejects.toBe(error);
      expect(acquire).toHaveBeenCalledOnce();
      expect(onAudioDropped).not.toHaveBeenCalled();
    }
  });

  it('repassa a falha da segunda tentativa e não avisa sem captura', async () => {
    const videoFailure = new DOMException('vídeo', 'NotReadableError');
    const onAudioDropped = vi.fn();
    await expect(
      acquireWithAudioFallback({
        withAudio: true,
        acquire: async (withAudio) => {
          throw withAudio ? audioFailure() : videoFailure;
        },
        isCurrent: () => true,
        onAudioDropped,
      }),
    ).rejects.toBe(videoFailure);
    // Uma captura descartada (pedido antigo) também não gera aviso.
    await acquireWithAudioFallback({
      withAudio: true,
      acquire: async (withAudio) => {
        if (withAudio) throw audioFailure();
        return null;
      },
      isCurrent: () => true,
      onAudioDropped,
    });
    expect(onAudioDropped).not.toHaveBeenCalled();
    expect(systemAudioStartFailed(new Error('x'))).toBe(false);
  });
});
