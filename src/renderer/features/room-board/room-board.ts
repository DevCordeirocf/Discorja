import {
  BOARD_COLORS,
  BOARD_HEIGHT,
  BOARD_WIDTH,
  decodeBoard,
} from '../../../shared/board';
import type { ClientMessage, ServerMessage } from '../../../shared/protocol';
import { createBoardModel, strokeCells, type BoardModel } from './board-model';

const SEND_EVERY_MS = 120;
const OPEN_TIMEOUT_MS = 6_000;
const POP_MS = 160;
const FLASH_MS = 320;
const CONFIRM_CLEAR_MS = 3_000;
const DRY_MS = 600;
/** The board fills the window; the bars float over its edges. */
const EDGE = 14;
/** Painted cells are see-through, so the app stays readable behind them. */
const PIXEL_ALPHA = 0.4;

export interface RoomBoardViewState {
  status: 'connecting' | 'open';
  people: number;
  ink: number;
  dry: boolean;
  color: number;
  canClear: boolean;
  confirmClear: boolean;
}

export interface RoomBoardRoom {
  /** Changes when the room or the connection changes. */
  key: string;
  canClear: boolean;
}

type BoardMessage = Extract<
  ServerMessage,
  { type: 'board-state' | 'board-pixels' }
>;

export interface RoomBoardDeps {
  host: HTMLElement;
  background: () => HTMLElement[];
  mountView: (element: HTMLElement) => {
    render: (state: RoomBoardViewState) => void;
    unmount: () => void;
  };
  classes: { layer: string; canvas: string; view: string };
  /** Sends to the room's server; false when the connection is down. */
  send: (message: ClientMessage) => boolean;
  notify: (text: string) => void;
  sound?: (kind: 'pop' | 'clear') => void;
  reducedMotion: () => boolean;
  now?: () => number;
}

/**
 * "Quadro da sala": a transparent layer over the app where everyone in the
 * room paints the same pixel board. Like "Treino de mira", the app behind it
 * is inert until the board is closed.
 */
