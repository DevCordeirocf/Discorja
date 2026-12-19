/** Chromium reports a system sound that Windows did not start this way. */
export function systemAudioStartFailed(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'NotReadableError';
}

export const AUDIO_DROPPED_MESSAGE =
  'O Windows não liberou o som do computador. A transmissão começou só com vídeo.';

/**
 * Captures with the system sound and, if only that fails to start, tries once
 * more with video alone, so the sound never stops the screen from going out.
 * Any other failure, or one without sound requested, is passed on as it is.
 */
export async function acquireWithAudioFallback<T>(options: {
  withAudio: boolean;
  acquire(withAudio: boolean): Promise<T>;
  isCurrent(): boolean;
  onAudioDropped(): void;
}): Promise<T> {
  const { withAudio, acquire, isCurrent, onAudioDropped } = options;
  try {
    return await acquire(withAudio);
  } catch (error) {
    if (!withAudio || !systemAudioStartFailed(error) || !isCurrent())
      throw error;
  }
  const result = await acquire(false);
  if (result) onAudioDropped();
  return result;
}
