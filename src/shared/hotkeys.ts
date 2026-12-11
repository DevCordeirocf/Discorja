/**
 * Global shortcuts: the actions they trigger, their persisted settings and
 * the accelerator format shared by the main process and the renderer.
 */

export const HOTKEY_ACTIONS = ['share-primary', 'stop-share'] as const;

export type HotkeyAction = (typeof HOTKEY_ACTIONS)[number];

export const HOTKEY_LABELS: Record<
  HotkeyAction,
  { title: string; note: string }
> = {
  'share-primary': {
    title: 'Transmitir tela principal com áudio',
    note: 'Começa a transmitir o monitor principal, com o som do computador quando disponível.',
  },
  'stop-share': {
    title: 'Parar transmissão',
    note: 'Encerra a sua transmissão. A sala continua aberta.',
  },
};

export interface HotkeySettings {
  /** Global shortcuts stay off until the person turns them on. */
  enabled: boolean;
  /** Electron accelerator per action; an empty string means no shortcut. */
  bindings: Record<HotkeyAction, string>;
}

/** `active`: registered. `unavailable`: another program already uses it. */
export type HotkeyBindingStatus = 'off' | 'active' | 'unavailable';

export interface HotkeyState {
  settings: HotkeySettings;
  status: Record<HotkeyAction, HotkeyBindingStatus>;
}

export const DEFAULT_HOTKEYS: HotkeySettings = {
  enabled: false,
  bindings: {
    'share-primary': 'Ctrl+Alt+S',
    'stop-share': 'Ctrl+Alt+X',
  },
};

const MODIFIERS = ['Ctrl', 'Alt', 'Shift'] as const;
type Modifier = (typeof MODIFIERS)[number];

const KEY = /^(?:[A-Z]|[0-9]|F(?:[1-9]|1[0-9]|2[0-4]))$/;

/**
 * Ctrl+Alt is AltGr on Windows. On ABNT2 and other layouts these keys type
 * characters with AltGr, so a global shortcut would stop people typing them.
 */
const ALTGR_KEYS = new Set(['Q', 'W', 'E', 'C', ...'0123456789']);

export class HotkeyError extends Error {}

export function isHotkeyAction(value: unknown): value is HotkeyAction {
  return (
    typeof value === 'string' &&
    (HOTKEY_ACTIONS as readonly string[]).includes(value)
  );
}

/**
 * Returns the canonical accelerator (`Ctrl+Alt+S`), `''` for no shortcut,
 * or throws a `HotkeyError` with a message for the person.
 */
export function normalizeAccelerator(value: unknown): string {
  if (value === '') return '';
  if (typeof value !== 'string' || value.length > 40)
    throw new HotkeyError('Atalho inválido.');
  const parts = value.split('+').map((part) => part.trim());
  const key = parts.pop()?.toUpperCase() ?? '';
  const modifiers = new Set<Modifier>();
  for (const part of parts) {
    const modifier = MODIFIERS.find(
      (name) => name.toLowerCase() === part.toLowerCase(),
    );
    if (!modifier || modifiers.has(modifier))
      throw new HotkeyError('Atalho inválido.');
    modifiers.add(modifier);
  }
  if (!KEY.test(key))
    throw new HotkeyError('Use uma letra, um número ou uma tecla de F1 a F24.');
  if (!modifiers.has('Ctrl') && !modifiers.has('Alt'))
    throw new HotkeyError('Combine a tecla com Ctrl ou Alt.');
  if (
    modifiers.has('Ctrl') &&
    modifiers.has('Alt') &&
    !modifiers.has('Shift') &&
    ALTGR_KEYS.has(key)
  )
    throw new HotkeyError(
      'Essa combinação equivale a AltGr e atrapalharia a digitação. Acrescente Shift ou escolha outra tecla.',
    );
  if (key === 'F4' && modifiers.has('Alt'))
    throw new HotkeyError('Alt+F4 é reservado pelo Windows.');
  return [...MODIFIERS.filter((name) => modifiers.has(name)), key].join('+');
}

/** Validates settings received from the renderer; throws on any problem. */
export function validateHotkeySettings(value: unknown): HotkeySettings {
  if (!value || typeof value !== 'object')
    throw new HotkeyError('Configuração de atalhos inválida.');
  const { enabled, bindings } = value as Record<string, unknown>;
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
  return { enabled, bindings: result };
}

/** Reads stored settings; anything unreadable falls back to the defaults. */
export function parseStoredHotkeys(value: unknown): HotkeySettings {
  try {
    return validateHotkeySettings(value);
  } catch {
    return {
      enabled: DEFAULT_HOTKEYS.enabled,
      bindings: { ...DEFAULT_HOTKEYS.bindings },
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
    /^(F(?:[1-9]|1[0-9]|2[0-4]))$/.exec(event.code)?.[1];
  if (!key)
    return {
      kind: 'invalid',
      message: 'Use uma letra, um número ou uma tecla de F1 a F24.',
    };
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

/** The keys of an accelerator, for display and screen readers. */
export function acceleratorKeys(accelerator: string): string[] {
  return accelerator ? accelerator.split('+') : [];
}
