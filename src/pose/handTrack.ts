import { HAND_NAV } from '../config';
import type { ScoredPoint } from './bumpers';
import type { ReachArea } from './handDwell';
import type { Point } from './mapping';
import { lerp } from './smoothing';

export type WristName = 'left_wrist' | 'right_wrist';

export const WRISTS: readonly WristName[] = ['left_wrist', 'right_wrist'];

export interface TrackedHand extends Point {
  wrist: WristName;
}

interface Presence {
  since: number;
  seenAt: number;
  x: number;
  y: number;
  confirmed: boolean;
}

/**
 * Keeps a wrist only while it looks real. A hand must clear the acquire threshold for
 * `confirmMs` before it can steer the cursor, then survives on the lower keep threshold
 * for `releaseMs`, so single noisy frames never move the pointer.
 */
export class HandPresence {
  private readonly states = new Map<WristName, Presence>();

  update(points: ReadonlyMap<string, ScoredPoint>, now: number): TrackedHand[] {
    const hands: TrackedHand[] = [];
    for (const wrist of WRISTS) {
      const point = points.get(wrist);
      const score = point?.score ?? 0;
      const state = this.states.get(wrist);
      if (state?.confirmed) {
        if (point && score >= HAND_NAV.keepConfidence) {
          state.seenAt = now;
          state.x = point.x;
          state.y = point.y;
        } else if (now - state.seenAt > HAND_NAV.releaseMs) {
          this.states.delete(wrist);
          continue;
        }
        hands.push({ wrist, x: state.x, y: state.y });
        continue;
      }
      if (!point || score < HAND_NAV.minConfidence) {
        this.states.delete(wrist);
        continue;
      }
      if (!state) {
        this.states.set(wrist, { since: now, seenAt: now, x: point.x, y: point.y, confirmed: false });
        continue;
      }
      state.seenAt = now;
      state.x = point.x;
      state.y = point.y;
      if (now - state.since >= HAND_NAV.confirmMs) {
        state.confirmed = true;
        hands.push({ wrist, x: state.x, y: state.y });
      }
    }
    return hands;
  }

  reset(): void {
    this.states.clear();
  }
}

/** Sticky single-hand selection so the cursor cannot hop between hands every frame. */
export class HandLock {
  private locked?: WristName;

  get wrist(): WristName | undefined {
    return this.locked;
  }

  hold(wrist: WristName): void {
    this.locked = wrist;
  }

  pick(hands: readonly TrackedHand[]): TrackedHand | undefined {
    const current = hands.find((hand) => hand.wrist === this.locked);
    if (current) return current;
    const next = hands.find((hand) => hand.wrist === HAND_NAV.preferredWrist) ?? hands[0];
    this.locked = next?.wrist;
    return next;
  }

  reset(): void {
    this.locked = undefined;
  }
}

/**
 * Rejects one-frame position spikes with a 3-sample median, then smooths and holds the
 * cursor inside a dead zone, so detector jitter on a still hand produces no visible move.
 */
export class CursorFilter {
  private readonly history: Point[] = [];
  private point?: Point;

  update(target: Point): Point {
    this.history.push(target);
    if (this.history.length > 3) this.history.shift();
    const median = medianPoint(this.history);
    const previous = this.point;
    if (!previous) {
      this.point = { x: median.x, y: median.y };
      return this.point;
    }
    const dx = median.x - previous.x;
    const dy = median.y - previous.y;
    const distance = Math.hypot(dx, dy);
    if (distance <= HAND_NAV.cursorDeadZonePx) return previous;
    const alpha = HAND_NAV.cursorSmoothingAlpha;
    let x = previous.x + dx * alpha;
    let y = previous.y + dy * alpha;
    const step = Math.hypot(x - previous.x, y - previous.y);
    if (step > HAND_NAV.maxCursorStepPx) {
      const scale = HAND_NAV.maxCursorStepPx / step;
      x = previous.x + (x - previous.x) * scale;
      y = previous.y + (y - previous.y) * scale;
    }
    this.point = { x, y };
    return this.point;
  }

  reset(): void {
    this.history.length = 0;
    this.point = undefined;
  }
}

function medianPoint(points: readonly Point[]): Point {
  if (points.length === 1) return points[0];
  const middle = (points.length - 1) / 2;
  const axis = (values: number[]) => {
    const sorted = [...values].sort((a, b) => a - b);
    return points.length % 2 === 1
      ? sorted[middle]
      : (sorted[Math.floor(middle)] + sorted[Math.ceil(middle)]) / 2;
  };
  return { x: axis(points.map((point) => point.x)), y: axis(points.map((point) => point.y)) };
}

/** Damps body-scale drift so shoulder jitter does not re-scale the whole cursor workspace. */
export function stabilizeReach(previous: ReachArea | undefined, next: ReachArea): ReachArea {
  if (!previous) return next;
  const moved = Math.hypot(next.x - previous.x, next.y - previous.y);
  const resized = Math.max(
    Math.abs(next.halfWidth - previous.halfWidth),
    Math.abs(next.halfHeight - previous.halfHeight),
  );
  if (moved <= HAND_NAV.reachDeadZonePx && resized <= HAND_NAV.reachDeadZonePx) return previous;
  const alpha = HAND_NAV.reachSmoothingAlpha;
  return {
    x: lerp(previous.x, next.x, alpha),
    y: lerp(previous.y, next.y, alpha),
    halfWidth: lerp(previous.halfWidth, next.halfWidth, alpha),
    halfHeight: lerp(previous.halfHeight, next.halfHeight, alpha),
  };
}
