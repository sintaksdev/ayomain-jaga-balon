import { HAND_NAV, POSE } from '../config';
import type { Point, Size } from './mapping';
import { clamp } from './smoothing';

export type Wrist = (typeof POSE.wrists)[number];

export interface HandCandidate<T> extends Point {
  wrist: Wrist;
  target?: T;
  dwellMs: number;
}

export interface ReachArea {
  x: number;
  y: number;
  halfWidth: number;
  halfHeight: number;
}

interface Hold<T> {
  anchor: HandCandidate<T>;
  since: number;
}

export function reachArea(canvas: Size, landmarks: ReadonlyMap<string, Point>): ReachArea {
  const left = landmarks.get('left_shoulder');
  const right = landmarks.get('right_shoulder');
  const nose = landmarks.get('nose');
  const shoulders = left && right ? {
    x: (left.x + right.x) / 2,
    y: (left.y + right.y) / 2,
    span: Math.hypot(left.x - right.x, left.y - right.y),
  } : undefined;
  const { width, height } = canvas;
  if (!shoulders && !nose) {
    return { x: width / 2, y: height / 2, halfWidth: width / (2 * HAND_NAV.reachGain), halfHeight: height / (2 * HAND_NAV.reachGain) };
  }
  const halfWidth = clamp((shoulders?.span ?? 0) * HAND_NAV.shoulderReachScale,
    width * HAND_NAV.minReachWidthRatio, width * HAND_NAV.maxReachWidthRatio);
  const halfHeight = height * HAND_NAV.reachHeightRatio;
  const x = shoulders?.x ?? nose?.x ?? width / 2;
  const y = shoulders?.y ?? (nose?.y ?? height / 2) + height * HAND_NAV.shoulderBelowNoseRatio;
  return {
    x: clamp(x, halfWidth, width - halfWidth),
    y: clamp(y + height * HAND_NAV.reachCenterBelowShoulderRatio, halfHeight, height - halfHeight),
    halfWidth,
    halfHeight,
  };
}

export function handPosition(point: Point, reach: ReachArea, viewport: Size): Point {
  const project = (coordinate: number, center: number, halfReach: number, destination: number) =>
    clamp((0.5 + (coordinate - center) / (2 * halfReach)) * destination, 0, destination - 1);
  return {
    x: project(point.x, reach.x, reach.halfWidth, viewport.width),
    y: project(point.y, reach.y, reach.halfHeight, viewport.height),
  };
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export class HandDwell<T> {
  private hold?: Hold<T>;
  private fired?: Hold<T>;

  update(hands: readonly HandCandidate<T>[], now: number): { hand?: HandCandidate<T>; progress: number; trigger?: T } {
    if (this.fired) {
      const used = hands.find(({ wrist }) => wrist === this.fired?.anchor.wrist);
      if (now - this.fired.since < HAND_NAV.repeatDelayMs
          || (used && distance(used, this.fired.anchor) < HAND_NAV.releaseRadiusPx)) {
        return { hand: used ?? hands[0], progress: 0 };
      }
      this.fired = undefined;
    }

    const previous = this.hold?.anchor;
    const hovered = hands.find((hand) => hand.target !== undefined && hand.wrist === previous?.wrist
      && hand.target === previous.target) ?? hands.find((hand) => hand.target !== undefined);
    if (!hovered) {
      this.hold = undefined;
      return { hand: hands[0], progress: 0 };
    }

    if (!this.hold || !previous || hovered.wrist !== previous.wrist || hovered.target !== previous.target
        || distance(hovered, previous) > HAND_NAV.holdRadiusPx) {
      this.hold = { anchor: hovered, since: now };
    }
    const progress = clamp((now - this.hold.since) / hovered.dwellMs, 0, 1);
    if (progress < 1) return { hand: hovered, progress };
    this.fired = { anchor: hovered, since: now };
    this.hold = undefined;
    return { hand: hovered, progress, trigger: hovered.target };
  }

  reset(): void {
    this.hold = this.fired = undefined;
  }
}
