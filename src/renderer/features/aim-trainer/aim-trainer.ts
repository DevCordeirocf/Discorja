import { createAimGame, type AimStats } from './aim-game';
import type { AimSound } from './aim-sounds';

/** Space under the top bar kept free of targets. */
const BAR_HEIGHT = 72;
const PARTICLE_MS = 480;
const FLOAT_MS = 650;
const MISS_MS = 260;
const PULSE_MS = 450;
/** A click right after a round ends does not start the next one. */
const RESTART_GUARD_MS = 600;
const PURPLE = '#b8a0ff';
const MINT = '#a6dfc8';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  at: number;
  color: string;
}

interface FloatText {
  x: number;
  y: number;
  at: number;
  text: string;
  size: number;
  color: string;
}

export interface AimTrainerViewState {
  stats: AimStats;
  best: number;
  newBest: boolean;
}

export interface AimTrainerDeps {
  /** Where the full-window layer is added, normally `document.body`. */
  host: HTMLElement;
  /** App areas made inert while the trainer is on, so no click reaches them. */
  background: () => HTMLElement[];
  /** Draws the bar and panels into the given element; returns an unmount. */
  mountView: (element: HTMLElement) => {
    render: (state: AimTrainerViewState) => void;
    unmount: () => void;
  };
  /** Tailwind classes, kept in a `.tsx` view so the build generates them. */
  classes: { layer: string; canvas: string; view: string };
  loadBest: () => number;
  saveBest: (score: number) => void;
  reducedMotion: () => boolean;
  sound?: (sound: AimSound, combo?: number) => void;
  now?: () => number;
}

/**
 * "Treino de mira": a layer over the whole Discorja window. While it is on,
 * the rest of the app is inert, so a stray click cannot reach a button such
 * as "Encerrar sala"; only "Desligar treino" turns it off.
 */
