import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  acceleratorFromKeyboard,
  DEFAULT_HOTKEYS,
  isHotkeyAction,
  normalizeAccelerator,
  parseStoredHotkeys,
  validateHotkeySettings,
  type HotkeyState,
} from '../src/shared/hotkeys';
import { GlobalHotkeys, HOTKEY_PAUSE_LIMIT_MS } from '../src/electron/hotkeys';
import {
  createHotkeyRunner,
  createHotkeySettings,
  type HotkeyRunnerDeps,
} from '../src/renderer/features/hotkeys';
import { HotkeySettingsPanel } from '../src/renderer/views/hotkeys-settings';
import type { DiscorjaAPI } from '../src/shared/protocol';

afterEach(() => vi.useRealTimers());

const key = (
  code: string,
  mods: Partial<
    Record<'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey', boolean>
  > = {},
) => ({
  code,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  metaKey: false,
  ...mods,
});

describe('Formato dos atalhos', () => {
  it('normaliza a ordem e a grafia das teclas', () => {
    expect(normalizeAccelerator('alt+ctrl+s')).toBe('Ctrl+Alt+S');
    expect(normalizeAccelerator('Shift+Ctrl+f9')).toBe('Ctrl+Shift+F9');
    expect(normalizeAccelerator('')).toBe('');
  });

  it('recusa teclas soltas, Windows, AltGr de digitação e entradas estranhas', () => {
    for (const value of [
      'S',
      'Shift+S',
      'Super+S',
      'Ctrl+Ctrl+S',
      'Ctrl+Tab',
      'Ctrl+Alt+Q',
      'Ctrl+Alt+2',
      'Alt+F4',
      'Ctrl+F25',
      'x'.repeat(41),
      null,
      42,
    ])
      expect(() => normalizeAccelerator(value)).toThrow();
    expect(normalizeAccelerator('Ctrl+Alt+Shift+Q')).toBe('Ctrl+Alt+Shift+Q');
  });

  it('valida a configuração inteira e impede combinações repetidas', () => {
    expect(
      validateHotkeySettings({
        enabled: true,
        bindings: { 'share-primary': 'ctrl+alt+s', 'stop-share': '' },
      }),
    ).toEqual({
      enabled: true,
      bindings: { 'share-primary': 'Ctrl+Alt+S', 'stop-share': '' },
    });
    for (const value of [
      null,
      { enabled: 'sim', bindings: {} },
      { enabled: true },
      { enabled: true, bindings: { outro: 'Ctrl+Alt+S' } },
      {
        enabled: true,
        bindings: { 'share-primary': 'Ctrl+Alt+S', 'stop-share': 'Alt+Ctrl+S' },
      },
    ])
      expect(() => validateHotkeySettings(value)).toThrow();
  });

  it('volta ao padrão desativado quando o arquivo salvo é inválido', () => {
    expect(parseStoredHotkeys(undefined)).toEqual(DEFAULT_HOTKEYS);
    expect(parseStoredHotkeys({ enabled: true, bindings: 'x' })).toEqual(
      DEFAULT_HOTKEYS,
    );
    expect(DEFAULT_HOTKEYS.enabled).toBe(false);
    expect(isHotkeyAction('share-primary')).toBe(true);
    expect(isHotkeyAction('shell')).toBe(false);
  });

  it('converte teclas físicas em atalho, aguardando modificadores', () => {
    expect(
      acceleratorFromKeyboard(key('ControlLeft', { ctrlKey: true })),
    ).toEqual({ kind: 'pending' });
    expect(
      acceleratorFromKeyboard(key('KeyS', { ctrlKey: true, altKey: true })),
    ).toEqual({ kind: 'done', accelerator: 'Ctrl+Alt+S' });
    expect(acceleratorFromKeyboard(key('F9', { altKey: true }))).toEqual({
      kind: 'done',
      accelerator: 'Alt+F9',
    });
    expect(acceleratorFromKeyboard(key('KeyS')).kind).toBe('invalid');
    expect(
      acceleratorFromKeyboard(key('KeyS', { metaKey: true, ctrlKey: true }))
        .kind,
    ).toBe('invalid');
    expect(acceleratorFromKeyboard(key('Space', { ctrlKey: true })).kind).toBe(
      'invalid',
    );
  });
});

