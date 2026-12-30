import { BUMPERS, POSE } from '../config';
import { mapVideoPoint } from './mapping';
import type { CoverFit, Point } from './mapping';
import { clamp, lerp, smoothPoint } from './smoothing';
import type { MotionPoint } from './smoothing';

export type BumperName = (typeof POSE.wrists)[number];

export interface Bumper extends MotionPoint {
  name: BumperName;
  radius: number;
}

export interface PosePoint extends Point {
  name?: string;
  score?: number;
}

export interface ScoredPoint extends Point {
  score: number;
}


const PALM: Record<string, string> = { left_wrist: 'left_elbow', right_wrist: 'right_elbow' };

/**
 * MoveNet's wrist keypoint sits at the wrist joint, but players aim with the
 * center of their palm. Extending the wrist along the forearm direction (away
 * from the elbow) lands mid-palm for a typical open hand. Falls back to the
 * raw wrist when the elbow is missing or unreliable.
 */
export function palmPoint(wrist: Point, elbow: Point | undefined): Point {
  if (!elbow) return wrist;
  return {
    x: wrist.x + (wrist.x - elbow.x) * BUMPERS.palmExtension,
    y: wrist.y + (wrist.y - elbow.y) * BUMPERS.palmExtension,
  };
}

export function visibleHands(points: readonly PosePoint[]): readonly BumperName[] {
  return POSE.wrists.filter((name) => points.some((point) => point.name === name && (point.score ?? 0) >= POSE.confidence));
}

export function scoredPose(points: readonly PosePoint[], fit: CoverFit): ReadonlyMap<string, ScoredPoint> {
  const mapped = new Map<string, ScoredPoint>();
  for (const point of points) {
    if (!point.name) continue;
    mapped.set(point.name, { ...mapVideoPoint(point, fit), score: point.score ?? 0 });
  }
  for (const [wrist, elbow] of Object.entries(PALM)) {
    const hand = mapped.get(wrist);
    const arm = mapped.get(elbow);
    if (hand && arm && arm.score >= POSE.confidence) {
      const palm = palmPoint(hand, arm);
      hand.x = palm.x;
      hand.y = palm.y;
    }
  }
  return mapped;
}

export class PlayerLostTimer {
  private missingMs = 0;

  update(visible: number, elapsedMs: number): boolean {
    this.missingMs = visible < POSE.minVisibleHands ? this.missingMs + elapsedMs : 0;
    return this.missingMs >= POSE.lostPlayerMs;
  }

  reset(): void {
    this.missingMs = 0;
  }
}

interface BumperMotion {
  from: Point;
  target: Bumper;
}

export function bumperRadius(scale: number): number {
  return BUMPERS.radius * scale;
}

export function mappedPose(points: readonly PosePoint[], fit: CoverFit): ReadonlyMap<string, Point> {
  const mapped = new Map<string, Point>();
  for (const point of points) {
    if (point.name && (point.score ?? 0) >= POSE.confidence) {
      mapped.set(point.name, mapVideoPoint(point, fit));
    }
  }
  for (const [wrist, elbow] of Object.entries(PALM)) {
    const hand = mapped.get(wrist);
    const arm = mapped.get(elbow);
    if (hand && arm) mapped.set(wrist, palmPoint(hand, arm));
  }
  return mapped;
}

export class PoseBumpers {
  private readonly motions = new Map<BumperName, BumperMotion>();
  private capturedAt?: number;
  private startedAt = 0;
  private interval = 0;

  update(points: ReadonlyMap<string, Point>, scale: number, captureMs: number, now: number): void {
    const interval = this.capturedAt === undefined ? 0 : captureMs - this.capturedAt;
    for (const name of POSE.wrists) {
      const raw = points.get(name);
      if (!raw) {
        this.motions.delete(name);
        continue;
      }
      const old = this.motions.get(name);
      const target: Bumper = {
        ...smoothPoint(raw, old?.target, interval / 1000),
        name,
        radius: bumperRadius(scale),
      };
      this.motions.set(name, { from: old ? this.interpolate(old, now) : target, target });
    }
    this.interval = interval;
    this.startedAt = now;
    this.capturedAt = captureMs;
  }

  at(now: number): Bumper[] {
    return Array.from(this.motions.values(), (motion) => this.interpolate(motion, now));
  }

  reset(): void {
    this.motions.clear();
    this.capturedAt = undefined;
  }

  private interpolate({ from, target }: BumperMotion, now: number): Bumper {
    const fraction = this.interval > 0 ? clamp((now - this.startedAt) / this.interval, 0, 1) : 1;
    return { ...target, x: lerp(from.x, target.x, fraction), y: lerp(from.y, target.y, fraction) };
  }
}
