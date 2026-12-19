import type { HotkeyAction, HotkeyShareOptions } from '../../../shared/hotkeys';
import type { CaptureSource, DiscorjaAPI } from '../../../shared/protocol';

type Notify = (message: string, kind?: 'error' | 'info' | 'success') => void;

/** Why the person cannot start a transmission right now, or `ready`. */
export type ShareReadiness = 'ready' | 'no-room' | 'not-host' | 'busy';

export interface HotkeyRunnerDeps {
  api: DiscorjaAPI | undefined;
  readiness(): ShareReadiness;
  isSharing(): boolean;
  systemAudioSupported(): boolean;
  /** Whether the transmission that started carries the system sound. */
  sharingAudio(): boolean;
  /** What the shortcut transmits, from Configurações › Atalhos. */
  shareOptions(): HotkeyShareOptions;
  /** Selects the source and audio options, closing the source picker. */
  prepareSource(
    source: CaptureSource,
    audio: { system: boolean; excludeDiscord: boolean },
  ): void;
  startSharing(): Promise<void>;
  stopSharing(): void;
  notify: Notify;
}

const WHERE: Record<'pointer' | 'primary', string> = {
  pointer: 'a tela onde está o mouse',
  primary: 'a tela principal',
};

const READINESS_TEXT: Record<Exclude<ShareReadiness, 'ready'>, string> = {
  'no-room': 'Entre em uma sala para transmitir pelo atalho.',
  'not-host': 'Somente quem transmite nesta sala pode usar este atalho.',
  busy: 'Aguarde a ação atual terminar e tente o atalho de novo.',
};

/**
 * Runs the action of a global shortcut through the same capture flow as the
 * buttons, so role, busy state and publisher limits are still checked there.
 * The single shortcut starts a transmission of the screen and sound chosen in
 * its settings, or stops the one already running. A chosen monitor that is no
 * longer connected is an error, never a silent switch to another screen.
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
      const options = deps.shareOptions();
      let source: CaptureSource;
      try {
        const result = await deps.api!.getHotkeyScreenSource();
        if (!result.ok) {
          deps.notify(
            `A tela escolhida para o atalho (${result.label}) não está mais disponível. Escolha outra em Configurações › Atalhos.`,
            'error',
          );
          return;
        }
        source = result.source;
      } catch {
        deps.notify(
          'Não foi possível encontrar a tela para transmitir.',
          'error',
        );
        return;
      }
      // The room or role may have changed while Windows listed the screens.
      if (deps.isSharing() || deps.readiness() !== 'ready') return;
      const system = options.audio !== 'none' && deps.systemAudioSupported();
      deps.prepareSource(source, {
        system,
        excludeDiscord: system && options.audio === 'exclude-discord',
      });
      await deps.startSharing();
      if (!deps.isSharing()) return;
      const where = options.screen.startsWith('display:')
        ? `a ${options.screenLabel ?? 'tela escolhida'}`
        : WHERE[options.screen as 'pointer' | 'primary'];
      const sound = !deps.sharingAudio()
        ? ''
        : options.audio === 'exclude-discord'
          ? ', com áudio sem o Discord'
          : ', com áudio';
      deps.notify(`Transmitindo ${where}${sound}.`, 'success');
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
