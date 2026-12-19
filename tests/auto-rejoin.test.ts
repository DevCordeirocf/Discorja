import { describe, expect, it, vi } from 'vitest';
import {
  createAutoRejoin,
  type AutoRejoinDeps,
} from '../src/renderer/features/session/lifecycle/auto-rejoin';
import { sanitizeLogEvent } from '../src/shared/logs';

function setup(overrides: Partial<AutoRejoinDeps> = {}) {
  const timers: Array<() => void> = [];
  let inRoom = false;
  const deps = {
    rejoin: vi.fn(async () => undefined),
    inRoom: () => inRoom,
    busy: () => false,
    notify: vi.fn(),
    log: vi.fn(),
    delays: [10, 20, 30],
    setTimer: (callback: () => void) => {
      timers.push(callback);
      return timers.length;
    },
    clearTimer: vi.fn(),
    ...overrides,
  } satisfies AutoRejoinDeps;
  const rejoin = createAutoRejoin(deps);
  const tick = async () => {
    const next = timers.shift();
    next?.();
    await Promise.resolve();
    await Promise.resolve();
  };
  return {
    deps,
    rejoin,
    tick,
    timers,
    enter: () => {
      inRoom = true;
    },
  };
}

describe('Volta automática para a sala', () => {
  it('entra de novo na mesma sala e avisa quem transmitia', async () => {
    const { deps, rejoin, tick, enter } = setup();
    vi.mocked(deps.rejoin).mockImplementation(async () => enter());
    rejoin.start({ role: 'host', code: 'ABCD1234', groupKey: 'g' });
    expect(deps.notify).toHaveBeenCalledWith(
      'A conexão caiu. Tentando voltar para a sala…',
      'info',
    );
    await tick();
    expect(deps.rejoin).toHaveBeenCalledWith({
      role: 'host',
      code: 'ABCD1234',
      groupKey: 'g',
    });
    expect(deps.notify).toHaveBeenLastCalledWith(
      'Você voltou para a sala. Inicie a transmissão de novo quando quiser.',
      'success',
    );
    expect(rejoin.active()).toBe(false);
  });

  it('tenta de novo com espera e desiste com erro depois da última', async () => {
    const { deps, rejoin, tick, timers } = setup();
    rejoin.start({ role: 'viewer', code: 'ABCD1234' });
    for (let i = 0; i < 3; i++) await tick();
    expect(deps.rejoin).toHaveBeenCalledTimes(3);
    expect(timers).toHaveLength(0);
    expect(deps.notify).toHaveBeenLastCalledWith(
      'Não foi possível voltar para a sala. Entre novamente quando o servidor responder.',
      'error',
    );
  });

  it('não interfere quando a pessoa entra ou cria outra sala', async () => {
    const { deps, rejoin, tick } = setup({ busy: () => true });
    rejoin.start({ role: 'viewer', code: 'ABCD1234' });
    await tick();
    expect(deps.rejoin).not.toHaveBeenCalled();
    const second = setup();
    second.rejoin.start({ role: 'viewer', code: 'ABCD1234' });
    second.rejoin.cancel();
    await second.tick();
    expect(second.deps.rejoin).not.toHaveBeenCalled();
  });

  it('registra só campos permitidos nos logs', () => {
    expect(
      sanitizeLogEvent({
        event: 'signal.rejoin',
        details: { reason: 'rejoined', attempt: 2, code: 'ABCD1234' },
      }),
    ).toEqual({
      event: 'signal.rejoin',
      details: { reason: 'rejoined', attempt: 2 },
    });
  });
});
