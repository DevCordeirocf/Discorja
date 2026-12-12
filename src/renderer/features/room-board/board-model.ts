import {
  BOARD_CELLS,
  BOARD_CLIENT_INK,
  BOARD_HEIGHT,
  BOARD_PAINT_BATCH,
  BOARD_WIDTH,
  createInk,
  type BoardPixel,
} from '../../../shared/board';

/** Cells crossed by a straight stroke from one cell to another. */
export function strokeCells(
  from: { x: number; y: number },
  to: { x: number; y: number },
): Array<{ x: number; y: number }> {
  const cells: Array<{ x: number; y: number }> = [];
  let { x, y } = from;
  const dx = Math.abs(to.x - x);
  const dy = -Math.abs(to.y - y);
  const sx = x < to.x ? 1 : -1;
  const sy = y < to.y ? 1 : -1;
  let error = dx + dy;
  for (;;) {
    cells.push({ x, y });
    if (x === to.x && y === to.y) return cells;
    const double = 2 * error;
    if (double >= dy) {
      error += dy;
      x += sx;
    }
    if (double <= dx) {
      error += dx;
      y += sy;
    }
  }
}

/**
 * The board as this app sees it: the server's cells plus this person's own
 * strokes, shown at once and sent in batches. Times are milliseconds.
 */
export function createBoardModel(now: () => number) {
  const cells = new Uint8Array(BOARD_CELLS);
  /** When each cell last changed, for the small pop effect. */
  const changedAt = new Float64Array(BOARD_CELLS).fill(-Infinity);
  /** Whether that change came from someone else. */
  const remote = new Uint8Array(BOARD_CELLS);
  const ink = createInk(BOARD_CLIENT_INK, now());
  let outbox = new Map<number, number>();
  let people = 0;

  const mark = (index: number, fromOthers: boolean) => {
    changedAt[index] = now();
    remote[index] = fromOthers ? 1 : 0;
  };

  return {
    cells,
    changedAt,
    remote,
    people: () => people,
    inkLevel: () => ink.level(now()),
    /** Replaces everything with the server's board. */
    load(next: Uint8Array, count: number): void {
      for (let index = 0; index < BOARD_CELLS; index++)
        if (cells[index] !== next[index]) {
          cells[index] = next[index]!;
          mark(index, true);
        }
      // Strokes not yet sent stay on top until the server echoes them.
      for (const [index, color] of outbox) cells[index] = color;
      people = count;
    },
    apply(pixels: BoardPixel[], count: number): void {
      for (const [x, y, color] of pixels) {
        const index = y * BOARD_WIDTH + x;
        if (outbox.has(index) || cells[index] === color) continue;
        cells[index] = color;
        mark(index, true);
      }
      people = count;
    },
    /**
     * Paints one cell for this person. Returns `dry` when out of ink, so the
     * stroke stops there.
     */
    paint(x: number, y: number, color: number): 'painted' | 'same' | 'dry' {
      if (x < 0 || y < 0 || x >= BOARD_WIDTH || y >= BOARD_HEIGHT)
        return 'same';
      const index = y * BOARD_WIDTH + x;
      if (cells[index] === color) return 'same';
      if (!ink.take(now())) return 'dry';
      cells[index] = color;
      mark(index, false);
      outbox.set(index, color);
      return 'painted';
    },
    /** Takes up to one message worth of pending strokes. */
    takeBatch(): BoardPixel[] {
      const batch: BoardPixel[] = [];
      for (const [index, color] of outbox) {
        if (batch.length === BOARD_PAINT_BATCH) break;
        batch.push([
          index % BOARD_WIDTH,
          Math.floor(index / BOARD_WIDTH),
          color,
        ]);
        outbox.delete(index);
      }
      return batch;
    },
    pending: () => outbox.size,
    reset(): void {
      cells.fill(0);
      changedAt.fill(-Infinity);
      outbox = new Map();
      people = 0;
      // Ink is kept: the server keeps its own count for the whole room.
    },
  };
}

export type BoardModel = ReturnType<typeof createBoardModel>;
