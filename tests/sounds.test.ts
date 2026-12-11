import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  createRoomSoundTracker,
  createSoundPlayer,
  CUE_NOTES,
  DEFAULT_SOUND_PREFERENCES,
  normalizeSoundPreferences,
  roomSoundCues,
  SOUND_CUES,
  type RoomSoundSnapshot,
  type SoundPreferences,
  type ToneContext,
} from '../src/renderer/features/sounds';
import { SoundSettingsPanel } from '../src/renderer/views/sound-settings';
import { createPreferenceStore } from '../src/renderer/state/preference-store';

const snapshot = (
  overrides: Partial<RoomSoundSnapshot> = {},
): RoomSoundSnapshot => ({
  roomKey: 'ABCD2345',
  ready: true,
  others: ['a'],
  liveOthers: [],
  sharing: false,
  watchers: 0,
  ...overrides,
});

describe('Quando tocar avisos sonoros', () => {
  it('toca um aviso ao entrar e ao sair, sem um por pessoa já presente', () => {
    expect(roomSoundCues(null, snapshot({ others: ['a', 'b', 'c'] }))).toEqual([
      'self-join',
    ]);
    expect(roomSoundCues(snapshot(), null)).toEqual(['self-leave']);
    expect(
      roomSoundCues(snapshot(), snapshot({ roomKey: 'ZZZZ2345' })),
    ).toEqual(['self-join']);
    expect(roomSoundCues(null, null)).toEqual([]);
  });

  it('não trata a primeira lista de participantes como chegadas', () => {
    const before = snapshot({ ready: false, others: [] });
    expect(roomSoundCues(before, snapshot({ others: ['a', 'b'] }))).toEqual([]);
  });

  it('detecta entradas, saídas e transmissões de outras pessoas', () => {
    expect(roomSoundCues(snapshot(), snapshot({ others: ['a', 'b'] }))).toEqual(
      ['user-join'],
    );
    expect(roomSoundCues(snapshot(), snapshot({ others: [] }))).toEqual([
      'user-leave',
    ]);
    expect(roomSoundCues(snapshot(), snapshot({ liveOthers: ['a'] }))).toEqual([
      'stream-start',
    ]);
    // Someone who stops and leaves at once: the stream cue comes first.
    expect(
      roomSoundCues(
        snapshot({ liveOthers: ['a'] }),
        snapshot({ others: [], liveOthers: [] }),
      ),
    ).toEqual(['stream-stop', 'user-leave']);
    expect(roomSoundCues(snapshot(), snapshot())).toEqual([]);
  });

  it('avisa sobre a própria transmissão e novos espectadores', () => {
    expect(roomSoundCues(snapshot(), snapshot({ sharing: true }))).toEqual([
      'share-start',
    ]);
    expect(
      roomSoundCues(snapshot({ sharing: true }), snapshot({ sharing: false })),
    ).toEqual(['share-stop']);
    expect(
      roomSoundCues(
        snapshot({ sharing: true, watchers: 1 }),
        snapshot({ sharing: true, watchers: 2 }),
      ),
    ).toEqual(['viewer-join']);
    expect(
      roomSoundCues(
        snapshot({ sharing: true, watchers: 2 }),
        snapshot({ sharing: true, watchers: 1 }),
      ),
    ).toEqual([]);
  });

  it('toca no máximo um aviso por mudança, o primeiro permitido', () => {
    const play = vi.fn((cue: string) => cue !== 'stream-stop');
    const tracker = createRoomSoundTracker(play);
    tracker.update(snapshot({ liveOthers: ['a'] }));
    expect(tracker.update(snapshot({ others: [], liveOthers: [] }))).toBe(
      'user-leave',
    );
    expect(tracker.update(snapshot({ others: [], liveOthers: [] }))).toBeNull();
  });
});

describe('Preferências e reprodução dos avisos', () => {
  it('corrige preferências salvas inválidas', () => {
    expect(normalizeSoundPreferences(null)).toEqual(DEFAULT_SOUND_PREFERENCES);
    expect(
      normalizeSoundPreferences({
        enabled: false,
        volume: 250,
        categories: { presence: false, streams: 'sim' },
      }),
    ).toEqual({
      enabled: false,
      volume: 100,
      categories: { presence: false, streams: true, viewers: true },
    });
    const storage = new Map<string, string>();
    const store = createPreferenceStore({
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => void storage.set(key, value),
      removeItem: (key) => void storage.delete(key),
    });
    expect(store.soundPreferences()).toBeNull();
    store.saveSoundPreferences(DEFAULT_SOUND_PREFERENCES);
    expect(store.soundPreferences()).toEqual(DEFAULT_SOUND_PREFERENCES);
    storage.set('discorja.sound-preferences', '{quebrado');
    expect(store.soundPreferences()).toBeNull();
  });

  const fakeContext = () => {
    const param = () => ({
      setValueAtTime: vi.fn(),
      exponentialRampToValueAtTime: vi.fn(),
    });
    const oscillators: Array<{ start: ReturnType<typeof vi.fn> }> = [];
    const context = {
      currentTime: 0,
      state: 'running',
      destination: {},
      resume: vi.fn(async () => undefined),
      createOscillator: vi.fn(() => {
        const oscillator = {
          type: 'sine',
          frequency: param(),
          connect: vi.fn(),
          start: vi.fn(),
          stop: vi.fn(),
        };
        oscillators.push(oscillator);
        return oscillator;
      }),
      createGain: vi.fn(() => ({ gain: param(), connect: vi.fn() })),
    } as unknown as ToneContext;
    return { context, oscillators };
  };

  it('respeita as opções, o volume e evita repetir o mesmo aviso em sequência', () => {
    let preferences: SoundPreferences = { ...DEFAULT_SOUND_PREFERENCES };
    let time = 0;
    const { context, oscillators } = fakeContext();
    const player = createSoundPlayer({
      preferences: () => preferences,
      createContext: () => context,
      now: () => time,
    });
    expect(player.play('user-join')).toBe(true);
    expect(oscillators).toHaveLength(CUE_NOTES['user-join'].notes.length);
    expect(player.play('user-join')).toBe(false);
    time = 1000;
    preferences = {
      ...preferences,
      categories: { ...preferences.categories, presence: false },
    };
    expect(player.play('user-join')).toBe(false);
    expect(player.play('user-join', true)).toBe(true);
    preferences = { ...DEFAULT_SOUND_PREFERENCES, enabled: false };
    time = 2000;
    expect(player.play('stream-start')).toBe(false);
    preferences = { ...DEFAULT_SOUND_PREFERENCES, volume: 0 };
    expect(player.play('stream-start', true)).toBe(false);
  });

  it('define um som para cada aviso', () => {
    for (const cue of SOUND_CUES)
      expect(CUE_NOTES[cue].notes.length).toBeGreaterThan(0);
  });

  it('mostra as opções com rótulos e desativa o restante quando desligado', () => {
    const html = renderToStaticMarkup(
      createElement(SoundSettingsPanel, {
        preferences: { ...DEFAULT_SOUND_PREFERENCES, enabled: false },
      }),
    );
    expect(html).toContain('for="sound-enabled"');
    expect(html).toContain('id="sound-volume"');
    expect(html).toContain('data-action="test-sound"');
    expect(html).toMatch(/id="sound-category-presence"[^>]*disabled/);
  });
});
