import { describe, expect, it } from 'vitest';
import { bumperRadius, mappedPose, palmPoint, PlayerLostTimer, PoseBumpers, visibleHands } from '../src/pose/bumpers';
import { coverFit } from '../src/pose/mapping';
import { smoothPoint } from '../src/pose/smoothing';

describe('EMA and bumper velocity', () => {
  it('starts at the observation without artificial velocity', () => {
    expect(smoothPoint({ x: 100, y: 200 }, undefined, 0)).toEqual({ x: 100, y: 200, vx: 0, vy: 0 });
  });

  it('uses α = 0.5 and time since the previous observation', () => {
    const first = smoothPoint({ x: 50, y: 20 }, { x: 30, y: 50 }, 0.1);
    expect(first).toEqual({ x: 40, y: 35, vx: 100, vy: -150 });
    expect(smoothPoint({ x: 60, y: 55 }, first, 0.05)).toEqual({ x: 50, y: 45, vx: 200, vy: 200 });
  });

  it('clamps each component without undoing the position smoothing', () => {
    expect(smoothPoint({ x: 80, y: -80 }, { x: 0, y: 0 }, 0.01))
      .toEqual({ x: 40, y: -40, vx: 600, vy: -600 });
  });
});

describe('bumper mapping and scale', () => {
  it('filters confidence and mirrors video coordinates before smoothing', () => {
    const size = { width: 640, height: 480 };
    const pose = mappedPose([
      { name: 'left_wrist', x: 160, y: 100, score: 0.3 },
      { name: 'right_wrist', x: 240, y: 120, score: 0.29 },
      { name: 'nose', x: 200, y: 30 },
    ], coverFit(size, size));
    expect(pose).toEqual(new Map([['left_wrist', { x: 480, y: 100 }]]));
  });

  it('uses a fixed radius scaled only by difficulty', () => {
    expect(bumperRadius(1)).toBe(34);
    expect(bumperRadius(1.3)).toBeCloseTo(44.2);
    expect(bumperRadius(0.9)).toBeCloseTo(30.6);
  });

  it('interpolates between pose samples and removes occluded landmarks', () => {
    const tracker = new PoseBumpers();
    tracker.update(new Map([['left_wrist', { x: 0, y: 10 }]]), 1, 0, 5);
    tracker.update(new Map([['left_wrist', { x: 40, y: 10 }]]), 1, 100, 105);
    expect(tracker.at(155)).toEqual([{ name: 'left_wrist', x: 10, y: 10, vx: 200, vy: 0, radius: 34 }]);
    expect(tracker.at(220)[0].x).toBe(20);
    tracker.update(new Map(), 1, 200, 220);
    expect(tracker.at(221)).toEqual([]);
    tracker.update(new Map([['left_wrist', { x: 80, y: 10 }]]), 1, 300, 310);
    expect(tracker.at(311)[0]).toMatchObject({ x: 80, vx: 0 });
  });

  it('requires one hand and resets the continuous lost-player timer when either hand returns', () => {
    const pts = [
      { name: 'left_wrist', score: 0.3, x: 20, y: 35 },
      { name: 'nose', score: 0.4, x: 10, y: 10 },
      { name: 'left_knee', score: 0.9, x: 40, y: 50 },
      { name: 'left_shoulder', score: 0.9, x: 25, y: 45 },
    ];
    expect(visibleHands(pts)).toEqual(['left_wrist']);
    expect(visibleHands(pts.slice(1))).toEqual([]);
    const lost = new PlayerLostTimer();
    expect(lost.update(0, 2999)).toBe(false);
    expect(lost.update(1, 6000)).toBe(false);
    expect(lost.update(0, 2999)).toBe(false);
    expect(lost.update(0, 1)).toBe(true);
    lost.reset();
    expect(lost.update(0, 1)).toBe(false);
  });

  it('creates only two wrist bumpers with the fixed radius regardless of framing', () => {
    const size = { width: 800, height: 600 };
    const points = [
      { name: 'nose', score: 0.9, x: 370, y: 190 },
      { name: 'left_wrist', score: 0.9, x: 280, y: 260 },
      { name: 'right_wrist', score: 0.9, x: 470, y: 270 },
      { name: 'left_shoulder', score: 0.8, x: 270, y: 270 },
      { name: 'right_shoulder', score: 0.8, x: 470, y: 280 },
      { name: 'right_knee', score: 0.9, x: 500, y: 590 },
    ];
    const tracker = new PoseBumpers();
    tracker.update(mappedPose(points, coverFit(size, size)), 1, 0, 0);
    expect(tracker.at(20).map(({ name, radius }) => [name, radius])).toEqual([
      ['left_wrist', 34], ['right_wrist', 34],
    ]);
    tracker.update(mappedPose(points.filter(({ name }) => name !== 'left_wrist'), coverFit(size, size)),
      1, 80, 80);
    expect(tracker.at(80).map(({ name }) => name)).toEqual(['right_wrist']);
  });
});

describe('palm estimation', () => {
  it('extends the wrist along the forearm direction toward mid-palm', () => {
    // hand held up, elbow directly below wrist: palm is above the wrist
    expect(palmPoint({ x: 100, y: 100 }, { x: 100, y: 200 })).toEqual({ x: 100, y: 65 });
    // arm horizontal: palm is to the right of the wrist
    expect(palmPoint({ x: 200, y: 100 }, { x: 100, y: 100 })).toEqual({ x: 235, y: 100 });
  });

  it('falls back to the raw wrist when the elbow is missing', () => {
    expect(palmPoint({ x: 100, y: 100 }, undefined)).toEqual({ x: 100, y: 100 });
  });

  it('shifts mapped wrist positions toward the palm when the elbow is visible', () => {
    const size = { width: 640, height: 480 };
    const pose = mappedPose([
      { name: 'left_wrist', x: 320, y: 150, score: 0.9 },
      { name: 'left_elbow', x: 320, y: 250, score: 0.9 },
    ], coverFit(size, size));
    // mirrored x is unchanged for centered points; y extends upward beyond the wrist
    expect(pose.get('left_wrist')!.y).toBeLessThan(150);
  });
});
