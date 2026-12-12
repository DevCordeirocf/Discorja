import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import {
  AIM_ROUND_MS,
  createAimGame,
  createAimSounds,
} from '../src/renderer/features/aim-trainer';
import {
  TARGET_LIFE_MS,
  TARGET_RADIUS,
} from '../src/renderer/features/aim-trainer/aim-game';
import { AimTrainerView } from '../src/renderer/views/aim-trainer';

/** The first target is centred; later ones go to the top-left corner. */
function game(reducedMotion = false) {
  let calls = 0;
  const instance = createAimGame({
    random: () => (calls++ < 2 ? 0.5 : 0),
    reducedMotion: () => reducedMotion,
  });
  instance.setArea({ width: 800, height: 600, top: 64 });
  return instance;
}

describe('aim game', () => {
  it('does nothing before it starts', () => {
    const aim = game();
    expect(aim.click(10, 10, 0)).toBeNull();
    expect(aim.stats(0)).toMatchObject({ phase: 'idle', score: 0 });
  });

  it('places targets inside the area and below the top bar', () => {
    const aim = game();
    aim.start(0);
    const [target] = aim.targets(0);
    expect(target).toMatchObject({ x: 400, radius: TARGET_RADIUS });
    expect(target!.y).toBeGreaterThan(64 + TARGET_RADIUS);
    expect(target!.y).toBeLessThan(600 - TARGET_RADIUS);
  });

  it('scores a hit more the faster it is', () => {
    const fast = game();
    fast.start(0);
    const target = fast.targets(0)[0]!;
    expect(fast.click(target.x, target.y, 100)?.hit).toBe(true);
    const slow = game();
    slow.start(0);
    expect(slow.click(target.x, target.y, 1_000)?.hit).toBe(true);
    expect(fast.stats(100).score).toBeGreaterThan(slow.stats(1_000).score);
    expect(fast.stats(100)).toMatchObject({
      hits: 1,
      accuracy: 100,
      averageReactionMs: 100,
    });
  });

  it('counts misses and lowers accuracy', () => {
    const aim = game();
    aim.start(0);
    const target = aim.targets(0)[0]!;
    expect(aim.click(5, 5, 10)).toEqual({ hit: false, points: 0, combo: 0 });
    expect(aim.click(target.x, target.y, 20)?.hit).toBe(true);
    expect(aim.stats(20)).toMatchObject({ hits: 1, misses: 1, accuracy: 50 });
  });

  it('shrinks targets and drops them when they expire', () => {
    const aim = game();
    aim.start(0);
    expect(aim.targets(TARGET_LIFE_MS / 2)[0]!.radius).toBeLessThan(
      TARGET_RADIUS,
    );
    aim.tick(TARGET_LIFE_MS);
    expect(aim.stats(TARGET_LIFE_MS).expired).toBeGreaterThan(0);
  });

  it('keeps the size with reduced motion', () => {
    const aim = game(true);
    aim.start(0);
    expect(aim.targets(1_000)[0]!.radius).toBe(TARGET_RADIUS);
  });

  it('stops the clock while paused', () => {
    const aim = game();
    aim.start(0);
    aim.pause(5_000);
    expect(aim.click(400, 300, 6_000)).toBeNull();
    expect(aim.stats(60_000).remainingMs).toBe(AIM_ROUND_MS - 5_000);
    aim.resume(60_000);
    expect(aim.stats(61_000).remainingMs).toBe(AIM_ROUND_MS - 6_000);
  });

  it('grows the combo with hits in a row and resets it on a miss', () => {
    // Every target is centred, so each click hits the newest one.
    const aim = createAimGame({ random: () => 0.5 });
    aim.setArea({ width: 800, height: 600, top: 64 });
    aim.start(0);
    const first = aim.click(400, 332, 0)!;
    aim.tick(600);
    const second = aim.click(400, 332, 600)!;
    expect(first).toMatchObject({ hit: true, points: 100, combo: 1 });
    expect(second).toMatchObject({ hit: true, points: 110, combo: 2 });
    expect(aim.click(5, 5, 610)?.combo).toBe(0);
    expect(aim.stats(610)).toMatchObject({ combo: 0, bestCombo: 2 });
  });

  it('resets the combo when a target is lost', () => {
    const aim = game();
    aim.start(0);
    const target = aim.targets(0)[0]!;
    aim.click(target.x, target.y, 10);
    aim.tick(600);
    aim.tick(600 + TARGET_LIFE_MS);
    expect(aim.stats(600 + TARGET_LIFE_MS).combo).toBe(0);
  });

  it('finishes after the round and clears the targets', () => {
    const aim = game();
    aim.start(0);
    aim.tick(AIM_ROUND_MS);
    expect(aim.stats(AIM_ROUND_MS)).toMatchObject({
      phase: 'finished',
      remainingMs: 0,
    });
    expect(aim.targets(AIM_ROUND_MS)).toEqual([]);
    expect(aim.click(400, 300, AIM_ROUND_MS + 1)).toBeNull();
  });
});

describe('aim trainer view', () => {
  const stats = createAimGame({}).stats(0);

  it('offers to start and to turn the trainer off', () => {
    const html = renderToStaticMarkup(
      createElement(AimTrainerView, { stats, best: 0, newBest: false }),
    );
    expect(html).toContain('data-aim="start"');
    expect(html).toContain('data-aim="close"');
    expect(html).toContain('Desligar treino');
    expect(html).toContain('reinicia');
  });

  it('shows the result and a new record', () => {
    const html = renderToStaticMarkup(
      createElement(AimTrainerView, {
        stats: { ...stats, phase: 'finished', score: 900, hits: 12 },
        best: 900,
        newBest: true,
      }),
    );
    expect(html).toContain('Novo recorde!');
    expect(html).toContain('Recorde: 900 pontos');
    expect(html).toContain('Jogar de novo');
  });
});

describe('aim sounds', () => {
  function fakeContext() {
    const started: number[] = [];
    const param = {
      setValueAtTime: () => undefined,
      exponentialRampToValueAtTime: () => undefined,
    };
    const node = { connect: (next: unknown) => next };
    const context = {
      state: 'running',
      currentTime: 0,
      destination: {},
      createGain: () => ({ ...node, gain: param }),
      createOscillator: () => ({
        ...node,
        type: 'sine',
        frequency: {
          ...param,
          setValueAtTime: (value: number) => started.push(value),
        },
        start: () => undefined,
        stop: () => undefined,
      }),
    };
    return { context: context as unknown as AudioContext, started };
  }

  it('stays silent when the app sounds are off', () => {
    let created = 0;
    const sounds = createAimSounds({
      preferences: () => ({ enabled: false, volume: 60 }),
      createContext: () => {
        created++;
        return fakeContext().context;
      },
    });
    sounds.play('hit', 3);
    expect(created).toBe(0);
  });

  it('raises the hit pitch as the combo grows', () => {
    const fake = fakeContext();
    const sounds = createAimSounds({
      preferences: () => ({ enabled: true, volume: 60 }),
      createContext: () => fake.context,
    });
    sounds.play('hit', 1);
    sounds.play('hit', 5);
    expect(fake.started[2]!).toBeGreaterThan(fake.started[0]!);
  });
});
