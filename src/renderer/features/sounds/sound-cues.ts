/**
 * Sound cues and their preferences. The tones are synthesized here, so no
 * third-party sound file is bundled.
 */

export const SOUND_CUES = [
  'self-join',
  'self-leave',
  'user-join',
  'user-leave',
  'stream-start',
  'stream-stop',
  'share-start',
  'share-stop',
  'viewer-join',
] as const;

export type SoundCue = (typeof SOUND_CUES)[number];

export const SOUND_CATEGORIES = ['presence', 'streams', 'viewers'] as const;
export type SoundCategory = (typeof SOUND_CATEGORIES)[number];

export const SOUND_CATEGORY_OF: Record<SoundCue, SoundCategory> = {
  'self-join': 'presence',
  'self-leave': 'presence',
  'user-join': 'presence',
  'user-leave': 'presence',
  'stream-start': 'streams',
  'stream-stop': 'streams',
  'share-start': 'streams',
  'share-stop': 'streams',
  'viewer-join': 'viewers',
};

export const SOUND_CATEGORY_LABELS: Record<
  SoundCategory,
  { title: string; note: string }
> = {
  presence: {
    title: 'Entradas e saídas',
    note: 'Quando você ou outra pessoa entra ou sai da sala.',
  },
  streams: {
    title: 'Transmissões',
    note: 'Quando uma tela começa ou para de ser transmitida, inclusive a sua.',
  },
  viewers: {
    title: 'Novos espectadores',
    note: 'Quando alguém começa a assistir à sua transmissão.',
  },
};

export interface SoundPreferences {
  enabled: boolean;
  /** 0 to 100. */
  volume: number;
  categories: Record<SoundCategory, boolean>;
}

export const DEFAULT_SOUND_PREFERENCES: SoundPreferences = {
  enabled: true,
  volume: 60,
  categories: { presence: true, streams: true, viewers: true },
};

export function normalizeSoundPreferences(value: unknown): SoundPreferences {
  const input =
    value && typeof value === 'object'
      ? (value as Record<string, unknown>)
      : {};
  const categories =
    input.categories && typeof input.categories === 'object'
      ? (input.categories as Record<string, unknown>)
      : {};
  const volume = Number(input.volume);
  return {
    enabled:
      typeof input.enabled === 'boolean'
        ? input.enabled
        : DEFAULT_SOUND_PREFERENCES.enabled,
    volume: Number.isFinite(volume)
      ? Math.min(100, Math.max(0, Math.round(volume)))
      : DEFAULT_SOUND_PREFERENCES.volume,
    categories: Object.fromEntries(
      SOUND_CATEGORIES.map((category) => [
        category,
        typeof categories[category] === 'boolean'
          ? categories[category]
          : DEFAULT_SOUND_PREFERENCES.categories[category],
      ]),
    ) as Record<SoundCategory, boolean>,
  };
}

/** One note of a cue: frequency in Hz, start and length in seconds. */
export interface ToneNote {
  frequency: number;
  at: number;
  length: number;
}

/**
 * Short, soft chimes: rising for arrivals and starts, falling for departures
 * and stops. Each cue is distinct enough to be told apart without looking.
 */
export const CUE_NOTES: Record<
  SoundCue,
  { wave: OscillatorType; notes: ToneNote[] }
> = {
  'self-join': {
    wave: 'sine',
    notes: [
      { frequency: 587.33, at: 0, length: 0.14 },
      { frequency: 880, at: 0.09, length: 0.22 },
    ],
  },
  'self-leave': {
    wave: 'sine',
    notes: [
      { frequency: 880, at: 0, length: 0.14 },
      { frequency: 587.33, at: 0.09, length: 0.22 },
    ],
  },
  'user-join': {
    wave: 'sine',
    notes: [
      { frequency: 659.25, at: 0, length: 0.12 },
      { frequency: 987.77, at: 0.08, length: 0.18 },
    ],
  },
  'user-leave': {
    wave: 'sine',
    notes: [
      { frequency: 987.77, at: 0, length: 0.12 },
      { frequency: 659.25, at: 0.08, length: 0.18 },
    ],
  },
  'stream-start': {
    wave: 'triangle',
    notes: [
      { frequency: 523.25, at: 0, length: 0.1 },
      { frequency: 659.25, at: 0.07, length: 0.1 },
      { frequency: 783.99, at: 0.14, length: 0.22 },
    ],
  },
  'stream-stop': {
    wave: 'triangle',
    notes: [
      { frequency: 783.99, at: 0, length: 0.1 },
      { frequency: 659.25, at: 0.07, length: 0.1 },
      { frequency: 523.25, at: 0.14, length: 0.22 },
    ],
  },
  'share-start': {
    wave: 'triangle',
    notes: [
      { frequency: 783.99, at: 0, length: 0.12 },
      { frequency: 1046.5, at: 0.08, length: 0.24 },
    ],
  },
  'share-stop': {
    wave: 'triangle',
    notes: [
      { frequency: 1046.5, at: 0, length: 0.12 },
      { frequency: 783.99, at: 0.08, length: 0.24 },
    ],
  },
  'viewer-join': {
    wave: 'sine',
    notes: [{ frequency: 1174.66, at: 0, length: 0.16 }],
  },
};
