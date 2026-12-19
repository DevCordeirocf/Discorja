import {
  HOTKEY_ACTIONS,
  type HotkeyAction,
  type HotkeyBindingStatus,
  type HotkeySettings,
  type HotkeyState,
} from '../shared/hotkeys';

export interface ShortcutBackend {
  register(accelerator: string, callback: () => void): boolean;
  unregister(accelerator: string): void;
}

/** While the person records a new key, shortcuts pause for at most this long. */
export const HOTKEY_PAUSE_LIMIT_MS = 30_000;

/**
 * Registers the configured global shortcuts and reports which ones Windows
 * accepted. Only this class registers or removes Discorja's shortcuts.
 */
export class GlobalHotkeys {
  private registered: string[] = [];
  private status = {} as Record<HotkeyAction, HotkeyBindingStatus>;
  private paused = false;
  private pauseTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly backend: ShortcutBackend,
    private readonly trigger: (action: HotkeyAction) => void,
    private settings: HotkeySettings,
  ) {
    for (const action of HOTKEY_ACTIONS) this.status[action] = 'off';
  }

  state(): HotkeyState {
    return {
      settings: {
        enabled: this.settings.enabled,
        bindings: { ...this.settings.bindings },
        share: { ...this.settings.share },
      },
      status: { ...this.status },
    };
  }

  apply(settings: HotkeySettings): HotkeyState {
    this.settings = settings;
    this.register();
    return this.state();
  }

  /** Lets the settings page capture a key that is already a shortcut. */
  pause(value: boolean): void {
    clearTimeout(this.pauseTimer);
    this.pauseTimer = undefined;
    if (value === this.paused) {
      if (value) this.armPauseLimit();
      return;
    }
    this.paused = value;
    if (value) {
      this.unregisterAll();
      this.armPauseLimit();
    } else this.register();
  }

  dispose(): void {
    clearTimeout(this.pauseTimer);
    this.unregisterAll();
  }

  private armPauseLimit(): void {
    this.pauseTimer = setTimeout(
      () => this.pause(false),
      HOTKEY_PAUSE_LIMIT_MS,
    );
    this.pauseTimer.unref?.();
  }

  private register(): void {
    this.unregisterAll();
    for (const action of HOTKEY_ACTIONS) {
      const accelerator = this.settings.bindings[action];
      if (!this.settings.enabled || !accelerator) {
        this.status[action] = 'off';
        continue;
      }
      if (this.paused) continue;
      let ok = false;
      try {
        ok = this.backend.register(accelerator, () => this.trigger(action));
      } catch {
        ok = false;
      }
      this.status[action] = ok ? 'active' : 'unavailable';
      if (ok) this.registered.push(accelerator);
    }
  }

  private unregisterAll(): void {
    for (const accelerator of this.registered) {
      try {
        this.backend.unregister(accelerator);
      } catch {
        /* Already gone, for example while the app quits. */
      }
    }
    this.registered = [];
  }
}
