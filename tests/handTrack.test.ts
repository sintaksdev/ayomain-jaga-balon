import { describe, expect, it } from 'vitest';
import { HAND_NAV } from '../src/config';
import type { ScoredPoint } from '../src/pose/bumpers';
import { CursorFilter, HandLock, HandPresence, stabilizeReach } from '../src/pose/handTrack';
import type { TrackedHand } from '../src/pose/handTrack';

const wrist = (x: number, y: number, score: number): ScoredPoint => ({ x, y, score });
const frame = (entries: Record<string, ScoredPoint>): ReadonlyMap<string, ScoredPoint> => new Map(Object.entries(entries));

describe('hand presence', () => {
  it('ignores a one-frame false detection', () => {
    const presence = new HandPresence();
    expect(presence.update(frame({ left_wrist: wrist(10, 10, 0.92) }), 0)).toEqual([]);
    expect(presence.update(frame({}), 60)).toEqual([]);
    expect(presence.update(frame({ left_wrist: wrist(10, 10, 0.92) }), 120)).toEqual([]);
  });

  it('confirms a hand only after it stays above the acquire threshold', () => {
    const presence = new HandPresence();
    expect(presence.update(frame({ left_wrist: wrist(1, 2, 0.6) }), 0)).toEqual([]);
    expect(presence.update(frame({ left_wrist: wrist(1, 2, 0.6) }), HAND_NAV.confirmMs - 1)).toEqual([]);
    expect(presence.update(frame({ left_wrist: wrist(1, 2, 0.6) }), HAND_NAV.confirmMs))
      .toEqual([{ wrist: 'left_wrist', x: 1, y: 2 }]);
  });

  it('never confirms a wrist that only scores below the acquire threshold', () => {
    const presence = new HandPresence();
    for (let now = 0; now <= 2000; now += 50) {
      expect(presence.update(frame({ left_wrist: wrist(1, 2, HAND_NAV.minConfidence - 0.01) }), now)).toEqual([]);
    }
  });

  it('keeps a confirmed hand through a brief dip and releases it after the grace period', () => {
    const presence = new HandPresence();
    presence.update(frame({ left_wrist: wrist(1, 2, 0.9) }), 0);
    expect(presence.update(frame({ left_wrist: wrist(1, 2, 0.9) }), HAND_NAV.confirmMs)).toHaveLength(1);
    expect(presence.update(frame({ left_wrist: wrist(5, 6, HAND_NAV.keepConfidence) }), 200))
      .toEqual([{ wrist: 'left_wrist', x: 5, y: 6 }]);
    expect(presence.update(frame({}), 200 + HAND_NAV.releaseMs)).toHaveLength(1);
    expect(presence.update(frame({}), 200 + HAND_NAV.releaseMs + 1)).toEqual([]);
  });

  it('drops the hand when its score collapses and the grace period already expired', () => {
    const presence = new HandPresence();
    presence.update(frame({ left_wrist: wrist(1, 2, 0.9) }), 0);
    presence.update(frame({ left_wrist: wrist(1, 2, 0.9) }), HAND_NAV.confirmMs);
    expect(presence.update(frame({ left_wrist: wrist(1, 2, 0.2) }), 900)).toEqual([]);
  });
});

describe('hand lock', () => {
  const left: TrackedHand = { wrist: 'left_wrist', x: 0, y: 0 };
  const right: TrackedHand = { wrist: 'right_wrist', x: 1, y: 1 };

  it('prefers the right hand when both are visible', () => {
    const lock = new HandLock();
    expect(lock.pick([left, right])).toBe(right);
    expect(lock.wrist).toBe('right_wrist');
  });

  it('falls back to the left hand when the right is not visible', () => {
    const lock = new HandLock();
    expect(lock.pick([left])).toBe(left);
  });

  it('keeps the locked hand instead of hopping between hands', () => {
    const lock = new HandLock();
    expect(lock.pick([left])).toBe(left);
    expect(lock.pick([right, left])).toBe(left);
    expect(lock.pick([left, right])).toBe(left);
  });

  it('re-acquires the right hand once the left hand disappears', () => {
    const lock = new HandLock();
    lock.pick([left]);
    expect(lock.pick([left, right])).toBe(left);
    expect(lock.pick([right])).toBe(right);
  });

  it('hands over only when the locked hand disappears', () => {
    const lock = new HandLock();
    lock.pick([left]);
    expect(lock.pick([right])).toBe(right);
    expect(lock.wrist).toBe('right_wrist');
    expect(lock.pick([])).toBeUndefined();
  });
});

describe('cursor filter', () => {
  it('keeps the cursor still while the hand jitters inside the dead zone', () => {
    const filter = new CursorFilter();
    const start = { x: 400, y: 300 };
    expect(filter.update(start)).toEqual(start);
    let point = start;
    for (let frame = 0; frame < 60; frame++) {
      point = filter.update({ x: 400 + (frame % 2 ? 5 : -5), y: 300 + (frame % 3 ? 4 : -4) });
    }
    expect(point).toEqual(start);
  });

  it('discards a one-frame position spike', () => {
    const filter = new CursorFilter();
    const start = { x: 400, y: 300 };
    filter.update(start);
    filter.update(start);
    expect(filter.update({ x: 700, y: 300 })).toEqual(start);
  });

  it('follows a deliberate move smoothly without snapping', () => {
    const filter = new CursorFilter();
    filter.update({ x: 100, y: 100 });
    const moved = filter.update({ x: 300, y: 100 });
    expect(moved.x).toBeGreaterThan(100);
    expect(moved.x).toBeLessThan(300);
  });

  it('caps a false-detection teleport so the cursor cannot jump across the screen', () => {
    const filter = new CursorFilter();
    filter.update({ x: 0, y: 0 });
    const first = filter.update({ x: 2000, y: 0 }).x;
    const second = filter.update({ x: 2000, y: 0 }).x;
    expect(first).toBe(HAND_NAV.maxCursorStepPx);
    expect(second).toBe(2 * HAND_NAV.maxCursorStepPx);
  });
});

describe('reach stabilizer', () => {
  const area = { x: 100, y: 100, halfWidth: 200, halfHeight: 150 };

  it('keeps the first measured workspace', () => {
    expect(stabilizeReach(undefined, area)).toBe(area);
  });

  it('ignores shoulder drift inside the dead zone', () => {
    expect(stabilizeReach(area, { ...area, x: area.x + HAND_NAV.reachDeadZonePx - 1 })).toBe(area);
  });

  it('damps a real workspace change instead of re-scaling it in one frame', () => {
    const damped = stabilizeReach(area, { ...area, x: 300, halfWidth: 300 });
    expect(damped.x).toBeGreaterThan(area.x);
    expect(damped.x).toBeLessThan(300);
    expect(damped.halfWidth).toBeGreaterThan(area.halfWidth);
    expect(damped.halfWidth).toBeLessThan(300);
  });
});