export function createRoomBoard(deps: RoomBoardDeps) {
  const now = deps.now ?? (() => performance.now());
  let room: RoomBoardRoom | null = null;
  let model: BoardModel = createBoardModel(now);
  /** Rooms whose server answered that it has no board. */
  let unsupportedKey = '';
  let status: 'closed' | 'connecting' | 'open' = 'closed';
  let layer: HTMLDivElement | null = null;
  let canvas: HTMLCanvasElement | null = null;
  let view: ReturnType<RoomBoardDeps['mountView']> | null = null;
  let inerted: HTMLElement[] = [];
  let returnFocus: HTMLElement | null = null;
  let resizeObserver: ResizeObserver | null = null;
  let frame = 0;
  let sendTimer: ReturnType<typeof setTimeout> | undefined;
  let openTimer: ReturnType<typeof setTimeout> | undefined;
  let confirmTimer: ReturnType<typeof setTimeout> | undefined;
  let color = 9;
  let confirmClear = false;
  let dryAt = -Infinity;
  let lastPop = -Infinity;
  let stroke: { color: number; x: number; y: number } | null = null;
  let hover: { x: number; y: number } | null = null;
  let layout = { left: 0, top: 0, cellWidth: 8, cellHeight: 8 };
  let lastViewKey = '';

  function renderView(force = false): void {
    if (!view || status === 'closed') return;
    const time = now();
    const state: RoomBoardViewState = {
      status,
      people: model.people(),
      ink: Math.round(model.inkLevel() * 20) / 20,
      dry: time - dryAt < DRY_MS,
      color,
      canClear: !!room?.canClear,
      confirmClear,
    };
    const key = JSON.stringify(state);
    if (!force && key === lastViewKey) return;
    lastViewKey = key;
    view.render(state);
  }

  function flushStrokes(): void {
    sendTimer = undefined;
    if (status !== 'open') return;
    const batch = model.takeBatch();
    if (batch.length && !deps.send({ type: 'board-paint', pixels: batch }))
      return;
    if (model.pending()) scheduleSend();
  }

  function scheduleSend(): void {
    sendTimer ??= setTimeout(flushStrokes, SEND_EVERY_MS);
  }

  function resize(): void {
    if (!layer || !canvas) return;
    const scale = window.devicePixelRatio || 1;
    const { width, height } = layer.getBoundingClientRect();
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    layout = {
      left: EDGE,
      top: EDGE,
      cellWidth: Math.max(4, (width - EDGE * 2) / BOARD_WIDTH),
      cellHeight: Math.max(4, (height - EDGE * 2) / BOARD_HEIGHT),
    };
  }

  function draw(): void {
    if (!canvas) return;
    const context = canvas.getContext('2d');
    if (!context) return;
    const time = now();
    const scale = window.devicePixelRatio || 1;
    const { left, top, cellWidth, cellHeight } = layout;
    const width = cellWidth * BOARD_WIDTH;
    const height = cellHeight * BOARD_HEIGHT;
    const calm = deps.reducedMotion();
    context.setTransform(scale, 0, 0, scale, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);

    // A very faint grid: the app stays visible through empty cells.
    context.strokeStyle = 'rgb(166 223 200 / 1.2%)';
    context.lineWidth = 1;
    context.beginPath();
    for (let x = 1; x < BOARD_WIDTH; x++) {
      const lineX = Math.round(left + x * cellWidth) + 0.5;
      context.moveTo(lineX, top);
      context.lineTo(lineX, top + height);
    }
    for (let y = 1; y < BOARD_HEIGHT; y++) {
      const lineY = Math.round(top + y * cellHeight) + 0.5;
      context.moveTo(left, lineY);
      context.lineTo(left + width, lineY);
    }
    context.stroke();
    context.strokeStyle = 'rgb(166 223 200 / 8%)';
    context.strokeRect(left - 0.5, top - 0.5, width + 1, height + 1);

    for (let index = 0; index < model.cells.length; index++) {
      const value = model.cells[index]!;
      const x = left + (index % BOARD_WIDTH) * cellWidth;
      const y = top + Math.floor(index / BOARD_WIDTH) * cellHeight;
      const age = time - model.changedAt[index]!;
      if (value) {
        const grow = !calm && age < POP_MS ? 1 + 0.35 * (1 - age / POP_MS) : 1;
        const w = cellWidth * grow;
        const h = cellHeight * grow;
        context.fillStyle = BOARD_COLORS[value - 1]!;
        context.globalAlpha = PIXEL_ALPHA;
        context.fillRect(
          x - (w - cellWidth) / 2,
          y - (h - cellHeight) / 2,
          w + 0.5,
          h + 0.5,
        );
        context.globalAlpha = 1;
      }
      if (model.remote[index] && age < FLASH_MS) {
        context.fillStyle = `rgb(255 255 255 / ${0.35 * (1 - age / FLASH_MS)})`;
        context.fillRect(x, y, cellWidth, cellHeight);
      }
    }

    if (hover && status === 'open') {
      context.strokeStyle = color ? BOARD_COLORS[color - 1]! : '#ff8f8f';
      context.lineWidth = 2;
      context.strokeRect(
        left + hover.x * cellWidth + 1,
        top + hover.y * cellHeight + 1,
        cellWidth - 2,
        cellHeight - 2,
      );
    }
  }

  function loop(): void {
    draw();
    renderView();
    frame = requestAnimationFrame(loop);
  }

  function cellAt(event: PointerEvent): { x: number; y: number } | null {
    if (!layer) return null;
    const box = layer.getBoundingClientRect();
    const x = Math.floor(
      (event.clientX - box.left - layout.left) / layout.cellWidth,
    );
    const y = Math.floor(
      (event.clientY - box.top - layout.top) / layout.cellHeight,
    );
    if (x < 0 || y < 0 || x >= BOARD_WIDTH || y >= BOARD_HEIGHT) return null;
    return { x, y };
  }

  function paintTo(target: { x: number; y: number }): void {
    if (!stroke) return;
    for (const point of strokeCells(stroke, target)) {
      const result = model.paint(point.x, point.y, stroke.color);
      if (result === 'dry') {
        dryAt = now();
        stroke = null;
        break;
      }
      if (result === 'painted') {
        if (now() - lastPop > 70) {
          lastPop = now();
          deps.sound?.('pop');
        }
        scheduleSend();
      }
    }
    if (stroke) {
      stroke.x = target.x;
      stroke.y = target.y;
    }
  }

  function onPointerDown(event: PointerEvent): void {
    if (status !== 'open' || (event.button !== 0 && event.button !== 2)) return;
    if ((event.target as Element).closest('button, header, [role="toolbar"]'))
      return;
    const target = cellAt(event);
    if (!target) return;
    event.preventDefault();
    layer?.setPointerCapture?.(event.pointerId);
    stroke = { color: event.button === 2 ? 0 : color, ...target };
    paintTo(target);
  }

  function onPointerMove(event: PointerEvent): void {
    const target = cellAt(event);
    hover = target;
    if (stroke && target) paintTo(target);
  }

  const endStroke = () => {
    stroke = null;
  };
  const onLeave = () => {
    hover = null;
  };
  const blockMenu = (event: Event) => event.preventDefault();

  function setColor(value: number): void {
    color = value;
    renderView(true);
  }

  function askClear(): void {
    if (!room?.canClear) return;
    if (!confirmClear) {
      confirmClear = true;
      clearTimeout(confirmTimer);
      confirmTimer = setTimeout(() => {
        confirmClear = false;
        renderView(true);
      }, CONFIRM_CLEAR_MS);
      renderView(true);
      return;
    }
    confirmClear = false;
    clearTimeout(confirmTimer);
    if (deps.send({ type: 'board-clear' })) deps.sound?.('clear');
    renderView(true);
  }

  function onClick(event: MouseEvent): void {
    const target = event.target as Element;
    const swatch = target.closest<HTMLElement>('[data-board-color]');
    if (swatch) {
      setColor(Number(swatch.dataset.boardColor));
      return;
    }
    const action = target.closest<HTMLElement>('[data-board]')?.dataset.board;
    if (action === 'close') close();
    else if (action === 'clear') askClear();
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    const key = event.key.toLowerCase();
    if (key === 'escape') close();
    else if (/^[0-9]$/.test(key)) setColor(key === '0' ? 10 : Number(key));
    else if (key === 'e') setColor(0);
    else return;
    event.preventDefault();
    event.stopPropagation();
  }

  function showLayer(): void {
    returnFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    layer = document.createElement('div');
    layer.className = `room-board ${deps.classes.layer}`;
    layer.setAttribute('role', 'dialog');
    layer.setAttribute('aria-modal', 'true');
    layer.setAttribute('aria-label', 'Quadro da sala');
    layer.tabIndex = -1;
    canvas = document.createElement('canvas');
    canvas.className = deps.classes.canvas;
    canvas.setAttribute('aria-hidden', 'true');
    const viewElement = document.createElement('div');
    viewElement.className = deps.classes.view;
    layer.append(canvas, viewElement);
    deps.host.append(layer);
    inerted = deps.background().filter((element) => !element.inert);
    for (const element of inerted) element.inert = true;
    layer.addEventListener('pointerdown', onPointerDown);
    layer.addEventListener('pointermove', onPointerMove);
    layer.addEventListener('pointerup', endStroke);
    layer.addEventListener('pointercancel', endStroke);
    layer.addEventListener('pointerleave', onLeave);
    layer.addEventListener('click', onClick);
    layer.addEventListener('contextmenu', blockMenu);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('blur', endStroke);
    resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(layer);
    resize();
    view = deps.mountView(viewElement);
    lastViewKey = '';
    renderView(true);
    layer.focus();
    frame = requestAnimationFrame(loop);
  }

  function open(): void {
    if (status !== 'closed') return;
    if (!room) return;
    if (unsupportedKey === room.key) {
      deps.notify(
        'O servidor desta sala ainda não tem o quadro. Atualize o servidor para usar.',
      );
      return;
    }
    if (!deps.send({ type: 'board-open' })) {
      deps.notify('Sem conexão com a sala. Tente de novo em instantes.');
      return;
    }
    status = 'connecting';
    showLayer();
    openTimer = setTimeout(() => {
      if (status !== 'connecting') return;
      close();
      deps.notify('O quadro não respondeu. Tente abrir de novo.');
    }, OPEN_TIMEOUT_MS);
  }

  function close(tellServer = true): void {
    if (status === 'closed') return;
    if (tellServer && status === 'open') {
      flushStrokes();
      deps.send({ type: 'board-close' });
    }
    status = 'closed';
    clearTimeout(openTimer);
    clearTimeout(sendTimer);
    clearTimeout(confirmTimer);
    sendTimer = undefined;
    confirmClear = false;
    stroke = null;
    hover = null;
    cancelAnimationFrame(frame);
    resizeObserver?.disconnect();
    resizeObserver = null;
    document.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('blur', endStroke);
    view?.unmount();
    view = null;
    layer?.remove();
    layer = null;
    canvas = null;
    for (const element of inerted) element.inert = false;
    inerted = [];
    if (returnFocus?.isConnected) returnFocus.focus();
    returnFocus = null;
  }

  return {
    open,
    close: () => close(),
    isOpen: () => status !== 'closed',
    /** Keeps the board tied to the current room; closes it when that ends. */
    setRoom(next: RoomBoardRoom | null): void {
      if (next?.key !== room?.key) {
        close(false);
        model = createBoardModel(now);
      }
      const canClearChanged = room?.canClear !== next?.canClear;
      room = next;
      if (canClearChanged) renderView(true);
    },
    /** After the connection resumed, ask again for the whole board. */
    resumed(): void {
      if (status === 'open') deps.send({ type: 'board-open' });
    },
    receive(message: BoardMessage): void {
      if (status === 'closed') return;
      if (message.type === 'board-state') {
        const cells = decodeBoard(message.cells);
        if (!cells) return;
        model.load(cells, message.people);
        if (status === 'connecting') {
          status = 'open';
          clearTimeout(openTimer);
        }
      } else if (status === 'open') model.apply(message.pixels, message.people);
      renderView();
    },
    /**
     * Errors that answer a board request. Returns true when the error was
     * about the board, so the app does not show the generic message.
     */
    handleError(code: string, text: string): boolean {
      if (status === 'connecting' && code === 'INVALID_MESSAGE') {
        // Older servers do not know the board. Ask only once per room, as
        // they close the connection after a few unknown messages.
        unsupportedKey = room?.key ?? '';
        close(false);
        deps.notify(
          'O servidor desta sala ainda não tem o quadro. Atualize o servidor para usar.',
        );
        return true;
      }
      if (
        status !== 'closed' &&
        (code === 'BOARD_CLOSED' ||
          code === 'FORBIDDEN' ||
          (status === 'connecting' && code === 'PROTOCOL_MISMATCH'))
      ) {
        if (code !== 'FORBIDDEN') close(false);
        deps.notify(text);
        return true;
      }
      return false;
    },
  };
}
