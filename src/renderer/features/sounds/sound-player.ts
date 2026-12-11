import {
  CUE_NOTES,
  SOUND_CATEGORY_OF,
  type SoundCue,
  type SoundPreferences,
} from './sound-cues';

/** The same cue is not repeated faster than this, so bursts stay quiet. */
const REPEAT_GAP_MS = 400;
/** Peak loudness at volume 100; cues sit under voice and game audio. */
const MAX_GAIN = 0.18;

/** The part of Web Audio the player uses, so tests can provide a fake. */
export type ToneContext = Pick<
  AudioContext,
  | 'currentTime'
  | 'state'
  | 'destination'
  | 'resume'
  | 'createOscillator'
  | 'createGain'
>;

export function createSoundPlayer(deps: {
  preferences(): SoundPreferences;
  createContext?(): ToneContext;
  now?(): number;
}) {
  const now = deps.now ?? (() => performance.now());
  let context: ToneContext | null = null;
  const lastPlayed = new Map<SoundCue, number>();

  function audio(): ToneContext | null {
    if (!context) {
      try {
        context = deps.createContext
          ? deps.createContext()
          : new AudioContext({ latencyHint: 'interactive' });
      } catch {
        return null;
      }
    }
    if (context.state === 'suspended')
      void context.resume().catch(() => undefined);
    return context;
  }

  /** Plays a cue; `force` ignores the on/off settings (for "Testar som"). */
  function play(cue: SoundCue, force = false): boolean {
    const preferences = deps.preferences();
    if (
      !force &&
      (!preferences.enabled || !preferences.categories[SOUND_CATEGORY_OF[cue]])
    )
      return false;
    if (preferences.volume <= 0) return false;
    const time = now();
    if (time - (lastPlayed.get(cue) ?? -Infinity) < REPEAT_GAP_MS) return false;
    const output = audio();
    if (!output) return false;
    lastPlayed.set(cue, time);
    const peak = (preferences.volume / 100) ** 2 * MAX_GAIN;
    const start = output.currentTime + 0.01;
    const { wave, notes } = CUE_NOTES[cue];
    for (const note of notes) {
      const oscillator = output.createOscillator();
      const gain = output.createGain();
      const from = start + note.at;
      const to = from + note.length;
      oscillator.type = wave;
      oscillator.frequency.setValueAtTime(note.frequency, from);
      // Quick attack and exponential fade avoid clicks at both ends.
      gain.gain.setValueAtTime(0.0001, from);
      gain.gain.exponentialRampToValueAtTime(peak, from + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, to);
      oscillator.connect(gain);
      gain.connect(output.destination);
      oscillator.start(from);
      oscillator.stop(to + 0.02);
    }
    return true;
  }

  return { play };
}

export type SoundPlayer = ReturnType<typeof createSoundPlayer>;
