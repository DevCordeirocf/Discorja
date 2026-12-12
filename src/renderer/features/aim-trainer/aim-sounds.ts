/**
 * Short synthesized sounds for "Treino de mira". They follow the app's sound
 * settings: off when sounds are off, and scaled by the same volume.
 */

/** `pop` and `clear` are used by "Quadro da sala". */
export type AimSound =
  'start' | 'hit' | 'miss' | 'end' | 'record' | 'pop' | 'clear';

const MAX_GAIN = 0.16;

interface Note {
  frequency: number;
  at: number;
  length: number;
  type: OscillatorType;
  gain: number;
}

/** Hits climb a major scale as the combo grows, up to an octave. */
const SCALE = [0, 2, 4, 5, 7, 9, 11, 12];

function notes(sound: AimSound, combo: number): Note[] {
  if (sound === 'hit') {
    const step = SCALE[Math.min(combo - 1, SCALE.length - 1)] ?? 0;
    const frequency = 660 * 2 ** (step / 12);
    return [
      { frequency, at: 0, length: 0.09, type: 'triangle', gain: 1 },
      {
        frequency: frequency * 2,
        at: 0,
        length: 0.05,
        type: 'sine',
        gain: 0.3,
      },
    ];
  }
  if (sound === 'pop')
    return [
      {
        frequency: 900 + Math.random() * 300,
        at: 0,
        length: 0.045,
        type: 'sine',
        gain: 0.35,
      },
    ];
  if (sound === 'clear')
    return [
      { frequency: 660, at: 0, length: 0.08, type: 'triangle', gain: 0.6 },
      { frequency: 440, at: 0.07, length: 0.08, type: 'triangle', gain: 0.6 },
      { frequency: 330, at: 0.14, length: 0.14, type: 'triangle', gain: 0.6 },
    ];
  if (sound === 'miss')
    return [{ frequency: 180, at: 0, length: 0.08, type: 'sine', gain: 0.5 }];
  if (sound === 'start')
    return [
      { frequency: 523, at: 0, length: 0.08, type: 'triangle', gain: 0.7 },
      { frequency: 784, at: 0.08, length: 0.12, type: 'triangle', gain: 0.7 },
    ];
  if (sound === 'end')
    return [
      { frequency: 784, at: 0, length: 0.1, type: 'triangle', gain: 0.7 },
      { frequency: 523, at: 0.1, length: 0.18, type: 'triangle', gain: 0.7 },
    ];
  return [523, 659, 784, 1047].map((frequency, index) => ({
    frequency,
    at: index * 0.08,
    length: 0.16,
    type: 'triangle' as const,
    gain: 0.8,
  }));
}

export function createAimSounds(options: {
  preferences: () => { enabled: boolean; volume: number };
  createContext?: () => AudioContext;
}) {
  let context: AudioContext | null = null;
  return {
    play(sound: AimSound, combo = 1): void {
      const { enabled, volume } = options.preferences();
      if (!enabled || volume <= 0) return;
      try {
        context ??= options.createContext?.() ?? new AudioContext();
        if (context.state === 'suspended') void context.resume();
        const level = (volume / 100) ** 2 * MAX_GAIN;
        const start = context.currentTime;
        for (const note of notes(sound, combo)) {
          const oscillator = context.createOscillator();
          const gain = context.createGain();
          oscillator.type = note.type;
          oscillator.frequency.setValueAtTime(note.frequency, start + note.at);
          gain.gain.setValueAtTime(0.0001, start + note.at);
          gain.gain.exponentialRampToValueAtTime(
            Math.max(0.0001, level * note.gain),
            start + note.at + 0.008,
          );
          gain.gain.exponentialRampToValueAtTime(
            0.0001,
            start + note.at + note.length,
          );
          oscillator.connect(gain).connect(context.destination);
          oscillator.start(start + note.at);
          oscillator.stop(start + note.at + note.length + 0.02);
        }
      } catch {
        /* Sound is optional; the game keeps going without it. */
      }
    },
  };
}
