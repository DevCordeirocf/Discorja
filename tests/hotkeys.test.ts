import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  acceleratorFromKeyboard,
  acceleratorKeys,
  acceleratorSpoken,
  DEFAULT_HOTKEYS,
  hotkeyWarning,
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
    expect(normalizeAccelerator('pageup')).toBe('PageUp');
    expect(normalizeAccelerator('')).toBe('');
  });

  it('aceita qualquer tecla suportada, sozinha ou combinada', () => {
    for (const value of [
      'S',
      'F9',
      '5',
      'Shift+S',
      'Space',
      'num7',
      'MediaPlayPause',
      'Ctrl+Tab',
      'Shift+Escape',
      'Ctrl+Alt+Q',
    ])
      expect(normalizeAccelerator(value)).toBe(value);
  });

  it('recusa Windows, combinações do sistema e entradas estranhas', () => {
    for (const value of [
      'Super+S',
      'Ctrl+Ctrl+S',
      'Tab',
      'Escape',
      'Alt+Tab',
      'Alt+F4',
      'Ctrl+Escape',
      'Ctrl+Shift+Escape',
      'Ctrl+Alt+Delete',
      'Ctrl+F25',
      'Ctrl+;',
      'x'.repeat(41),
      null,
      42,
    ])
      expect(() => normalizeAccelerator(value)).toThrow();
  });

  it('avisa quando a tecla deixa de funcionar nos outros programas', () => {
    expect(hotkeyWarning('S')).toMatch(/outros programas/);
    expect(hotkeyWarning('Shift+Space')).toMatch(/outros programas/);
    expect(hotkeyWarning('Ctrl+Alt+2')).toMatch(/AltGr/);
    expect(hotkeyWarning('F9')).toBeUndefined();
    expect(hotkeyWarning('Ctrl+Alt+S')).toBeUndefined();
    expect(hotkeyWarning('')).toBeUndefined();
  });

  it('valida a configuração inteira', () => {
    expect(
      validateHotkeySettings({
        enabled: true,
        bindings: { 'toggle-share': 'ctrl+alt+s' },
      }),
    ).toEqual({ enabled: true, bindings: { 'toggle-share': 'Ctrl+Alt+S' } });
    for (const value of [
      null,
      { enabled: 'sim', bindings: {} },
      { enabled: true },
      { enabled: true, bindings: { outro: 'Ctrl+Alt+S' } },
      { enabled: true, bindings: { 'toggle-share': 'Alt+F4' } },
    ])
      expect(() => validateHotkeySettings(value)).toThrow();
  });

  it('mantém a tecla escolhida na versão com dois atalhos', () => {
    expect(
      parseStoredHotkeys({
        enabled: true,
        bindings: {
          'share-primary': 'Ctrl+Shift+F9',
          'stop-share': 'Ctrl+Alt+X',
        },
      }),
    ).toEqual({ enabled: true, bindings: { 'toggle-share': 'Ctrl+Shift+F9' } });
  });

  it('volta ao padrão desativado quando o arquivo salvo é inválido', () => {
    expect(parseStoredHotkeys(undefined)).toEqual(DEFAULT_HOTKEYS);
    expect(parseStoredHotkeys({ enabled: true, bindings: 'x' })).toEqual(
      DEFAULT_HOTKEYS,
    );
    expect(DEFAULT_HOTKEYS.enabled).toBe(false);
    expect(isHotkeyAction('toggle-share')).toBe(true);
    expect(isHotkeyAction('share-primary')).toBe(false);
  });

  it('converte teclas físicas em atalho, aguardando modificadores', () => {
    expect(
      acceleratorFromKeyboard(key('ControlLeft', { ctrlKey: true })),
    ).toEqual({ kind: 'pending' });
    expect(
      acceleratorFromKeyboard(key('KeyS', { ctrlKey: true, altKey: true })),
    ).toEqual({ kind: 'done', accelerator: 'Ctrl+Alt+S' });
    for (const [code, accelerator] of [
      ['KeyS', 'S'],
      ['F9', 'F9'],
      ['Numpad7', 'num7'],
      ['NumpadEnter', 'Enter'],
      ['ArrowUp', 'Up'],
      ['MediaPlayPause', 'MediaPlayPause'],
      ['AudioVolumeMute', 'VolumeMute'],
    ])
      expect(acceleratorFromKeyboard(key(code!))).toEqual({
        kind: 'done',
        accelerator,
      });
    expect(
      acceleratorFromKeyboard(key('KeyS', { metaKey: true, ctrlKey: true }))
        .kind,
    ).toBe('invalid');
    expect(acceleratorFromKeyboard(key('Semicolon')).kind).toBe('invalid');
    expect(acceleratorFromKeyboard(key('Tab', { altKey: true })).kind).toBe(
      'invalid',
    );
  });

  it('mostra nomes legíveis das teclas', () => {
    expect(acceleratorKeys('Ctrl+Space')).toEqual(['Ctrl', 'Espaço']);
    expect(acceleratorKeys('num7')).toEqual(['Num 7']);
    expect(acceleratorSpoken('Shift+Up')).toBe('Shift + seta para cima');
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
  const enabled = { enabled: true, bindings: { 'toggle-share': 'F9' } };

  it('não registra nada enquanto o atalho está desativado', () => {
    const shortcuts = backend();
    const hotkeys = new GlobalHotkeys(shortcuts, vi.fn(), DEFAULT_HOTKEYS);
    expect(hotkeys.apply(DEFAULT_HOTKEYS).status).toEqual({
      'toggle-share': 'off',
    });
    expect(shortcuts.register).not.toHaveBeenCalled();
  });

  it('registra, dispara a ação e informa teclas ocupadas', () => {
    const trigger = vi.fn();
    const shortcuts = backend();
    const hotkeys = new GlobalHotkeys(shortcuts, trigger, DEFAULT_HOTKEYS);
    expect(hotkeys.apply(enabled).status).toEqual({ 'toggle-share': 'active' });
    shortcuts.active.get('F9')!();
    expect(trigger).toHaveBeenCalledWith('toggle-share');
    const busy = new GlobalHotkeys(backend(['F9']), vi.fn(), DEFAULT_HOTKEYS);
    expect(busy.apply(enabled).status).toEqual({
      'toggle-share': 'unavailable',
    });
  });

  it('troca e remove somente o próprio atalho', () => {
    const shortcuts = backend();
    const hotkeys = new GlobalHotkeys(shortcuts, vi.fn(), DEFAULT_HOTKEYS);
    hotkeys.apply(enabled);
    hotkeys.apply({
      enabled: true,
      bindings: { 'toggle-share': 'Ctrl+Shift+F9' },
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
    expect(shortcuts.active.size).toBe(1);
    hotkeys.pause(true);
    hotkeys.pause(false);
    expect(shortcuts.active.size).toBe(1);
    hotkeys.dispose();
  });
});

describe('Ação do atalho', () => {
  const runner = (overrides: Partial<HotkeyRunnerDeps> = {}) => {
    let sharing = false;
    const deps = {
      api: {
        getPointerScreenSource: vi.fn(async () => ({
          id: 'screen:2:0',
          name: 'Tela 2',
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

  it('liga a tela onde está o mouse e desliga na segunda vez', async () => {
    const { deps, run } = runner();
    await run('toggle-share');
    expect(deps.prepareSource).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'screen:2:0' }),
      true,
    );
    expect(deps.startSharing).toHaveBeenCalledOnce();
    expect(deps.notify).toHaveBeenLastCalledWith(
      'Transmitindo a tela onde está o mouse, com áudio.',
      'success',
    );
    await run('toggle-share');
    expect(deps.stopSharing).toHaveBeenCalledOnce();
    expect(deps.startSharing).toHaveBeenCalledOnce();
  });

  it('ignora toques repetidos enquanto a transmissão começa', async () => {
    const { deps, run } = runner();
    await Promise.all([run('toggle-share'), run('toggle-share')]);
    expect(deps.startSharing).toHaveBeenCalledOnce();
    expect(deps.stopSharing).not.toHaveBeenCalled();
  });

  it('não captura fora de uma sala ou sem papel de quem transmite', async () => {
    for (const readiness of ['no-room', 'not-host', 'busy'] as const) {
      const { deps, run } = runner({ readiness: () => readiness });
      await run('toggle-share');
      expect(deps.api!.getPointerScreenSource).not.toHaveBeenCalled();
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
    await run('toggle-share');
    expect(deps.startSharing).not.toHaveBeenCalled();
  });
});

describe('Configurações › Atalhos', () => {
  const state: HotkeyState = {
    settings: { enabled: true, bindings: { 'toggle-share': 'Ctrl+Alt+S' } },
    status: { 'toggle-share': 'active' },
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

  it('grava qualquer tecla, pausando o atalho enquanto grava', async () => {
    const { api, controller, target } = setup();
    await controller.load();
    controller.startRecording('toggle-share');
    expect(api.pauseHotkeys).toHaveBeenCalledWith(true);
    expect(controller.view().recording).toBe('toggle-share');
    const event = keyEvent('F8');
    target.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    await vi.waitFor(() => expect(api.saveHotkeys).toHaveBeenCalled());
    expect(api.pauseHotkeys).toHaveBeenLastCalledWith(false);
    expect(controller.view().settings.bindings['toggle-share']).toBe('F8');
    expect(controller.view().recording).toBeNull();
  });

  it('Esc cancela e teclas do sistema não são salvas', async () => {
    const { api, notify, controller, target } = setup();
    await controller.load();
    controller.startRecording('toggle-share');
    target.dispatchEvent(keyEvent('F4', { altKey: true }));
    target.dispatchEvent(keyEvent('Semicolon'));
    expect(notify).toHaveBeenCalledTimes(2);
    expect(controller.view().recording).toBe('toggle-share');
    target.dispatchEvent(keyEvent('Escape'));
    expect(controller.view().recording).toBeNull();
    expect(api.saveHotkeys).not.toHaveBeenCalled();
  });

  it('mostra a tecla, o aviso e rótulos acessíveis', () => {
    const html = renderToStaticMarkup(
      createElement(HotkeySettingsPanel, {
        view: {
          available: true,
          settings: { enabled: true, bindings: { 'toggle-share': 'Shift+Up' } },
          status: { 'toggle-share': 'unavailable' },
          recording: null,
          saving: false,
        },
      }),
    );
    expect(html).toContain('id="hotkeys-enabled"');
    expect(html).toContain('<kbd');
    expect(html).toContain(
      'aria-label="Alterar atalho de Ligar ou desligar a transmissão, atual: Shift + seta para cima"',
    );
    expect(html).toContain('deixa de funcionar nos outros programas');
    expect(html).toContain('Outro programa já usa esta combinação.');
  });
});
