import type { HotkeyScreen, HotkeyShareScreen } from '../shared/hotkeys';

/** Discorja's own processes, as `app.getAppMetrics()` lists them. */
export interface PriorityBackend {
  pids(): number[];
  set(pid: number, high: boolean): void;
}

/**
 * Raises or restores the priority of Discorja's processes (main, GPU,
 * renderer, utility). Only these processes are touched, never the game, and
 * only to "above normal": real-time classes can freeze Windows.
 */
export function applyProcessPriority(
  backend: PriorityBackend,
  value: unknown,
): boolean {
  if (value !== 'high' && value !== 'normal')
    throw new Error('Prioridade inválida.');
  let changed = false;
  for (const pid of new Set(backend.pids())) {
    try {
      backend.set(pid, value === 'high');
      changed = true;
    } catch {
      /* A process that just exited, or one Windows refuses to change. */
    }
  }
  return changed;
}

interface CaptureGrant {
  id: string;
  audio: boolean;
  expires: number;
  generation: number;
  /** Started by the global shortcut, which Chromium does not see as a gesture. */
  hotkey: boolean;
}

/** How long a press of the share shortcut stays valid at each step. */
export const HOTKEY_GESTURE_MS = 5000;

/**
 * A press of the global share shortcut is an explicit action, but it reaches
 * the page as an IPC message, so `getDisplayMedia` runs without a user
 * gesture. The main process saw the key itself: a press is bound to the screen
 * it then resolves under the mouse, and only that selection may stand in for
 * the gesture. The renderer cannot create or widen this.
 */
export class HotkeyCaptureGesture {
  private pressedUntil = 0;
  private bound: { id: string; expires: number } | null = null;

  pressed(now = Date.now()): void {
    this.pressedUntil = now + HOTKEY_GESTURE_MS;
    this.bound = null;
  }

  /** Called with the screen resolved for the shortcut. */
  bind(id: string, now = Date.now()): void {
    if (!this.pressedUntil || now > this.pressedUntil) return;
    this.pressedUntil = 0;
    this.bound = { id, expires: now + HOTKEY_GESTURE_MS };
  }

  /**
   * True for the bound screen while the press is recent, so a video-only
   * retry after the system sound fails still counts. Any other screen ends it.
   */
  claim(id: string, now = Date.now()): boolean {
    const bound = this.bound;
    if (!bound || bound.id !== id || now > bound.expires) {
      this.bound = null;
      return false;
    }
    return true;
  }
}

/** Short, one-use grants. Cancellation also invalidates an asynchronous source lookup. */
export class CaptureAuthorization {
  private selected: CaptureGrant | null = null;
  private generation = 0;

  select(
    id: string,
    audio: unknown,
    platform: string,
    now = Date.now(),
    hotkey = false,
  ): void {
    this.cancel();
    if (typeof audio !== 'boolean' || (audio && platform !== 'win32'))
      throw new Error(
        'Captura de som do computador indisponível. Use somente vídeo.',
      );
    this.selected = {
      id,
      audio,
      expires: now + 15000,
      generation: this.generation,
      hotkey,
    };
  }

  pending(now = Date.now()): boolean {
    return Boolean(this.selected && now <= this.selected.expires);
  }

  consume(audioRequested: boolean, now = Date.now()): CaptureGrant | null {
    const grant = this.selected;
    this.selected = null;
    if (!grant || now > grant.expires || (audioRequested && !grant.audio))
      return null;
    return grant;
  }

  current(grant: CaptureGrant): boolean {
    return grant.generation === this.generation && Date.now() <= grant.expires;
  }

  cancel(): void {
    this.generation++;
    this.selected = null;
  }
}

export function displayMediaPermission(
  pending: boolean,
  mediaTypes: unknown,
): boolean {
  // Device capture identifies audio/video here. Desktop capture uses an empty list.
  return pending && Array.isArray(mediaTypes) && mediaTypes.length === 0;
}

/** A screen as listed by `desktopCapturer`; `display_id` may be empty. */
export interface ScreenCandidate {
  id: string;
  display_id: string;
}

/**
 * Picks the screen the share shortcut transmits. A specific monitor that is
 * no longer connected is reported as `missing` instead of silently sharing
 * another screen; the pointer and primary choices fall back to any screen.
 */
export function resolveHotkeyScreen<T extends ScreenCandidate>(
  screens: readonly T[],
  choice: HotkeyShareScreen,
  displays: { pointer: string; primary: string },
): T | 'missing' | undefined {
  if (choice.startsWith('display:')) {
    const id = choice.slice('display:'.length);
    return screens.find((item) => item.display_id === id) ?? 'missing';
  }
  const preferred = choice === 'pointer' ? displays.pointer : displays.primary;
  return (
    screens.find((item) => item.display_id === preferred) ??
    screens.find((item) => item.display_id === displays.primary) ??
    screens[0]
  );
}

/** Monitors in Windows order, labelled the way the settings page shows them. */
export function hotkeyScreens(
  displays: ReadonlyArray<{
    id: number;
    size: { width: number; height: number };
    scaleFactor: number;
  }>,
  primaryId: number,
): HotkeyScreen[] {
  return displays.map((display, index) => {
    const width = Math.round(display.size.width * display.scaleFactor);
    const height = Math.round(display.size.height * display.scaleFactor);
    const primary = display.id === primaryId;
    return {
      id: `display:${display.id}`,
      label: `Tela ${index + 1}${primary ? ' (principal)' : ''} · ${width}×${height}`,
      primary,
    };
  });
}
