import { PLAY } from '../config';

export type CountdownKey = (typeof PLAY.countdownKeys)[number];

export function countdownKey(elapsedMs: number): CountdownKey | undefined {
  return PLAY.countdownKeys[Math.floor(elapsedMs / PLAY.countdownStepMs)];
}