describe('Registro global de atalhos', () => {
  const backend = (taken: string[] = []) => {
    const active = new Map<string, () => void>();
    return {
      active,
      register: vi.fn((accelerator: string, callback: () => void) => {
        if (taken.includes(accelerator)) return false;
        active.set(accelerator, callback);
        return true;
      }),
      unregister: vi.fn((accelerator: string) => {
        active.delete(accelerator);
      }),
    };
  };
  const enabled = {
    enabled: true,
    bindings: { 'share-primary': 'Ctrl+Alt+S', 'stop-share': 'Ctrl+Alt+X' },
  };

  it('não registra nada enquanto os atalhos estão desativados', () => {
    const shortcuts = backend();
    const hotkeys = new GlobalHotkeys(shortcuts, vi.fn(), DEFAULT_HOTKEYS);
    expect(hotkeys.apply(DEFAULT_HOTKEYS).status).toEqual({
      'share-primary': 'off',
      'stop-share': 'off',
    });
    expect(shortcuts.register).not.toHaveBeenCalled();
  });

  it('registra, dispara a ação certa e informa combinações ocupadas', () => {
    const shortcuts = backend(['Ctrl+Alt+X']);
    const trigger = vi.fn();
    const hotkeys = new GlobalHotkeys(shortcuts, trigger, DEFAULT_HOTKEYS);
    expect(hotkeys.apply(enabled).status).toEqual({
      'share-primary': 'active',
      'stop-share': 'unavailable',
    });
    shortcuts.active.get('Ctrl+Alt+S')!();
    expect(trigger).toHaveBeenCalledWith('share-primary');
  });

  it('troca e remove somente os próprios atalhos', () => {
    const shortcuts = backend();
    const hotkeys = new GlobalHotkeys(shortcuts, vi.fn(), DEFAULT_HOTKEYS);
    hotkeys.apply(enabled);
    hotkeys.apply({
      enabled: true,
      bindings: { 'share-primary': 'Ctrl+Shift+F9', 'stop-share': '' },
    });
    expect([...shortcuts.active.keys()]).toEqual(['Ctrl+Shift+F9']);
    hotkeys.dispose();
    expect(shortcuts.active.size).toBe(0);
  });

  it('pausa durante a gravação e retoma sozinho depois do limite', () => {
    vi.useFakeTimers();
    const shortcuts = backend();
    const hotkeys = new GlobalHotkeys(shortcuts, vi.fn(), DEFAULT_HOTKEYS);
    hotkeys.apply(enabled);
    hotkeys.pause(true);
    expect(shortcuts.active.size).toBe(0);
    vi.advanceTimersByTime(HOTKEY_PAUSE_LIMIT_MS);
    expect(shortcuts.active.size).toBe(2);
    hotkeys.pause(true);
    hotkeys.pause(false);
    expect(shortcuts.active.size).toBe(2);
    hotkeys.dispose();
  });
});

describe('Ações dos atalhos', () => {
  const runner = (overrides: Partial<HotkeyRunnerDeps> = {}) => {
    let sharing = false;
    const deps = {
      api: {
        getPrimaryScreenSource: vi.fn(async () => ({
          id: 'screen:1:0',
          name: 'Tela 1',
          kind: 'screen' as const,
          thumbnail: '',
        })),
      } as unknown as DiscorjaAPI,
      readiness: vi.fn(() => 'ready' as const),
      isSharing: () => sharing,
      systemAudioSupported: () => true,
      prepareSource: vi.fn(),
      startSharing: vi.fn(async () => {
        sharing = true;
      }),
      stopSharing: vi.fn(() => {
        sharing = false;
      }),
      notify: vi.fn(),
      ...overrides,
    } satisfies HotkeyRunnerDeps;
    return { deps, run: createHotkeyRunner(deps).run };
  };

  it('transmite a tela principal com áudio pelo fluxo normal', async () => {
    const { deps, run } = runner();
    await run('share-primary');
    expect(deps.prepareSource).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'screen:1:0' }),
      true,
    );
    expect(deps.startSharing).toHaveBeenCalledOnce();
    expect(deps.notify).toHaveBeenLastCalledWith(
      'Transmitindo a tela principal com áudio.',
      'success',
    );
    await run('stop-share');
    expect(deps.stopSharing).toHaveBeenCalledOnce();
  });

  it('não captura fora de uma sala ou sem papel de quem transmite', async () => {
    for (const readiness of ['no-room', 'not-host', 'busy'] as const) {
      const { deps, run } = runner({ readiness: () => readiness });
      await run('share-primary');
      expect(deps.api!.getPrimaryScreenSource).not.toHaveBeenCalled();
      expect(deps.startSharing).not.toHaveBeenCalled();
      expect(deps.notify).toHaveBeenCalledWith(expect.any(String), 'info');
    }
  });

  it('desiste se a sala mudou enquanto a tela era procurada', async () => {
    const readiness = vi
      .fn<() => 'ready' | 'no-room'>()
      .mockReturnValueOnce('ready')
      .mockReturnValue('no-room');
    const { deps, run } = runner({ readiness });
    await run('share-primary');
    expect(deps.startSharing).not.toHaveBeenCalled();
  });

  it('avisa quando não há transmissão para parar', async () => {
    const { deps, run } = runner();
    await run('stop-share');
    expect(deps.stopSharing).not.toHaveBeenCalled();
    expect(deps.notify).toHaveBeenCalledWith(
      'Nenhuma transmissão sua para parar.',
      'info',
    );
  });
});

