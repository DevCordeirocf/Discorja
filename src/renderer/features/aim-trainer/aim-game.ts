/**
 * Rules of "Treino de mira": targets appear, shrink and disappear; clicking
 * one scores more the sooner it is hit. Times are milliseconds and every
 * method receives the current time, so tests drive the clock.
 */

export const AIM_ROUND_MS = 30_000;
export const TARGET_LIFE_MS = 1_500;
export const TARGET_RADIUS = 30;
const MIN_RADIUS = 6;
const SPAWN_EVERY_MS = 550;
const MAX_TARGETS = 3;
/** Space kept free at the edges and under the top bar. */
const EDGE = 24;
/** Each hit in a row adds 10% to the next, up to double points. */
const COMBO_STEP = 0.1;
const MAX_COMBO_BONUS = 10;

export type AimPhase = 'idle' | 'running' | 'paused' | 'finished';

export interface AimTarget {
  id: number;
  x: number;
  y: number;
  /** Game time (pauses excluded) when it appeared. */
  bornAt: number;
}

export interface AimArea {
  width: number;
  height: number;
  /** Height of the bar at the top where no target appears. */
  top: number;
}

export interface AimStats {
  phase: AimPhase;
  score: number;
  hits: number;
  misses: number;
  expired: number;
  remainingMs: number;
  /** Hits divided by clicks, 0 to 100. */
  accuracy: number;
  /** Average time to hit a target, or 0 without hits. */
  averageReactionMs: number;
  /** Hits in a row; a miss or a lost target resets it. */
  combo: number;
  bestCombo: number;
}

export interface AimClick {
  hit: boolean;
  /** Points this click added, 0 on a miss. */
  points: number;
  combo: number;
}

export function createAimGame(options: {
  random?: () => number;
  /** Targets keep their size instead of shrinking. */
  reducedMotion?: () => boolean;
}) {
  const random = options.random ?? Math.random;
  let phase: AimPhase = 'idle';
  let area: AimArea = { width: 800, height: 600, top: 72 };
  let targets: AimTarget[] = [];
  let nextId = 1;
  let score = 0;
  let hits = 0;
  let misses = 0;
  let expired = 0;
  let reactionTotal = 0;
  let combo = 0;
  let bestCombo = 0;
  /** Game time accumulated before the current running stretch. */
  let banked = 0;
  let runningSince = 0;
  let lastSpawn = -Infinity;

  const gameTime = (now: number) =>
    phase === 'running' ? banked + (now - runningSince) : banked;

  function radiusAt(target: AimTarget, time: number): number {
    if (options.reducedMotion?.()) return TARGET_RADIUS;
    const left = 1 - (time - target.bornAt) / TARGET_LIFE_MS;
    return Math.max(MIN_RADIUS, TARGET_RADIUS * left);
  }

  function spawn(time: number): void {
    const margin = EDGE + TARGET_RADIUS;
    const width = Math.max(0, area.width - margin * 2);
    const height = Math.max(0, area.height - area.top - margin * 2);
    targets.push({
      id: nextId++,
      x: margin + random() * width,
      y: area.top + margin + random() * height,
      bornAt: time,
    });
    lastSpawn = time;
  }

  function tick(now: number): void {
    if (phase !== 'running') return;
    const time = gameTime(now);
    const alive = targets.filter(
      (target) => time - target.bornAt < TARGET_LIFE_MS,
    );
    if (alive.length < targets.length) combo = 0;
    expired += targets.length - alive.length;
    targets = alive;
    if (time >= AIM_ROUND_MS) {
      banked = AIM_ROUND_MS;
      phase = 'finished';
      targets = [];
      return;
    }
    if (targets.length < MAX_TARGETS && time - lastSpawn >= SPAWN_EVERY_MS)
      spawn(time);
  }

  return {
    setArea(next: AimArea): void {
      area = next;
    },
    start(now: number): void {
      phase = 'running';
      targets = [];
      score = hits = misses = expired = reactionTotal = 0;
      combo = bestCombo = 0;
      banked = 0;
      runningSince = now;
      lastSpawn = -Infinity;
      tick(now);
    },
    pause(now: number): void {
      if (phase !== 'running') return;
      banked = gameTime(now);
      phase = 'paused';
    },
    resume(now: number): void {
      if (phase !== 'paused') return;
      phase = 'running';
      runningSince = now;
    },
    /** Ends the round without a result, for example when the trainer closes. */
    reset(): void {
      phase = 'idle';
      targets = [];
      banked = 0;
    },
    tick,
    /** A click on the playing field, or `null` when no round is running. */
    click(x: number, y: number, now: number): AimClick | null {
      if (phase !== 'running') return null;
      tick(now);
      if (phase !== 'running') return null;
      const time = gameTime(now);
      const target = [...targets]
        .reverse()
        .find(
          (item) =>
            Math.hypot(item.x - x, item.y - y) <= radiusAt(item, time) + 2,
        );
      if (!target) {
        misses++;
        combo = 0;
        return { hit: false, points: 0, combo };
      }
      targets = targets.filter((item) => item !== target);
      const age = time - target.bornAt;
      hits++;
      reactionTotal += age;
      combo++;
      bestCombo = Math.max(bestCombo, combo);
      const speed = 50 + 50 * Math.max(0, 1 - age / TARGET_LIFE_MS);
      const bonus = 1 + COMBO_STEP * Math.min(combo - 1, MAX_COMBO_BONUS);
      const points = Math.round(speed * bonus);
      score += points;
      return { hit: true, points, combo };
    },
    /** Targets with their current radius, for drawing. */
    targets(now: number): Array<AimTarget & { radius: number }> {
      const time = gameTime(now);
      return targets.map((target) => ({
        ...target,
        radius: radiusAt(target, time),
      }));
    },
    stats(now: number): AimStats {
      const clicks = hits + misses;
      return {
        phase,
        score,
        hits,
        misses,
        expired,
        remainingMs: Math.max(0, AIM_ROUND_MS - gameTime(now)),
        accuracy: clicks ? Math.round((hits / clicks) * 100) : 0,
        averageReactionMs: hits ? Math.round(reactionTotal / hits) : 0,
        combo,
        bestCombo,
      };
    },
  };
}

export type AimGame = ReturnType<typeof createAimGame>;
