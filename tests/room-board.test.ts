import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import {
  BOARD_CELLS,
  BOARD_CLIENT_INK,
  BOARD_ENCODED_LENGTH,
  BOARD_PAINT_BATCH,
  BOARD_SERVER_INK,
  BOARD_WIDTH,
  createInk,
  decodeBoard,
  encodeBoard,
} from '../src/shared/board';
import { isServerMessage } from '../src/shared/validation';
import { parseClientMessage } from '../src/server/message-validation';
import { createRoomBoard } from '../src/server/room-board';
import { createSignalingServer } from '../src/server/server';
import {
  createBoardModel,
  strokeCells,
} from '../src/renderer/features/room-board';
import { RoomBoardView } from '../src/renderer/views/room-board';
import type { ServerMessage } from '../src/shared/protocol';

describe('board encoding', () => {
  it('round-trips the cells', () => {
    const cells = new Uint8Array(BOARD_CELLS);
    cells[0] = 16;
    cells[BOARD_CELLS - 1] = 3;
    const text = encodeBoard(cells);
    expect(text).toHaveLength(BOARD_ENCODED_LENGTH);
    expect(decodeBoard(text)).toEqual(cells);
  });

  it('rejects wrong sizes and colors outside the palette', () => {
    expect(decodeBoard('AAAA')).toBeUndefined();
    const cells = new Uint8Array(BOARD_CELLS);
    cells[5] = 17;
    expect(decodeBoard(encodeBoard(cells))).toBeUndefined();
    expect(decodeBoard(42)).toBeUndefined();
  });

  it('refills ink over time', () => {
    const ink = createInk({ capacity: 2, perSecond: 1 }, 0);
    expect(ink.take(0)).toBe(true);
    expect(ink.take(0)).toBe(true);
    expect(ink.take(0)).toBe(false);
    expect(ink.take(1_000)).toBe(true);
  });

  it('lets the app spend less than the server allows', () => {
    expect(BOARD_CLIENT_INK.capacity).toBeLessThan(BOARD_SERVER_INK.capacity);
    expect(BOARD_CLIENT_INK.perSecond).toBeLessThan(BOARD_SERVER_INK.perSecond);
  });
});

describe('board messages', () => {
  it('accepts valid paint batches only', () => {
    expect(
      parseClientMessage({ type: 'board-paint', pixels: [[0, 0, 1]] }),
    ).toEqual({ type: 'board-paint', pixels: [[0, 0, 1]] });
    for (const pixels of [
      [],
      [[64, 0, 1]],
      [[0, 36, 1]],
      [[0, 0, 17]],
      [[0, 0, -1]],
      [[0.5, 0, 1]],
      [[0, 0, 1, 9]],
      Array.from({ length: BOARD_PAINT_BATCH + 1 }, () => [0, 0, 1]),
    ])
      expect(parseClientMessage({ type: 'board-paint', pixels })).toBe(
        undefined,
      );
    expect(
      parseClientMessage({ type: 'board-paint', pixels: [[0, 0, 1]], x: 1 }),
    ).toBeUndefined();
    expect(parseClientMessage({ type: 'board-open', extra: 1 })).toBe(
      undefined,
    );
  });

  it('checks board messages coming from the server', () => {
    const cells = encodeBoard(new Uint8Array(BOARD_CELLS));
    expect(isServerMessage({ type: 'board-state', cells, people: 2 })).toBe(
      true,
    );
    expect(
      isServerMessage({ type: 'board-state', cells: 'x', people: 2 }),
    ).toBe(false);
    expect(
      isServerMessage({ type: 'board-pixels', pixels: [[1, 1, 2]], people: 1 }),
    ).toBe(true);
    expect(
      isServerMessage({
        type: 'board-pixels',
        pixels: [[99, 1, 2]],
        people: 1,
      }),
    ).toBe(false);
  });
});

describe('server board', () => {
  it('only paints for people with the board open and within their ink', () => {
    let time = 0;
    const board = createRoomBoard(() => time);
    expect(board.paint('a', [[0, 0, 1]])).toBe(0);
    board.open('a');
    const many = Array.from(
      { length: 48 },
      (_, index) => [index, 0, 1] as [number, number, number],
    );
    expect(board.paint('a', many)).toBe(BOARD_SERVER_INK.capacity);
    time += 1_000;
    expect(board.paint('a', [[0, 5, 2]])).toBe(1);
  });

  it('keeps ink when the board is closed and opened again', () => {
    const board = createRoomBoard(() => 0);
    board.open('a');
    const many = Array.from(
      { length: 48 },
      (_, index) => [index, 1, 1] as [number, number, number],
    );
    board.paint('a', many);
    board.close('a');
    board.open('a');
    expect(board.paint('a', [[0, 2, 1]])).toBe(0);
  });

  it('batches changes and sends the whole board after a clear', () => {
    const board = createRoomBoard(() => 0);
    board.open('a');
    board.flush();
    board.paint('a', [
      [1, 1, 3],
      [1, 1, 4],
    ]);
    expect(board.flush()).toEqual({
      type: 'board-pixels',
      pixels: [[1, 1, 4]],
      people: 1,
    });
    expect(board.flush()).toBeUndefined();
    board.clear();
    const update = board.flush();
    expect(update?.type).toBe('board-state');
    expect(
      decodeBoard((update as { cells: string }).cells)?.[BOARD_WIDTH + 1],
    ).toBe(0);
  });
});