describe('Configurações › Atalhos', () => {
  const state: HotkeyState = {
    settings: {
      enabled: true,
      bindings: { 'share-primary': 'Ctrl+Alt+S', 'stop-share': 'Ctrl+Alt+X' },
    },
    status: { 'share-primary': 'active', 'stop-share': 'active' },
  };
  const keyEvent = (
    code: string,
    mods: Parameters<typeof key>[1] = {},
  ): Event =>
    Object.assign(new Event('keydown', { cancelable: true }), key(code, mods), {
      repeat: false,
    });

  const setup = () => {
    const target = new EventTarget() as unknown as Window;
    const api = {
      getHotkeys: vi.fn(async () => state),
      saveHotkeys: vi.fn(async (settings) => ({ ...state, settings })),
      pauseHotkeys: vi.fn(async () => undefined),
    } as unknown as DiscorjaAPI;
    const notify = vi.fn();
    const controller = createHotkeySettings({
      api,
      notify,
      render: vi.fn(),
      focus: vi.fn(),
      target,
    });
    return { api, notify, controller, target };
  };

  it('grava uma nova combinação, pausando os atalhos enquanto grava', async () => {
    const { api, controller, target } = setup();
    await controller.load();
    controller.startRecording('stop-share');
    expect(api.pauseHotkeys).toHaveBeenCalledWith(true);
    expect(controller.view().recording).toBe('stop-share');
    const event = keyEvent('KeyP', { ctrlKey: true, altKey: true });
    target.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    await vi.waitFor(() => expect(api.saveHotkeys).toHaveBeenCalled());
    expect(api.pauseHotkeys).toHaveBeenLastCalledWith(false);
    expect(controller.view().settings.bindings['stop-share']).toBe(
      'Ctrl+Alt+P',
    );
    expect(controller.view().recording).toBeNull();
  });

  it('Esc cancela e combinações repetidas ou inválidas não são salvas', async () => {
    const { api, notify, controller, target } = setup();
    await controller.load();
    controller.startRecording('stop-share');
    target.dispatchEvent(keyEvent('KeyS', { ctrlKey: true, altKey: true }));
    target.dispatchEvent(keyEvent('KeyQ', { ctrlKey: true, altKey: true }));
    expect(notify).toHaveBeenCalledTimes(2);
    expect(controller.view().recording).toBe('stop-share');
    target.dispatchEvent(keyEvent('Escape'));
    expect(controller.view().recording).toBeNull();
    expect(api.saveHotkeys).not.toHaveBeenCalled();
  });

  it('mostra as teclas com rótulos acessíveis', () => {
    const html = renderToStaticMarkup(
      createElement(HotkeySettingsPanel, {
        view: {
          available: true,
          settings: state.settings,
          status: { 'share-primary': 'active', 'stop-share': 'unavailable' },
          recording: null,
          saving: false,
        },
      }),
    );
    expect(html).toContain('id="hotkeys-enabled"');
    expect(html).toContain('<kbd');
    expect(html).toContain(
      'aria-label="Alterar atalho de Parar transmissão, atual: Ctrl + Alt + X"',
    );
    expect(html).toContain('Outro programa já usa esta combinação.');
  });
});
