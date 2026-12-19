import { describe, expect, it, vi, afterEach } from 'vitest';
import {
  applyProcessPriority,
  CaptureAuthorization,
  displayMediaPermission,
  HOTKEY_GESTURE_MS,
  HotkeyCaptureGesture,
} from '../src/electron/capture';

afterEach(() => vi.useRealTimers());

describe('Autorização de tela e som do computador', () => {
  it('autoriza uma captura com som somente após seleção explícita e uma única vez', () => {
    const grants = new CaptureAuthorization();
    expect(grants.consume(true)).toBeNull();
    grants.select('window:test', false, 'win32');
    expect(grants.consume(true)).toBeNull();
    expect(grants.consume(false)).toBeNull();
    grants.select('window:test', true, 'win32');
    expect(grants.consume(true)).toMatchObject({
      id: 'window:test',
      audio: true,
    });
    expect(grants.consume(true)).toBeNull();
  });
  it('não amplia a seleção sem som e permite somente vídeo mesmo com som autorizado', () => {
    const grants = new CaptureAuthorization();
    grants.select('screen:test', true, 'win32');
    expect(grants.consume(false)?.id).toBe('screen:test');
    grants.select('screen:test', false, 'linux');
    expect(grants.consume(false)?.audio).toBe(false);
    for (const audio of ['true', {}, 1, null])
      expect(() => grants.select('screen:test', audio, 'win32')).toThrow();
    expect(() => grants.select('screen:test', true, 'linux')).toThrow();
    expect(grants.pending()).toBe(false);
  });
  it('expira e revoga inclusive uma seleção já consumida durante consulta assíncrona', () => {
    vi.useFakeTimers();
    const grants = new CaptureAuthorization();
    grants.select('window:test', true, 'win32');
    const pick = grants.consume(true)!;
    expect(grants.current(pick)).toBe(true);
    grants.cancel();
    expect(grants.current(pick)).toBe(false);
    grants.select('window:new', true, 'win32');
    vi.advanceTimersByTime(15001);
    expect(grants.pending()).toBe(false);
    expect(grants.consume(true)).toBeNull();
  });
  it('o atalho vale como ação explícita só para a tela que ele resolveu e por pouco tempo', () => {
    const gesture = new HotkeyCaptureGesture();
    // Sem pressionar o atalho, nada é vinculado.
    gesture.bind('screen:1', 0);
    expect(gesture.claim('screen:1', 0)).toBe(false);
    gesture.pressed(0);
    gesture.bind('screen:1', 100);
    expect(gesture.claim('screen:2', 200)).toBe(false);
    // Uma tentativa com outra tela consome o vínculo.
    expect(gesture.claim('screen:1', 200)).toBe(false);
    gesture.pressed(1000);
    gesture.bind('screen:1', 1000);
    expect(gesture.claim('screen:1', 1000)).toBe(true);
    // A nova tentativa só com vídeo, logo depois, ainda vale.
    expect(gesture.claim('screen:1', 1000 + HOTKEY_GESTURE_MS)).toBe(true);
    expect(gesture.claim('screen:1', 1001 + HOTKEY_GESTURE_MS)).toBe(false);
    expect(gesture.claim('screen:1', 1002)).toBe(false);
    // Um novo pressionamento substitui o vínculo anterior.
    gesture.pressed(2000);
    gesture.bind('screen:1', 2000);
    gesture.pressed(2001);
    expect(gesture.claim('screen:1', 2002)).toBe(false);
    // Um pressionamento antigo não vincula a tela listada depois.
    gesture.pressed(10_000);
    gesture.bind('screen:1', 10_001 + HOTKEY_GESTURE_MS);
    expect(gesture.claim('screen:1', 10_002 + HOTKEY_GESTURE_MS)).toBe(false);
    // Uma listagem só vincula uma vez por pressionamento.
    gesture.pressed(20_000);
    gesture.bind('screen:1', 20_000);
    gesture.bind('screen:2', 20_001);
    expect(gesture.claim('screen:2', 20_002)).toBe(false);
  });
  it('marca a seleção feita pelo atalho sem mudar as demais regras', () => {
    const grants = new CaptureAuthorization();
    grants.select('screen:test', true, 'win32', Date.now(), true);
    expect(grants.consume(true)).toMatchObject({
      id: 'screen:test',
      audio: true,
      hotkey: true,
    });
    grants.select('screen:test', false, 'win32');
    expect(grants.consume(false)?.hotkey).toBe(false);
  });
  it('não concede câmera ou microfone mesmo com seleção de som pendente', () => {
    expect(displayMediaPermission(true, [])).toBe(true);
    for (const mediaTypes of [
      undefined,
      null,
      ['audio'],
      ['video'],
      ['audio', 'video'],
      {},
    ])
      expect(displayMediaPermission(true, mediaTypes)).toBe(false);
    expect(displayMediaPermission(false, [])).toBe(false);
  });
});

describe('Prioridade dos processos durante a transmissão', () => {
  it('muda só os processos do Discorja e aceita apenas normal ou alta', () => {
    const set = vi.fn((pid: number) => {
      if (pid === 3) throw new Error('já encerrado');
    });
    const backend = { pids: () => [1, 2, 2, 3], set };
    expect(applyProcessPriority(backend, 'high')).toBe(true);
    expect(set.mock.calls).toEqual([
      [1, true],
      [2, true],
      [3, true],
    ]);
    applyProcessPriority(backend, 'normal');
    expect(set).toHaveBeenLastCalledWith(3, false);
    for (const value of ['realtime', 'idle', 1, null])
      expect(() => applyProcessPriority(backend, value)).toThrow();
  });
});
