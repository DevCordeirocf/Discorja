/**
 * Global shortcuts: the actions they trigger, their persisted settings and
 * the accelerator format shared by the main process and the renderer.
 */

export const HOTKEY_ACTIONS = ['toggle-share'] as const;

export type HotkeyAction = (typeof HOTKEY_ACTIONS)[number];

export const HOTKEY_LABELS: Record<
  HotkeyAction,
  { title: string; note: string }
> = {
  'toggle-share': {
    title: 'Ligar ou desligar a transmissão',
    note: 'Inicia a transmissão com a tela e o áudio escolhidos abaixo. Pressione de novo para parar.',
  },
};

/**
 * Which screen the share shortcut transmits: the one under the mouse, the
 * primary one, or a specific monitor by its Windows display id.
 */
export type HotkeyShareScreen = 'pointer' | 'primary' | `display:${string}`;

/** System sound for the share shortcut; `exclude-discord` filters Discord out. */
export type HotkeyShareAudio = 'system' | 'exclude-discord' | 'none';

export const HOTKEY_SHARE_AUDIO: readonly HotkeyShareAudio[] = [
  'system',
  'exclude-discord',
  'none',
];

export interface HotkeyShareOptions {
  screen: HotkeyShareScreen;
  /** How a specific monitor was shown when chosen, for the "missing" error. */
  screenLabel?: string;
  audio: HotkeyShareAudio;
}

export interface HotkeySettings {
  /** Global shortcuts stay off until the person turns them on. */
  enabled: boolean;
  /** Electron accelerator per action; an empty string means no shortcut. */
  bindings: Record<HotkeyAction, string>;
  /** What the share shortcut transmits. */
  share: HotkeyShareOptions;
}

/** A connected monitor the share shortcut can be set to. */
export interface HotkeyScreen {
  /** `display:<id>`, as stored in `HotkeyShareOptions.screen`. */
  id: `display:${string}`;
  label: string;
  primary: boolean;
}

/** Result of resolving the shortcut's screen in the main process. */
export type HotkeySourceResult =
  | { ok: true; source: import('./protocol.js').CaptureSource }
  | { ok: false; reason: 'screen-missing'; label: string };

/** `active`: registered. `unavailable`: another program already uses it. */
export type HotkeyBindingStatus = 'off' | 'active' | 'unavailable';

export interface HotkeyState {
  settings: HotkeySettings;
  status: Record<HotkeyAction, HotkeyBindingStatus>;
}

export const DEFAULT_SHARE_OPTIONS: HotkeyShareOptions = {
  screen: 'pointer',
  audio: 'system',
};

export const DEFAULT_HOTKEYS: HotkeySettings = {
  enabled: false,
  bindings: { 'toggle-share': 'Ctrl+Alt+S' },
  share: DEFAULT_SHARE_OPTIONS,
};

const DISPLAY_SCREEN = /^display:[0-9]{1,20}$/;

/** Label for a monitor that is not connected (or was saved without one). */
export const MISSING_SCREEN_LABEL = 'Tela escolhida';

/** The share options, or the defaults when `value` is absent; throws if invalid. */
export function validateShareOptions(value: unknown): HotkeyShareOptions {
  if (value === undefined) return { ...DEFAULT_SHARE_OPTIONS };
  if (!value || typeof value !== 'object')
    throw new HotkeyError('Opções do atalho inválidas.');
  const { screen, screenLabel, audio } = value as Record<string, unknown>;
  const validScreen =
    screen === 'pointer' ||
    screen === 'primary' ||
    (typeof screen === 'string' && DISPLAY_SCREEN.test(screen));
  if (
    !validScreen ||
    !HOTKEY_SHARE_AUDIO.includes(audio as HotkeyShareAudio) ||
    (screenLabel !== undefined &&
      (typeof screenLabel !== 'string' || screenLabel.length > 80))
  )
    throw new HotkeyError('Opções do atalho inválidas.');
  const options: HotkeyShareOptions = {
    screen: screen as HotkeyShareScreen,
    audio: audio as HotkeyShareAudio,
  };
  if (options.screen.startsWith('display:'))
    options.screenLabel =
      (screenLabel as string | undefined)?.trim() || MISSING_SCREEN_LABEL;
  return options;
}

const MODIFIERS = ['Ctrl', 'Alt', 'Shift'] as const;
type Modifier = (typeof MODIFIERS)[number];

/** Keys by their Electron accelerator name, with the text shown to people. */
const NAMED_KEYS: Record<string, string> = {
  Space: 'Espaço',
  Enter: 'Enter',
  Backspace: 'Backspace',
  Delete: 'Delete',
  Insert: 'Insert',
  Home: 'Home',
  End: 'End',
  PageUp: 'Page Up',
  PageDown: 'Page Down',
  Up: '↑',
  Down: '↓',
  Left: '←',
  Right: '→',
  Tab: 'Tab',
  Escape: 'Esc',
  PrintScreen: 'Print Screen',
  Scrolllock: 'Scroll Lock',
  numadd: 'Num +',
  numsub: 'Num −',
  nummult: 'Num *',
  numdiv: 'Num /',
  numdec: 'Num ,',
  MediaPlayPause: 'Play/Pause',
  MediaNextTrack: 'Próxima faixa',
  MediaPreviousTrack: 'Faixa anterior',
  MediaStop: 'Parar mídia',
  VolumeUp: 'Volume +',
  VolumeDown: 'Volume −',
  VolumeMute: 'Mudo',
};
for (let digit = 0; digit <= 9; digit++)
  NAMED_KEYS[`num${digit}`] = `Num ${digit}`;