describe('app board model', () => {
  it('fills the cells crossed by a stroke', () => {
    expect(strokeCells({ x: 0, y: 0 }, { x: 3, y: 0 })).toHaveLength(4);
    expect(strokeCells({ x: 0, y: 0 }, { x: 2, y: 2 })).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 1 },
      { x: 2, y: 2 },
    ]);
  });

  it('shows own strokes at once and sends them in batches', () => {
    const model = createBoardModel(() => 0);
    expect(model.paint(2, 3, 5)).toBe('painted');
    expect(model.paint(2, 3, 5)).toBe('same');
    expect(model.cells[3 * BOARD_WIDTH + 2]).toBe(5);
    expect(model.takeBatch()).toEqual([[2, 3, 5]]);
    expect(model.pending()).toBe(0);
  });

  it('runs dry when the ink is spent', () => {
    const model = createBoardModel(() => 0);
    let result = '';
    for (let index = 0; index <= BOARD_CLIENT_INK.capacity; index++)
      result = model.paint(index % BOARD_WIDTH, 0, 1);
    expect(result).toBe('dry');
  });

  it('keeps unsent strokes over a board from the server', () => {
    const model = createBoardModel(() => 0);
    model.paint(0, 0, 7);
    model.load(new Uint8Array(BOARD_CELLS), 2);
    expect(model.cells[0]).toBe(7);
    model.apply([[0, 0, 3]], 2);
    expect(model.cells[0]).toBe(7);
    model.apply([[1, 0, 3]], 3);
    expect(model.cells[1]).toBe(3);
    expect(model.people()).toBe(3);
  });
});

describe('board view', () => {
  const props = {
    status: 'open' as const,
    people: 3,
    ink: 0.5,
    dry: false,
    color: 9,
    canClear: false,
    confirmClear: false,
  };

  it('shows the palette, people and close, and hides clear for others', () => {
    const html = renderToStaticMarkup(createElement(RoomBoardView, props));
    expect(html).toContain('3 pessoas pintando');
    expect(html).toContain('data-board-color="16"');
    expect(html).toContain('aria-label="Borracha');
    expect(html).toContain('data-board="close"');
    expect(html).not.toContain('data-board="clear"');
  });

  it('asks before clearing for everyone', () => {
    const html = renderToStaticMarkup(
      createElement(RoomBoardView, {
        ...props,
        canClear: true,
        confirmClear: true,
      }),
    );
    expect(html).toContain('Limpar para todos?');
  });
});

/* Signaling server: authorization, rate limit and cleanup. */

type MessageOf<T extends ServerMessage['type']> = Extract<
  ServerMessage,
  { type: T }
>;
const services: ReturnType<typeof createSignalingServer>[] = [];
const sockets: WebSocket[] = [];

afterEach(async () => {
  for (const socket of sockets.splice(0)) socket.close();
  await Promise.all(services.splice(0).map((service) => service.close()));
});

class Peer {
  readonly inbox: ServerMessage[] = [];
  private listeners = new Set<() => void>();
  constructor(readonly socket: WebSocket) {
    socket.on('message', (data) => {
      this.inbox.push(JSON.parse(data.toString()) as ServerMessage);
      for (const listener of this.listeners) listener();
    });
  }
  send(message: Record<string, unknown>) {
    this.socket.send(JSON.stringify(message));
  }
  next<T extends ServerMessage['type']>(type: T): Promise<MessageOf<T>> {
    return new Promise((resolve, reject) => {
      const check = () => {
        const index = this.inbox.findIndex((message) => message.type === type);
        if (index < 0) return;
        const [message] = this.inbox.splice(index, 1);
        clearTimeout(timer);
        this.listeners.delete(check);
        resolve(message as MessageOf<T>);
      };
      const timer = setTimeout(() => {
        this.listeners.delete(check);
        reject(new Error(`Não recebeu ${type}.`));
      }, 2000);
      this.listeners.add(check);
      check();
    });
  }
}

