/**
 * "Quadro da sala": a pixel board shared by the people in a room. The server
 * keeps it in memory while the room is open; nothing is saved.
 */

export const BOARD_WIDTH = 64;
export const BOARD_HEIGHT = 36;
export const BOARD_CELLS = BOARD_WIDTH * BOARD_HEIGHT;

/** Colors 1–16; 0 is an empty cell. Order matches the number keys. */
export const BOARD_COLORS: readonly string[] = [
  '#ffffff',
  '#16161c',
  '#ff5a5f',
  '#ff9f43',
  '#ffd93d',
  '#2ecc71',
  '#4fc3f7',
  '#3d7bff',
  '#b8a0ff',
  '#ff7eb6',
  '#c4c4cc',
  '#7a7a86',
  '#9be15d',
  '#1abc9c',
  '#8e44ad',
  '#8d5a3b',
];
export const BOARD_EMPTY = 0;
export const BOARD_MAX_COLOR = BOARD_COLORS.length;

/** Pixels one `board-paint` message may carry. */
export const BOARD_PAINT_BATCH = 48;
/** Changes in one `board-pixels` message before the server sends the board. */
export const BOARD_UPDATE_LIMIT = 512;

/**
 * Ink: each person may paint `capacity` pixels in a burst, refilled at
 * `perSecond`. The app spends less than the server allows, so a normal app
 * never loses pixels to the server's limit.
 */
export const BOARD_SERVER_INK = { capacity: 40, perSecond: 8 };
export const BOARD_CLIENT_INK = { capacity: 32, perSecond: 6 };

/** One change: column, row and color (0 erases). */
export type BoardPixel = [x: number, y: number, color: number];

export function isBoardPixel(value: unknown): value is BoardPixel {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    Number.isInteger(value[0]) &&
    Number.isInteger(value[1]) &&
    Number.isInteger(value[2]) &&
    value[0] >= 0 &&
    value[0] < BOARD_WIDTH &&
    value[1] >= 0 &&
    value[1] < BOARD_HEIGHT &&
    value[2] >= BOARD_EMPTY &&
    value[2] <= BOARD_MAX_COLOR
  );
}

export function isBoardPixelList(
  value: unknown,
  max: number,
): value is BoardPixel[] {
  return (
    Array.isArray(value) && value.length <= max && value.every(isBoardPixel)
  );
}

/** Base64 of one byte per cell, row by row. */
export const BOARD_ENCODED_LENGTH = Math.ceil(BOARD_CELLS / 3) * 4;

export function encodeBoard(cells: Uint8Array): string {
  let binary = '';
  for (const cell of cells) binary += String.fromCharCode(cell);
  return btoa(binary);
}

/** The cells, or `undefined` when the text is not a valid board. */
export function decodeBoard(text: unknown): Uint8Array | undefined {
  if (
    typeof text !== 'string' ||
    text.length !== BOARD_ENCODED_LENGTH ||
    !/^[A-Za-z0-9+/]*={0,2}$/.test(text)
  )
    return;
  let binary: string;
  try {
    binary = atob(text);
  } catch {
    return;
  }
  if (binary.length !== BOARD_CELLS) return;
  const cells = new Uint8Array(BOARD_CELLS);
  for (let index = 0; index < BOARD_CELLS; index++) {
    const cell = binary.charCodeAt(index);
    if (cell > BOARD_MAX_COLOR) return;
    cells[index] = cell;
  }
  return cells;
}

/** A refilling budget of pixels. Times are milliseconds. */
export function createInk(
  limit: { capacity: number; perSecond: number },
  now: number,
) {
  let tokens = limit.capacity;
  let updatedAt = now;
  const refill = (time: number) => {
    tokens = Math.min(
      limit.capacity,
      tokens + ((time - updatedAt) / 1000) * limit.perSecond,
    );
    updatedAt = time;
  };
  return {
    take(time: number): boolean {
      refill(time);
      if (tokens < 1) return false;
      tokens -= 1;
      return true;
    },
    /** From 0 (empty) to 1 (full). */
    level(time: number): number {
      refill(time);
      return tokens / limit.capacity;
    },
  };
}