/** Names read by screen readers where the visible label is a symbol. */
const SPOKEN_KEYS: Record<string, string> = {
  Up: 'seta para cima',
  Down: 'seta para baixo',
  Left: 'seta para a esquerda',
  Right: 'seta para a direita',
  numsub: 'Num menos',
  VolumeDown: 'Volume menos',
};

/** Physical keys (`KeyboardEvent.code`) that are not letters, digits or F-keys. */
const CODE_KEYS: Record<string, string> = {
  Space: 'Space',
  Enter: 'Enter',
  NumpadEnter: 'Enter',
  Backspace: 'Backspace',
  Delete: 'Delete',
  Insert: 'Insert',
  Home: 'Home',
  End: 'End',
  PageUp: 'PageUp',
  PageDown: 'PageDown',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  Tab: 'Tab',
  Escape: 'Escape',
  PrintScreen: 'PrintScreen',
  ScrollLock: 'Scrolllock',
  NumpadAdd: 'numadd',
  NumpadSubtract: 'numsub',
  NumpadMultiply: 'nummult',
  NumpadDivide: 'numdiv',
  NumpadDecimal: 'numdec',
  MediaPlayPause: 'MediaPlayPause',
  MediaTrackNext: 'MediaNextTrack',
  MediaTrackPrevious: 'MediaPreviousTrack',
  MediaStop: 'MediaStop',
  AudioVolumeUp: 'VolumeUp',
  AudioVolumeDown: 'VolumeDown',
  AudioVolumeMute: 'VolumeMute',
};

const SIMPLE_KEY = /^(?:[A-Z]|[0-9]|F(?:[1-9]|1[0-9]|2[0-4]))$/;
const FUNCTION_KEY = /^F(?:[1-9]|1[0-9]|2[0-4])$/;

/** Canonical key name, matched without regard to case, or `undefined`. */
function canonicalKey(value: string): string | undefined {
  const upper = value.toUpperCase();
  if (SIMPLE_KEY.test(upper)) return upper;
  return Object.keys(NAMED_KEYS).find(
    (name) => name.toLowerCase() === value.toLowerCase(),
  );
}

/**
 * Ctrl+Alt is AltGr on Windows. On ABNT2 and other layouts these keys type
 * characters with AltGr, so a global shortcut would stop people typing them.
 */
const ALTGR_KEYS = new Set(['Q', 'W', 'E', 'C', ...'0123456789']);

const UNSUPPORTED_KEY =
  'Essa tecla não pode ser usada como atalho. Teclas de pontuação e a tecla Windows não são aceitas.';

export class HotkeyError extends Error {}

export function isHotkeyAction(value: unknown): value is HotkeyAction {
  return (
    typeof value === 'string' &&
    (HOTKEY_ACTIONS as readonly string[]).includes(value)
  );
}

/**
 * Returns the canonical accelerator (`Ctrl+Alt+S`, `F9`, `MediaPlayPause`),
 * `''` for no shortcut, or throws a `HotkeyError` with a message for the
 * person. Any supported key may be used alone; only combinations Windows
 * keeps for itself are refused.
 */
export function normalizeAccelerator(value: unknown): string {
  if (value === '') return '';
  if (typeof value !== 'string' || value.length > 40)
    throw new HotkeyError('Atalho inválido.');
  const parts = value.split('+').map((part) => part.trim());
  const key = canonicalKey(parts.pop() ?? '');
  const modifiers = new Set<Modifier>();
  for (const part of parts) {
    const modifier = MODIFIERS.find(
      (name) => name.toLowerCase() === part.toLowerCase(),
    );
    if (!modifier || modifiers.has(modifier))
      throw new HotkeyError(modifier ? 'Atalho inválido.' : UNSUPPORTED_KEY);
    modifiers.add(modifier);
  }
  if (!key) throw new HotkeyError(UNSUPPORTED_KEY);
  const ctrl = modifiers.has('Ctrl');
  const alt = modifiers.has('Alt');
  if ((key === 'Tab' || key === 'Escape') && !modifiers.size)
    throw new HotkeyError(
      'Tab e Esc sozinhos ficam livres para navegar. Combine com Ctrl, Alt ou Shift.',
    );
  if (
    (alt && (key === 'F4' || key === 'Tab' || key === 'Escape')) ||
    (ctrl && key === 'Escape') ||
    (ctrl && alt && key === 'Delete')
  )
    throw new HotkeyError('Essa combinação é reservada pelo Windows.');
  return [...MODIFIERS.filter((name) => modifiers.has(name)), key].join('+');
}

/**
 * A note for accelerators that work but take a key away from typing or from
 * other programs. Returns `undefined` when there is nothing to warn about.
 */
