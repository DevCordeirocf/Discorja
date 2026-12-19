/** The room a person was in when the signaling link was lost for good. */
export interface LostRoom {
  role: 'host' | 'viewer';
  code: string;
  /** Group the host created the room in, so it is listed there again. */
  groupKey?: string;
}

/**
 * Waits between attempts. The first is quick (a short network drop); the
 * later ones cover a free server waking up, which can take about a minute
 * and forgets every room, so the host recreates it with the same code.
 */
export const REJOIN_DELAYS_MS = [1_000, 5_000, 15_000, 30_000] as const;

export interface AutoRejoinDeps {
  /** Enters the room again; resolves once the attempt has settled. */
  rejoin(room: LostRoom): Promise<void>;
  /** Whether the person is in a room now (the attempt worked). */
  inRoom(): boolean;
  /** Whether the person started something else meanwhile (join, create…). */
  busy(): boolean;
  notify(message: string, kind?: 'error' | 'info' | 'success'): void;
  log(event: 'signal.rejoin', details: Record<string, unknown>): void;
  delays?: readonly number[];
  setTimer?: (callback: () => void, ms: number) => unknown;
  clearTimer?: (timer: unknown) => void;
}

/**
 * When resuming the room fails (the server restarted or the link stayed down
 * past the grace period), enters the same room again instead of leaving the
 * person on the home page. Any room action by the person cancels it.
 */
export function createAutoRejoin(deps: AutoRejoinDeps) {
  const delays = deps.delays ?? REJOIN_DELAYS_MS;
  const setTimer =
    deps.setTimer ?? ((callback, ms) => setTimeout(callback, ms));
  const clearTimer =
    deps.clearTimer ??
    ((timer) => clearTimeout(timer as ReturnType<typeof setTimeout>));
  let timer: unknown;
  let generation = 0;

  function cancel(): void {
    generation++;
    if (timer !== undefined) clearTimer(timer);
    timer = undefined;
  }

  function schedule(room: LostRoom, attempt: number, run: number): void {
    timer = setTimer(() => {
      timer = undefined;
      void tryOnce(room, attempt, run);
    }, delays[attempt]!);
  }

  async function tryOnce(
    room: LostRoom,
    attempt: number,
    run: number,
  ): Promise<void> {
    if (run !== generation) return;
    // The person joined or created something on their own: keep out.
    if (deps.inRoom() || deps.busy()) {
      cancel();
      return;
    }
    deps.log('signal.rejoin', { attempt: attempt + 1, role: room.role });
    try {
      await deps.rejoin(room);
    } catch {
      /* Counted as a failed attempt below. */
    }
    if (run !== generation) return;
    if (deps.inRoom()) {
      deps.log('signal.rejoin', { reason: 'rejoined', attempt: attempt + 1 });
      deps.notify(
        room.role === 'host'
          ? 'Você voltou para a sala. Inicie a transmissão de novo quando quiser.'
          : 'Você voltou para a sala.',
        'success',
      );
      cancel();
      return;
    }
    if (attempt + 1 < delays.length) schedule(room, attempt + 1, run);
    else {
      deps.log('signal.rejoin', {
        reason: 'rejoin-failed',
        attempt: delays.length,
      });
      deps.notify(
        'Não foi possível voltar para a sala. Entre novamente quando o servidor responder.',
        'error',
      );
      cancel();
    }
  }

  return {
    /** Starts entering `room` again; replaces any attempt under way. */
    start(room: LostRoom): void {
      cancel();
      const run = generation;
      deps.notify('A conexão caiu. Tentando voltar para a sala…', 'info');
      schedule(room, 0, run);
    },
    cancel,
    active: () => timer !== undefined,
  };
}
