import { afterEach, describe, expect, it, vi } from 'vitest';
import { HAND_NAV } from '../src/config';
import { HandDwell, handPosition, reachArea } from '../src/pose/handDwell';
import type { HandCandidate } from '../src/pose/handDwell';

const hand: HandCandidate<string> = { wrist: 'left_wrist', target: 'play', x: 225, y: 175, dwellMs: HAND_NAV.dwellMs };

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('hand selection', () => {
  it('requires a continuous hold before activating the target', () => {
    const dwell = new HandDwell<string>();
    const delay = HAND_NAV.dwellMs;
    expect(dwell.update([hand], 100).progress).toBe(0);
    expect(dwell.update([hand], 100 + delay / 2).progress).toBe(0.5);
    expect(dwell.update([hand], 100 + delay - 1).trigger).toBeUndefined();
    expect(dwell.update([hand], 100 + delay).trigger).toBe('play');
  });

  it('restarts after drifting, leaving a control, or losing the tracked wrist', () => {
    const dwell = new HandDwell<string>();
    dwell.update([hand], 0);
    expect(dwell.update([{ ...hand, x: hand.x + HAND_NAV.holdRadiusPx + 1 }], HAND_NAV.dwellMs).progress).toBe(0);
    expect(dwell.update([{ ...hand, target: undefined }], HAND_NAV.dwellMs + 20).trigger).toBeUndefined();
    dwell.update([hand], 2000);
    dwell.update([], 2200);
    expect(dwell.update([hand], 3000).trigger).toBeUndefined();
  });

  it('does not click the next scene under the same hand without release', () => {
    const dwell = new HandDwell<string>();
    dwell.update([hand], 0);
    expect(dwell.update([hand], HAND_NAV.dwellMs).trigger).toBe('play');
    const next = { ...hand, target: 'continue' };
    expect(dwell.update([next], 5000).progress).toBe(0);
    const moved = { ...next, y: next.y + HAND_NAV.releaseRadiusPx + 2 };
    expect(dwell.update([moved], 5500).progress).toBe(0);
    expect(dwell.update([moved], 5500 + HAND_NAV.dwellMs).trigger).toBe('continue');
  });

  it('retains the first held wrist instead of firing both hands', () => {
    const dwell = new HandDwell<string>();
    const right = { ...hand, wrist: 'right_wrist' as const, target: 'other' };
    dwell.update([hand], 0);
    expect(dwell.update([right, hand], HAND_NAV.dwellMs).trigger).toBe('play');
    expect(dwell.update([right, hand], 10000).trigger).toBeUndefined();
  });
});

describe('seated reach', () => {
  it('maps a shoulder-sized workspace to screen edges without requiring hips or knees', () => {
    const board = { width: 1000, height: 750 };
    const area = reachArea(board, new Map([
      ['nose', { x: 505, y: 310 }],
      ['left_shoulder', { x: 360, y: 435 }],
      ['right_shoulder', { x: 640, y: 435 }],
    ]));
    expect(area.halfWidth).toBeLessThan(board.width / 3);
    expect(area.halfHeight).toBeLessThan(board.height / 3);
    expect(handPosition({ x: area.x, y: area.y }, area, board)).toEqual({ x: 500, y: 375 });
    expect(handPosition({ x: area.x - area.halfWidth, y: area.y - area.halfHeight }, area, board)).toEqual({ x: 0, y: 0 });
    expect(handPosition({ x: area.x + area.halfWidth + 1, y: area.y + area.halfHeight + 1 }, area, board))
      .toEqual({ x: 999, y: 749 });
  });

  it('uses face position when shoulders are cropped', () => {
    const size = { width: 600, height: 500 };
    const reach = reachArea(size, new Map([['nose', { x: 370, y: 170 }]]));
    expect(reach.x).toBe(370);
    expect(reach.y).toBeGreaterThan(170);
  });
});

it('persists separate music and effect preferences and works when storage is blocked', async () => {
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (key: string) => data.get(key) ?? null, setItem: data.set.bind(data) });
  const { audioEnabled, toggleAudio } = await import('../src/storage');
  expect(audioEnabled('music')).toBe(true);
  expect(audioEnabled('sound')).toBe(true);
  toggleAudio('music');
  expect(audioEnabled('music')).toBe(false);
  expect(audioEnabled('sound')).toBe(true);
  const blocked = () => { throw new Error('Storage blocked'); };
  vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked });
  toggleAudio('sound');
  expect(audioEnabled('sound')).toBe(false);
});
