import { describe, expect, it } from 'vitest';
import {
  negotiatedCodec,
  orderCodecs,
} from '../src/renderer/media/codec-preference';
import {
  normalizePreferences,
  preferredVideoCodec,
} from '../src/shared/quality';
import {
  ambientEffectsAllowed,
  ambientEffectsReduced,
  syncAmbientEffects,
} from '../src/renderer/ui/media/ambient-effects';

describe('processamento da transmissão (GPU ou CPU)', () => {
  it('GPU envia H264, CPU envia VP8 e Automático prefere H264 sem formato escolhido', () => {
    expect(preferredVideoCodec({ encoder: 'gpu' })).toBe('H264');
    expect(preferredVideoCodec({ encoder: 'cpu' })).toBe('VP8');
    expect(preferredVideoCodec({})).toBe('H264');
    // O formato escolhido vale só no Automático.
    expect(preferredVideoCodec({ preferredCodec: 'AV1' })).toBe('AV1');
    expect(preferredVideoCodec({ encoder: 'cpu', preferredCodec: 'AV1' })).toBe(
      'VP8',
    );
    expect(preferredVideoCodec({ encoder: 'gpu', preferredCodec: 'VP9' })).toBe(
      'H264',
    );
  });

  it('salva somente GPU ou CPU; outros valores voltam ao Automático', () => {
    expect(normalizePreferences({ encoder: 'gpu' }).encoder).toBe('gpu');
    expect(normalizePreferences({ encoder: 'cpu' }).encoder).toBe('cpu');
    for (const encoder of ['auto', 'GPU', 1, null, {}])
      expect(normalizePreferences({ encoder }).encoder).toBeUndefined();
    expect('encoder' in normalizePreferences({})).toBe(false);
  });

  it('ordena o formato preferido primeiro e mantém os demais como alternativa', () => {
    const available = ['video/VP8', 'video/VP9', 'video/H264', 'video/AV1'];
    const ordered = orderCodecs(
      available.map((mimeType) => ({ mimeType })),
      'H264',
    ).map((codec) => codec.mimeType);
    expect(ordered).toEqual([
      'video/H264',
      'video/VP8',
      'video/VP9',
      'video/AV1',
    ]);
  });

  it('escolhe para a troca ao vivo só um formato que o espectador aceitou', () => {
    const codecs = [
      { mimeType: 'video/H264', payloadType: 102 },
      { mimeType: 'video/H264', payloadType: 104 },
      { mimeType: 'video/VP8', payloadType: 96 },
    ];
    expect(negotiatedCodec(codecs, 'H264')?.payloadType).toBe(102);
    expect(negotiatedCodec(codecs, 'VP8')?.payloadType).toBe(96);
    expect(negotiatedCodec(codecs, 'AV1')).toBeUndefined();
    expect(negotiatedCodec(undefined, 'VP8')).toBeUndefined();
  });
});

describe('modo leve dos efeitos', () => {
  it('pausa efeitos enquanto transmite ou em segundo plano', () => {
    expect(ambientEffectsAllowed({ sharing: false, foreground: true })).toBe(
      true,
    );
    expect(ambientEffectsAllowed({ sharing: true, foreground: true })).toBe(
      false,
    );
    expect(ambientEffectsAllowed({ sharing: false, foreground: false })).toBe(
      false,
    );
    const element = { dataset: {} } as unknown as HTMLElement;
    syncAmbientEffects(element, false);
    expect(ambientEffectsReduced(element)).toBe(true);
    syncAmbientEffects(element, true);
    expect(element.dataset).toEqual({});
  });
});
