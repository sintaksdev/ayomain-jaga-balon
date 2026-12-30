import { POSE } from '../config';
import type { Point } from './mapping';

export interface PersonKeypoint extends Point {
  name?: string;
  score?: number;
}

export interface PersonBox {
  xMin: number;
  yMin: number;
  xMax: number;
  yMax: number;
}

export interface PersonPose {
  keypoints: readonly PersonKeypoint[];
  box?: PersonBox;
  score?: number;
}

const TORSO = ['nose', 'left_shoulder', 'right_shoulder', 'left_hip', 'right_hip'];

/** Representative body center: torso keypoints first, then box center, then any keypoints. */
export function personCenter({ keypoints, box }: PersonPose): Point | undefined {
  const torso = keypoints.filter((point) => point.name && TORSO.includes(point.name) && (point.score ?? 0) >= 0.2);
  const pool = torso.length > 0 ? torso : keypoints.filter((point) => (point.score ?? 0) >= 0.2);
  if (pool.length > 0) {
    return {
      x: pool.reduce((sum, point) => sum + point.x, 0) / pool.length,
      y: pool.reduce((sum, point) => sum + point.y, 0) / pool.length,
    };
  }
  if (box) return { x: (box.xMin + box.xMax) / 2, y: (box.yMin + box.yMax) / 2 };
  return undefined;
}

export function personArea({ box }: PersonPose): number {
  return box ? Math.max(0, box.xMax - box.xMin) * Math.max(0, box.yMax - box.yMin) : 0;
}

/**
 * Sticks to a single person when several are in frame. The most prominent (largest)
 * person is acquired first; afterwards only the detection nearest to the locked body
 * center counts, so other people walking through the frame never steal the tracking.
 * The lock is only released after the person has been missing for `lostMs`.
 */
export class PersonLock {
  private center?: Point;
  private missingSince?: number;

  update<T extends PersonPose>(poses: readonly T[], videoWidth: number, now: number): T | undefined {
    const candidates = poses
      .map((pose) => ({ pose, center: personCenter(pose) }))
      .filter((entry): entry is { pose: T; center: Point } => entry.center !== undefined);

    if (this.center) {
      const nearest = candidates.reduce<{ pose?: T; center?: Point; distance: number }>(
        (best, entry) => {
          const distance = Math.hypot(entry.center.x - this.center!.x, entry.center.y - this.center!.y);
          return distance < best.distance ? { pose: entry.pose, center: entry.center, distance } : best;
        },
        { distance: Infinity },
      );
      if (nearest.pose && nearest.distance <= videoWidth * POSE.personMaxJumpRatio) {
        this.center = nearest.center;
        this.missingSince = undefined;
        return nearest.pose;
      }
      this.missingSince ??= now;
      if (now - this.missingSince < POSE.personLostMs) return undefined;
      this.center = undefined;
      this.missingSince = undefined;
    }

    const prominent = candidates.reduce<(typeof candidates)[number] | undefined>(
      (best, entry) => (!best || personArea(entry.pose) > personArea(best.pose) ? entry : best),
      undefined,
    );
    if (!prominent) return undefined;
    this.center = prominent.center;
    return prominent.pose;
  }

  reset(): void {
    this.center = undefined;
    this.missingSince = undefined;
  }
}
