import type { HotkeyAction } from '../../../shared/hotkeys';
import type { CaptureSource, DiscorjaAPI } from '../../../shared/protocol';

type Notify = (message: string, kind?: 'error' | 'info' | 'success') => void;

/** Why the person cannot start a transmission right now, or `ready`. */
export type ShareReadiness = 'ready' | 'no-room' | 'not-host' | 'busy';

export interface HotkeyRunnerDeps {
  api: DiscorjaAPI | undefined;
  readiness(): ShareReadiness;
  isSharing(): boolean;
  systemAudioSupported(): boolean;
  /** Selects the source and audio options, closing the source picker. */
  prepareSource(source: CaptureSource, includeSystemAudio: boolean): void;
  startSharing(): Promise<void>;
  stopSharing(): void;
  notify: Notify;
}

const READINESS_TEXT: Record<Exclude<ShareReadiness, 'ready'>, string> = {
  'no-room': 'Entre em uma sala para transmitir pelo atalho.',
  'not-host': 'Somente quem transmite nesta sala pode usar este atalho.',
  busy: 'Aguarde a ação atual terminar e tente o atalho de novo.',
};

/**
 * Runs the action of a global shortcut through the same capture flow as the
 * buttons, so role, busy state and publisher limits are still checked there.
 * The single shortcut starts a transmission of the screen under the mouse,
 * or stops the one already running.
 */
export function createHotkeyRunner(deps: HotkeyRunnerDeps) {
  let starting = false;

  async function start(): Promise<void> {
    const readiness = deps.readiness();
    if (readiness !== 'ready') {
      deps.notify(READINESS_TEXT[readiness], 'info');
      return;
    }
    starting = true;
    try {
      let source: CaptureSource;
      try {
        source = await deps.api!.getPointerScreenSource();
      } catch {
        deps.notify(
          'Não foi possível encontrar a tela para transmitir.',
          'error',
        );
        return;
      }
      // The room or role may have changed while Windows listed the screens.
      if (deps.isSharing() || deps.readiness() !== 'ready') return;
      const audio = deps.systemAudioSupported();
      deps.prepareSource(source, audio);
      await deps.startSharing();
      if (deps.isSharing())
        deps.notify(
          audio
            ? 'Transmitindo a tela onde está o mouse, com áudio.'
            : 'Transmitindo a tela onde está o mouse.',
          'success',
        );
    } finally {
      starting = false;
    }
  }

  function stop(): void {
    deps.stopSharing();
    deps.notify('O compartilhamento parou. Sua sala continua aberta.');
  }

  return {
    async run(action: HotkeyAction): Promise<void> {
      if (action !== 'toggle-share' || starting || !deps.api) return;
      if (deps.isSharing()) stop();
      else await start();
    },
  };
}