export function hotkeyWarning(accelerator: string): string | undefined {
  if (!accelerator) return undefined;
  const parts = accelerator.split('+');
  const key = parts.pop()!;
  const ctrl = parts.includes('Ctrl');
  const alt = parts.includes('Alt');
  const shift = parts.includes('Shift');
  if (ctrl && alt && !shift && ALTGR_KEYS.has(key))
    return 'Ctrl+Alt com essa tecla equivale a AltGr: em teclados ABNT2 o caractere dela deixa de ser digitado enquanto o atalho estiver ativo.';
  if (!ctrl && !alt && !FUNCTION_KEY.test(key))
    return 'Enquanto o atalho estiver ativo, essa tecla deixa de funcionar nos outros programas, inclusive para digitar.';
  return undefined;
}

/** Validates settings received from the renderer; throws on any problem. */
export function validateHotkeySettings(value: unknown): HotkeySettings {
  if (!value || typeof value !== 'object')
    throw new HotkeyError('Configuração de atalhos inválida.');
  const { enabled, bindings, share } = value as Record<string, unknown>;
  if (typeof enabled !== 'boolean' || !bindings || typeof bindings !== 'object')
    throw new HotkeyError('Configuração de atalhos inválida.');
  const input = bindings as Record<string, unknown>;
  if (Object.keys(input).some((key) => !isHotkeyAction(key)))
    throw new HotkeyError('Configuração de atalhos inválida.');
  const result = {} as Record<HotkeyAction, string>;
  const used = new Set<string>();
  for (const action of HOTKEY_ACTIONS) {
    const accelerator = normalizeAccelerator(input[action] ?? '');
    if (accelerator && used.has(accelerator))
      throw new HotkeyError('Cada atalho precisa de uma combinação diferente.');
    if (accelerator) used.add(accelerator);
    result[action] = accelerator;
  }
  return { enabled, bindings: result, share: validateShareOptions(share) };
}

/**
 * Version 0.x kept separate "share primary screen" and "stop" shortcuts; the
 * first becomes the toggle, so people keep the combination they chose.
 */
function migrateStored(value: unknown): unknown {
  if (!value || typeof value !== 'object') return value;
  const { enabled, bindings } = value as Record<string, unknown>;
  if (!bindings || typeof bindings !== 'object') return value;
  const old = bindings as Record<string, unknown>;
  if (!('share-primary' in old) || 'toggle-share' in old) return value;
  return { enabled, bindings: { 'toggle-share': old['share-primary'] } };
}

/** Reads stored settings; anything unreadable falls back to the defaults. */
export function parseStoredHotkeys(value: unknown): HotkeySettings {
  try {
    return validateHotkeySettings(migrateStored(value));
  } catch {
    return {
      enabled: DEFAULT_HOTKEYS.enabled,
      bindings: { ...DEFAULT_HOTKEYS.bindings },
      share: { ...DEFAULT_SHARE_OPTIONS },
    };
  }
}

/**
 * Turns a key press into an accelerator. Physical keys (`event.code`) keep the
 * result independent of the keyboard layout. `pending` means only modifiers.
 */
export function acceleratorFromKeyboard(event: {
  code: string;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
}):
  | { kind: 'pending' }
  | { kind: 'done'; accelerator: string }
  | { kind: 'invalid'; message: string } {
  if (
    /^(Control|Alt|Shift|Meta|OS)(Left|Right)?$/.test(event.code) ||
    event.code === 'AltGraph'
  )
    return { kind: 'pending' };
  if (event.metaKey)
    return {
      kind: 'invalid',
      message: 'A tecla Windows é reservada pelo sistema.',
    };
  const key =
    /^Key([A-Z])$/.exec(event.code)?.[1] ??
    /^Digit([0-9])$/.exec(event.code)?.[1] ??
    /^(F(?:[1-9]|1[0-9]|2[0-4]))$/.exec(event.code)?.[1] ??
    /^Numpad([0-9])$/.exec(event.code)?.[1]?.replace(/^/, 'num') ??
    CODE_KEYS[event.code];
  if (!key) return { kind: 'invalid', message: UNSUPPORTED_KEY };
  const parts = [
    event.ctrlKey && 'Ctrl',
    event.altKey && 'Alt',
    event.shiftKey && 'Shift',
    key,
  ].filter(Boolean);
  try {
    return { kind: 'done', accelerator: normalizeAccelerator(parts.join('+')) };
  } catch (error) {
    return {
      kind: 'invalid',
      message: error instanceof Error ? error.message : 'Atalho inválido.',
    };
  }
}

/** The keys of an accelerator as shown to people. */
export function acceleratorKeys(accelerator: string): string[] {
  return accelerator
    ? accelerator.split('+').map((part) => NAMED_KEYS[part] ?? part)
    : [];
}

/** The keys of an accelerator for screen readers. */
export function acceleratorSpoken(accelerator: string): string {
  return accelerator
    .split('+')
    .map((part) => SPOKEN_KEYS[part] ?? NAMED_KEYS[part] ?? part)
    .join(' + ');
}