export function createAimTrainer(deps: AimTrainerDeps) {
  const now = deps.now ?? (() => performance.now());
  const game = createAimGame({ reducedMotion: deps.reducedMotion });
  let layer: HTMLDivElement | null = null;
  let canvas: HTMLCanvasElement | null = null;
  let view: ReturnType<AimTrainerDeps['mountView']> | null = null;
  let frame = 0;
  let resizeObserver: ResizeObserver | null = null;
  let inerted: HTMLElement[] = [];
  let returnFocus: HTMLElement | null = null;
  let best = 0;
  let newBest = false;
  let lastViewKey = '';
  let particles: Particle[] = [];
  let floats: FloatText[] = [];
  let misses: Array<{ x: number; y: number; at: number }> = [];
  let pulseAt = -Infinity;
  let finishedAt = -Infinity;
  const play = (sound: AimSound, combo?: number) => deps.sound?.(sound, combo);

  function renderView(force = false): void {
    const stats = game.stats(now());
    const key = `${stats.phase}|${stats.score}|${Math.ceil(stats.remainingMs / 1000)}|${best}`;
    if (!force && key === lastViewKey) return;
    lastViewKey = key;
    view?.render({ stats, best, newBest });
  }

  function focusAction(name: string): void {
    layer?.querySelector<HTMLButtonElement>(`[data-aim="${name}"]`)?.focus();
  }

  function drawTarget(
    context: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
  ): void {
    const ring = (size: number, color: string) => {
      context.beginPath();
      context.arc(x, y, size, 0, Math.PI * 2);
      context.fillStyle = color;
      context.fill();
    };
    // The dark halo keeps targets visible over any part of the app.
    ring(radius + 3, 'rgb(10 10 14 / 60%)');
    ring(radius, PURPLE);
    ring(radius * 0.62, '#1b1530');
    ring(radius * 0.28, '#ffffff');
  }

  function drawPulse(context: CanvasRenderingContext2D, time: number): void {
    const progress = (time - pulseAt) / PULSE_MS;
    if (progress < 0 || progress >= 1 || !canvas) return;
    const width = canvas.width / (window.devicePixelRatio || 1);
    const height = canvas.height / (window.devicePixelRatio || 1);
    const depth = 90;
    const alpha = 0.45 * (1 - progress);
    const edges: Array<
      [number, number, number, number, number, number, number, number]
    > = [
      [0, 0, 0, depth, 0, 0, width, depth],
      [0, height, 0, height - depth, 0, height - depth, width, depth],
      [0, 0, depth, 0, 0, 0, depth, height],
      [width, 0, width - depth, 0, width - depth, 0, depth, height],
    ];
    for (const [x0, y0, x1, y1, rx, ry, rw, rh] of edges) {
      const gradient = context.createLinearGradient(x0, y0, x1, y1);
      gradient.addColorStop(0, `rgb(184 160 255 / ${alpha})`);
      gradient.addColorStop(1, 'rgb(184 160 255 / 0)');
      context.fillStyle = gradient;
      context.fillRect(rx, ry, rw, rh);
    }
  }

  function draw(time: number): void {
    if (!canvas) return;
    const context = canvas.getContext('2d');
    if (!context) return;
    const scale = window.devicePixelRatio || 1;
    context.setTransform(scale, 0, 0, scale, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
    drawPulse(context, time);
    for (const target of game.targets(time))
      drawTarget(context, target.x, target.y, target.radius);

    particles = particles.filter((item) => time - item.at < PARTICLE_MS);
    for (const item of particles) {
      const age = (time - item.at) / 1000;
      const progress = (time - item.at) / PARTICLE_MS;
      context.globalAlpha = 1 - progress;
      context.fillStyle = item.color;
      context.beginPath();
      context.arc(
        item.x + item.vx * age,
        item.y + item.vy * age + 260 * age * age,
        3 * (1 - progress) + 1,
        0,
        Math.PI * 2,
      );
      context.fill();
    }

    misses = misses.filter((item) => time - item.at < MISS_MS);
    context.strokeStyle = '#ff8f8f';
    context.lineWidth = 2;
    for (const item of misses) {
      context.globalAlpha = 1 - (time - item.at) / MISS_MS;
      context.beginPath();
      context.moveTo(item.x - 5, item.y - 5);
      context.lineTo(item.x + 5, item.y + 5);
      context.moveTo(item.x + 5, item.y - 5);
      context.lineTo(item.x - 5, item.y + 5);
      context.stroke();
    }

    floats = floats.filter((item) => time - item.at < FLOAT_MS);
    context.textAlign = 'center';
    context.lineJoin = 'round';
    for (const item of floats) {
      const progress = (time - item.at) / FLOAT_MS;
      const rise = deps.reducedMotion() ? 0 : 36 * progress;
      context.globalAlpha = progress < 0.7 ? 1 : 1 - (progress - 0.7) / 0.3;
      context.font = `800 ${item.size}px Inter, "Segoe UI", sans-serif`;
      context.lineWidth = 4;
      context.strokeStyle = 'rgb(10 10 14 / 75%)';
      context.strokeText(item.text, item.x, item.y - rise);
      context.fillStyle = item.color;
      context.fillText(item.text, item.x, item.y - rise);
    }
    context.globalAlpha = 1;
  }

  function loop(): void {
    const time = now();
    const before = game.stats(time).phase;
    game.tick(time);
    const after = game.stats(time);
    if (before === 'running' && after.phase === 'finished') finishRound(after);
    draw(time);
    renderView();
    frame = requestAnimationFrame(loop);
  }

  function finishRound(stats: AimStats): void {
    finishedAt = now();
    newBest = stats.score > best && stats.score > 0;
    if (newBest) {
      best = stats.score;
      deps.saveBest(best);
    }
    play(newBest ? 'record' : 'end');
    if (newBest) pulseAt = now();
    renderView(true);
    focusAction('start');
  }

  function resize(): void {
    if (!layer || !canvas) return;
    const scale = window.devicePixelRatio || 1;
    const { width, height } = layer.getBoundingClientRect();
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    game.setArea({ width, height, top: BAR_HEIGHT });
  }

  function pause(): void {
    game.pause(now());
    renderView(true);
    focusAction('resume');
  }

  function resume(): void {
    game.resume(now());
    renderView(true);
    layer?.focus();
  }

  function start(): void {
    newBest = false;
    particles = [];
    floats = [];
    misses = [];
    play('start');
    game.start(now());
    renderView(true);
    // Keeps Esc and Space away from the button that started the round.
    layer?.focus();
  }

  function onPointerDown(event: PointerEvent): void {
    if (!layer || event.button !== 0) return;
    if ((event.target as Element).closest('button, header, section')) return;
    event.preventDefault();
    const box = layer.getBoundingClientRect();
    const x = event.clientX - box.left;
    const y = event.clientY - box.top;
    const time = now();
    const phase = game.stats(time).phase;
    if (phase === 'paused') return resume();
    if (phase !== 'running') {
      if (time - finishedAt >= RESTART_GUARD_MS) start();
      return;
    }
    const result = game.click(x, y, time);
    if (!result) return;
    if (!result.hit) {
      misses.push({ x, y, at: time });
      play('miss');
      return;
    }
    play('hit', result.combo);
    floats.push({
      x,
      y: y - 18,
      at: time,
      text: `+${result.points}`,
      size: 18,
      color: '#ffffff',
    });
    if (result.combo >= 3)
      floats.push({
        x,
        y: y - 42,
        at: time,
        text: `${result.combo}×`,
        size: 14 + Math.min(result.combo, 12),
        color: MINT,
      });
    if (result.combo % 5 === 0) pulseAt = time;
    if (deps.reducedMotion()) return;
    const count = 10 + Math.min(result.combo, 10);
    for (let index = 0; index < count; index++) {
      const angle = (Math.PI * 2 * index) / count + Math.random() * 0.4;
      const speed = 110 + Math.random() * 170;
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 60,
        at: time,
        color: index % 3 === 0 ? MINT : PURPLE,
      });
    }
  }

  function onClick(event: MouseEvent): void {
    const button = (event.target as Element).closest<HTMLElement>('[data-aim]');
    if (!button) return;
    const action = button.dataset.aim;
    if (action === 'start') start();
    else if (action === 'pause') pause();
    else if (action === 'resume') resume();
    else if (action === 'close') close();
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    const phase = game.stats(now()).phase;
    const onButton =
      document.activeElement instanceof HTMLButtonElement &&
      layer?.contains(document.activeElement);
    const key = event.key.toLowerCase();
    if (key === 'escape') {
      if (phase === 'running') pause();
    } else if (key === 'r') {
      if (!event.repeat) start();
    } else if (key === ' ' || key === 'enter') {
      // A focused button handles its own Enter and Space.
      if (onButton || event.repeat) return;
      if (phase === 'paused') resume();
      else if (phase !== 'running') start();
    } else return;
    event.preventDefault();
    event.stopPropagation();
  }

  const onWindowBlur = () => {
    if (game.stats(now()).phase === 'running') pause();
  };
  const onVisibility = () => {
    if (document.hidden) onWindowBlur();
  };
  const blockMenu = (event: Event) => event.preventDefault();

  function open(): void {
    if (layer) return;
    returnFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    best = Math.max(0, Math.floor(deps.loadBest()) || 0);
    newBest = false;
    layer = document.createElement('div');
    layer.className = `aim-trainer ${deps.classes.layer}`;
    layer.setAttribute('role', 'dialog');
    layer.setAttribute('aria-modal', 'true');
    layer.setAttribute('aria-label', 'Treino de mira');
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
    layer.addEventListener('click', onClick);
    layer.addEventListener('contextmenu', blockMenu);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('blur', onWindowBlur);
    document.addEventListener('visibilitychange', onVisibility);
    resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(layer);
    resize();

    view = deps.mountView(viewElement);
    game.reset();
    finishedAt = -Infinity;
    pulseAt = -Infinity;
    lastViewKey = '';
    renderView(true);
    focusAction('start');
    frame = requestAnimationFrame(loop);
  }

  function close(): void {
    if (!layer) return;
    cancelAnimationFrame(frame);
    resizeObserver?.disconnect();
    resizeObserver = null;
    document.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('blur', onWindowBlur);
    document.removeEventListener('visibilitychange', onVisibility);
    game.reset();
    view?.unmount();
    view = null;
    layer.remove();
    layer = null;
    canvas = null;
    for (const element of inerted) element.inert = false;
    inerted = [];
    if (returnFocus?.isConnected) returnFocus.focus();
    returnFocus = null;
  }

  return {
    open,
    close,
    isOpen: () => layer !== null,
  };
}
