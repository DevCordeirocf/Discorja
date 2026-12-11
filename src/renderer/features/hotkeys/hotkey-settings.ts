import {
  acceleratorFromKeyboard,
  DEFAULT_HOTKEYS,
  HOTKEY_ACTIONS,
  HOTKEY_LABELS,
  validateHotkeySettings,
  type HotkeyAction,
  type HotkeyBindingStatus,
  type HotkeySettings,
} from '../../../shared/hotkeys';
import type { DiscorjaAPI } from '../../../shared/protocol';

type Notify = (message: string, kind?: 'error' | 'info' | 'success') => void;

export interface HotkeySettingsView {
  available: boolean;
  settings: HotkeySettings;
  status: Record<HotkeyAction, HotkeyBindingStatus>;
  recording: HotkeyAction | null;
  saving: boolean;
}

/** Recording gives up on its own, like the pause in the main process. */
const RECORDING_LIMIT_MS = 30_000;

const offStatus = (): Record<HotkeyAction, HotkeyBindingStatus> =>
  Object.fromEntries(HOTKEY_ACTIONS.map((action) => [action, 'off'])) as Record<
    HotkeyAction,
    HotkeyBindingStatus
  >;

/**
 * State of Configurações › Atalhos: loads and saves the shortcuts through the
 * desktop API and records a new combination from the keyboard.
 */
export function createHotkeySettings(deps: {
  api: DiscorjaAPI | undefined;
  notify: Notify;
  render(): void;
  focus(selector: string): void;
  target?: Window;
}) {
  const target = deps.target ?? window;
  let available = false;
  let settings: HotkeySettings = {
    enabled: DEFAULT_HOTKEYS.enabled,
    bindings: { ...DEFAULT_HOTKEYS.bindings },
  };
  let status = offStatus();
  let recording: HotkeyAction | null = null;
  let saving = false;
  let recordingTimer: ReturnType<typeof setTimeout> | undefined;

  const recordButton = (action: HotkeyAction) =>
    `[data-action="record-hotkey"][data-hotkey="${action}"]`;

  function warnUnavailable(): void {
    const taken = HOTKEY_ACTIONS.filter(
      (action) => status[action] === 'unavailable',
    );
    if (taken.length)
      deps.notify(
        `Outro programa já usa o atalho de “${HOTKEY_LABELS[taken[0]].title}”. Escolha outra combinação.`,
        'error',
      );
  }

  async function load(): Promise<void> {
    if (!deps.api) return;
    try {
      const state = await deps.api.getHotkeys();
      settings = state.settings;
      status = state.status;
      available = true;
      deps.render();
      warnUnavailable();
    } catch {
      available = false;
    }
  }

  async function save(next: HotkeySettings): Promise<boolean> {
    if (!deps.api || saving) return false;
    let valid: HotkeySettings;
    try {
      valid = validateHotkeySettings(next);
    } catch (error) {
      deps.notify(
        error instanceof Error ? error.message : 'Atalho inválido.',
        'error',
      );
      return false;
    }
    saving = true;
    deps.render();
    try {
      const state = await deps.api.saveHotkeys(valid);
      settings = state.settings;
      status = state.status;
      warnUnavailable();
      return true;
    } catch {
      deps.notify('Não foi possível salvar os atalhos.', 'error');
      return false;
    } finally {
      saving = false;
      deps.render();
    }
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (!recording) return;
    // Tab keeps moving focus, so the keyboard is never trapped here.
    if (event.code === 'Tab' && !event.ctrlKey && !event.altKey) {
      stopRecording(false);
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat) return;
    if (
      event.code === 'Escape' &&
      !event.ctrlKey &&
      !event.altKey &&
      !event.shiftKey
    ) {
      stopRecording(true);
      return;
    }
    const result = acceleratorFromKeyboard(event);
    if (result.kind === 'pending') return;
    if (result.kind === 'invalid') {
      deps.notify(result.message, 'error');
      return;
    }
    const action = recording;
    const other = HOTKEY_ACTIONS.find(
      (item) =>
        item !== action && settings.bindings[item] === result.accelerator,
    );
    if (other) {
      deps.notify(
        `Essa combinação já é usada em “${HOTKEY_LABELS[other].title}”.`,
        'error',
      );
      return;
    }
    stopRecording(false);
    void save({
      ...settings,
      bindings: { ...settings.bindings, [action]: result.accelerator },
    }).then(() => deps.focus(recordButton(action)));
  }

  function onPointerDown(event: PointerEvent): void {
    if (!recording) return;
    const element = event.target instanceof Element ? event.target : null;
    if (element?.closest(recordButton(recording))) return;
    stopRecording(false);
  }

  const onBlur = () => stopRecording(false);

  function stopRecording(restoreFocus: boolean): void {
    const action = recording;
    if (!action) return;
    recording = null;
    clearTimeout(recordingTimer);
    target.removeEventListener('keydown', onKeyDown, true);
    target.removeEventListener('pointerdown', onPointerDown, true);
    target.removeEventListener('blur', onBlur);
    void deps.api?.pauseHotkeys(false).catch(() => undefined);
    deps.render();
    if (restoreFocus) deps.focus(recordButton(action));
  }

  function startRecording(action: HotkeyAction): void {
    if (!available || saving) return;
    if (recording === action) {
      stopRecording(true);
      return;
    }
    stopRecording(false);
    recording = action;
    // A shortcut that is already registered would never reach this window.
    void deps.api?.pauseHotkeys(true).catch(() => undefined);
    target.addEventListener('keydown', onKeyDown, true);
    target.addEventListener('pointerdown', onPointerDown, true);
    target.addEventListener('blur', onBlur);
    recordingTimer = setTimeout(() => stopRecording(false), RECORDING_LIMIT_MS);
    deps.render();
    deps.focus(recordButton(action));
  }

  return {
    load,
    view: (): HotkeySettingsView => ({
      available,
      settings,
      status,
      recording,
      saving,
    }),
    startRecording,
    cancelRecording: () => stopRecording(false),
    setEnabled: (enabled: boolean) => {
      stopRecording(false);
      void save({ ...settings, enabled });
    },
    clear: (action: HotkeyAction) => {
      stopRecording(false);
      void save({
        ...settings,
        bindings: { ...settings.bindings, [action]: '' },
      });
    },
    restoreDefaults: () => {
      stopRecording(false);
      void save({ ...settings, bindings: { ...DEFAULT_HOTKEYS.bindings } });
    },
  };
}

export type HotkeySettingsController = ReturnType<typeof createHotkeySettings>;
