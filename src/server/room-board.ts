import {
  BOARD_CELLS,
  BOARD_SERVER_INK,
  BOARD_UPDATE_LIMIT,
  BOARD_WIDTH,
  createInk,
  encodeBoard,
  type BoardPixel,
} from '../shared/board.js';
import type { ServerMessage } from '../shared/protocol.js';

type BoardMessage = Extract<
  ServerMessage,
  { type: 'board-state' | 'board-pixels' }
>;

/**
 * The pixel board of one room, kept only in memory. People are tracked by
 * peer id, so a resumed connection keeps its place and its ink.
 * Ink is kept per person for the life of the room.
 */
export function createRoomBoard(now: () => number) {
  const cells = new Uint8Array(BOARD_CELLS);
  const viewers = new Set<string>();
  const ink = new Map<string, ReturnType<typeof createInk>>();
  /** Changes since the last flush, by cell, so repeats collapse. */
  let pending = new Map<number, number>();
  let cleared = false;
  let peopleChanged = false;

  const state = (): BoardMessage => ({
    type: 'board-state',
    cells: encodeBoard(cells),
    people: viewers.size,
  });

  return {
    has: (peerId: string) => viewers.has(peerId),
    people: () => viewers.size,
    viewers: () => [...viewers],
    /** Adds the person and returns the board to send them. */
    open(peerId: string): BoardMessage {
      if (!viewers.has(peerId)) {
        viewers.add(peerId);
        peopleChanged = true;
      }
      return state();
    },
    close(peerId: string): void {
      if (!viewers.delete(peerId)) return;
      // Ink stays, so closing and opening again does not refill it.
      peopleChanged = true;
    },
    /** Applies what the person's ink allows; the rest is dropped. */
    paint(peerId: string, pixels: BoardPixel[]): number {
      if (!viewers.has(peerId)) return 0;
      let budget = ink.get(peerId);
      if (!budget) {
        budget = createInk(BOARD_SERVER_INK, now());
        ink.set(peerId, budget);
      }
      let applied = 0;
      for (const [x, y, color] of pixels) {
        const index = y * BOARD_WIDTH + x;
        if (cells[index] === color) continue;
        if (!budget.take(now())) break;
        cells[index] = color;
        pending.set(index, color);
        applied++;
      }
      return applied;
    },
    clear(): void {
      cells.fill(0);
      pending = new Map();
      cleared = true;
    },
    /**
     * What to send to everyone with the board open since the last call, or
     * nothing. A clear or a large batch sends the whole board instead.
     */
    flush(): BoardMessage | undefined {
      const changes = pending;
      const whole = cleared || changes.size > BOARD_UPDATE_LIMIT;
      const anything = whole || changes.size > 0 || peopleChanged;
      pending = new Map();
      cleared = peopleChanged = false;
      if (!anything || viewers.size === 0) return;
      if (whole) return state();
      return {
        type: 'board-pixels',
        pixels: [...changes].map(([index, color]): BoardPixel => [
          index % BOARD_WIDTH,
          Math.floor(index / BOARD_WIDTH),
          color,
        ]),
        people: viewers.size,
      };
    },
  };
}

export type RoomBoard = ReturnType<typeof createRoomBoard>;
