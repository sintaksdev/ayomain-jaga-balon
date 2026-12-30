import { describe, expect, it } from 'vitest';
import { personArea, personCenter, PersonLock } from '../src/pose/personTrack';
import type { PersonPose } from '../src/pose/personTrack';

function person(cx: number, cy: number, size = 100): PersonPose {
  return {
    keypoints: [
      { name: 'nose', x: cx, y: cy - size * 0.4, score: 0.9 },
      { name: 'left_shoulder', x: cx - size * 0.2, y: cy - size * 0.2, score: 0.9 },
      { name: 'right_shoulder', x: cx + size * 0.2, y: cy - size * 0.2, score: 0.9 },
      { name: 'left_wrist', x: cx - size * 0.3, y: cy + size * 0.2, score: 0.9 },
    ],
    box: { xMin: cx - size / 2, yMin: cy - size / 2, xMax: cx + size / 2, yMax: cy + size / 2 },
  };
}

describe('personCenter and personArea', () => {
  it('averages torso keypoints and uses the box for area', () => {
    const p = person(200, 300);
    const center = personCenter(p)!;
    expect(center.x).toBeCloseTo(200, 0);
    expect(center.y).toBeLessThan(300);
    expect(personArea(p)).toBe(10000);
  });
});

describe('PersonLock', () => {
  it('acquires the largest person first', () => {
    const lock = new PersonLock();
    const small = person(100, 300, 60);
    const large = person(500, 300, 200);
    expect(lock.update([small, large], 640, 0)).toBe(large);
  });

  it('sticks to the locked person when a second person appears', () => {
    const lock = new PersonLock();
    const first = person(200, 300);
    lock.update([first], 640, 0);
    const intruder = person(500, 300, 200);
    const movedFirst = person(230, 310);
    expect(lock.update([movedFirst, intruder], 640, 100)).toBe(movedFirst);
  });

  it('does not switch while the locked person is briefly missing', () => {
    const lock = new PersonLock();
    lock.update([person(200, 300)], 640, 0);
    const intruder = person(500, 300, 200);
    expect(lock.update([intruder], 640, 100)).toBeUndefined();
    expect(lock.update([intruder], 640, 500)).toBeUndefined();
  });

  it('re-acquires after the locked person is gone for personLostMs', () => {
    const lock = new PersonLock();
    lock.update([person(200, 300)], 640, 0);
    const intruder = person(500, 300, 200);
    expect(lock.update([intruder], 640, 100)).toBeUndefined();
    expect(lock.update([intruder], 640, 700)).toBe(intruder);
  });

  it('rejects jumps beyond the max jump distance even for the same person', () => {
    const lock = new PersonLock();
    lock.update([person(200, 300)], 640, 0);
    // teleport across the frame: treated as a different detection, lock is kept waiting
    const teleported = person(600, 100);
    expect(lock.update([teleported], 640, 100)).toBeUndefined();
  });

  it('returns undefined for an empty frame and resets cleanly', () => {
    const lock = new PersonLock();
    lock.update([person(200, 300)], 640, 0);
    expect(lock.update([], 640, 100)).toBeUndefined();
    lock.reset();
    const newcomer = person(500, 300);
    expect(lock.update([newcomer], 640, 200)).toBe(newcomer);
  });
});
