import { POSE } from '../config';
import type { Point } from './mapping';

export interface MotionPoint extends Point {
  vx: number;
  vy: number;
}

export function lerp(from: number, to: number, fraction: number): number {
  return from + (to - from) * fraction;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function smoothPoint(current: Point, previous: Point | undefined, seconds: number): MotionPoint {
  if (!previous || seconds <= 0) return { ...current, vx: 0, vy: 0 };
  const x = lerp(previous.x, current.x, POSE.smoothingAlpha);
  const y = lerp(previous.y, current.y, POSE.smoothingAlpha);
  return {
    x,
    y,
    vx: clamp((x - previous.x) / seconds, -POSE.maxBumperSpeed, POSE.maxBumperSpeed),
    vy: clamp((y - previous.y) / seconds, -POSE.maxBumperSpeed, POSE.maxBumperSpeed),
  };
}