async function start() {
  const service = createSignalingServer({ resumeGraceMs: 0 });
  services.push(service);
  await new Promise<void>((resolve) =>
    service.server.listen(0, '127.0.0.1', resolve),
  );
  const address = service.server.address();
  if (!address || typeof address === 'string') throw new Error('Sem endereço.');
  return `ws://127.0.0.1:${address.port}`;
}

async function peer(url: string, protocol = 5) {
  const socket = new WebSocket(url, { origin: 'app://discorja' });
  sockets.push(socket);
  const result = new Peer(socket);
  await new Promise<void>((resolve, reject) => {
    socket.once('open', resolve);
    socket.once('error', reject);
  });
  result.send({ type: 'hello', protocol });
  await result.next('hello');
  return result;
}

async function roomState(target: Peer, reason: string) {
  for (let index = 0; index < 20; index++) {
    const value = await target.next('room-state');
    if (value.reason === reason) return value;
  }
  throw new Error('Estado da sala não recebido.');
}

async function roomWithGuest() {
  const url = await start();
  const owner = await peer(url);
  const guest = await peer(url);
  owner.send({ type: 'create-room', name: 'Dono', roomName: 'Sala' });
  const created = await roomState(owner, 'created');
  guest.send({ type: 'join-room', code: created.code, name: 'Amigo' });
  await roomState(guest, 'joined');
  return { url, owner, guest, code: created.code };
}

describe('board on the signaling server', () => {
  it('requires a room', async () => {
    const url = await start();
    const lonely = await peer(url);
    lonely.send({ type: 'board-open' });
    expect((await lonely.next('error')).code).toBe('NOT_IN_ROOM');
  });

  it('shares strokes with everyone who has the board open', async () => {
    const { owner, guest } = await roomWithGuest();
    owner.send({ type: 'board-open' });
    expect((await owner.next('board-state')).people).toBe(1);
    guest.send({ type: 'board-open' });
    expect((await guest.next('board-state')).people).toBe(2);
    guest.send({ type: 'board-paint', pixels: [[3, 4, 9]] });
    let update = await owner.next('board-pixels');
    while (!update.pixels.length) update = await owner.next('board-pixels');
    expect(update).toEqual({
      type: 'board-pixels',
      pixels: [[3, 4, 9]],
      people: 2,
    });
  });

  it('does not send strokes to people with the board closed', async () => {
    const { owner, guest } = await roomWithGuest();
    owner.send({ type: 'board-open' });
    await owner.next('board-state');
    owner.send({ type: 'board-paint', pixels: [[1, 1, 1]] });
    guest.send({ type: 'board-paint', pixels: [[1, 1, 1]] });
    expect((await guest.next('error')).code).toBe('BOARD_CLOSED');
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(
      guest.inbox.some((message) => message.type.startsWith('board')),
    ).toBe(false);
  });

  it('lets only the owner or moderators clear the board', async () => {
    const { owner, guest } = await roomWithGuest();
    owner.send({ type: 'board-open' });
    await owner.next('board-state');
    guest.send({ type: 'board-open' });
    await guest.next('board-state');
    guest.send({ type: 'board-clear' });
    expect((await guest.next('error')).code).toBe('FORBIDDEN');
    owner.send({ type: 'board-paint', pixels: [[2, 2, 2]] });
    owner.send({ type: 'board-clear' });
    const cleared = await guest.next('board-state');
    expect(decodeBoard(cleared.cells)?.every((cell) => cell === 0)).toBe(true);
  });

  it('forgets the board when the room closes', async () => {
    const { url, owner, guest, code } = await roomWithGuest();
    owner.send({ type: 'board-open' });
    await owner.next('board-state');
    owner.send({ type: 'board-paint', pixels: [[5, 5, 5]] });
    await new Promise((resolve) => setTimeout(resolve, 150));
    owner.send({ type: 'close-room' });
    await guest.next('room-closed');
    const next = await peer(url);
    next.send({ type: 'create-room', name: 'Outro', roomName: 'Sala', code });
    await roomState(next, 'created');
    next.send({ type: 'board-open' });
    const fresh = await next.next('board-state');
    expect(decodeBoard(fresh.cells)?.every((cell) => cell === 0)).toBe(true);
  });

  it('stops sending to people who leave', async () => {
    const { owner, guest } = await roomWithGuest();
    owner.send({ type: 'board-open' });
    await owner.next('board-state');
    guest.send({ type: 'board-open' });
    await guest.next('board-state');
    guest.send({ type: 'leave-room' });
    let update = await owner.next('board-pixels');
    while (update.people !== 1) update = await owner.next('board-pixels');
    expect(update.people).toBe(1);
  });
});
