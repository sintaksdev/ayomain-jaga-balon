import { describe, expect, it } from 'vitest';
import { bumpImpulse, collisionSubsteps, HitCooldown } from '../src/game/Balloon';
import { Spawner, spawnInterval } from '../src/game/Spawner';
import type { Bumper } from '../src/pose/bumpers';

const left: Bumper = { name: 'left_wrist', x: 100, y: 0, vx: 0, vy: 0, radius: 30 };
const right: Bumper = { ...left, name: 'right_wrist' };

describe('balloon bumps', () => {
  it('pushes up from a stationary hand with horizontal offset', () => {
    expect(bumpImpulse(135, 40, left)).toEqual({ x: 75, y: -400 });
  });

  it('adds hand velocity, clamps horizontal transfer, and uses absolute vertical speed', () => {
    expect(bumpImpulse(65, 40, { ...left, vx: 600, vy: -500 })).toEqual({ x: 225, y: -750 });
    expect(bumpImpulse(65, 40, { ...left, vx: -600, vy: 500 })).toEqual({ x: -375, y: -750 });
  });

  it('substeps by relative travel even if the pointer jumps across the whole playfield', () => {
    const steps = collisionSubsteps(0.016, 500);
    expect(steps).toBeGreaterThan(1);
    expect((500 + 700 * 0.016) / steps).toBeLessThanOrEqual(14);
    expect(collisionSubsteps(0.016, 0)).toBe(1);
  });

  it('rejects repeat contact and re-entry before 250 ms, allowing a new hit at 250 ms', () => {
    const cooldown = new HitCooldown();
    expect(cooldown.contact([left], 0)).toBe(left);
    expect(cooldown.contact([left], 50)).toBeUndefined();
    cooldown.contact([], 100);
    expect(cooldown.contact([right], 249.99)).toBeUndefined();
    cooldown.contact([], 249.995);
    expect(cooldown.contact([right], 250)).toBe(right);
    expect(cooldown.contact([right], 750)).toBeUndefined();
  });
});

describe('spawner', () => {
  it('uses the per-tier linear curve and clamps it to the minimum', () => {
    expect(spawnInterval('easy', 60)).toBe(2.4);
    expect(spawnInterval('medium', 0)).toBe(2.5);
    expect(spawnInterval('hard', 15)).toBe(1.7);
    expect(spawnInterval('hard', 120)).toBe(0.8);
  });

  it('waits between spawns and does not exceed the active cap', () => {
    const spawner = new Spawner('easy');
    expect(spawner.shouldSpawn(2, 0)).toBe(false);
    expect(spawner.shouldSpawn(3, 0)).toBe(true);
    expect(spawner.shouldSpawn(5, 1)).toBe(false);
    expect(spawner.shouldSpawn(6, 1)).toBe(true);
    expect(spawner.shouldSpawn(10, 3)).toBe(false);
    expect(spawner.shouldSpawn(10.1, 2)).toBe(true);
  });
});
