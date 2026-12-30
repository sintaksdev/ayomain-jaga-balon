import { BALLOONS, DIFFICULTIES, SCORING } from '../config';
import type { Difficulty, GameMode } from '../config';

export interface RoundScore {
  points: number;
  combo: number;
  hearts: number | null;
}

export function startingScore(mode: GameMode, difficulty: Difficulty): RoundScore {
  return { points: 0, combo: 0, hearts: mode === 'classic' ? DIFFICULTIES[difficulty].hearts : null };
}

export function comboMultiplier(combo: number): number {
  return Math.min(SCORING.maxMultiplier, 1 + Math.floor(combo / SCORING.hitsPerMultiplier));
}

export function scoreHit(previous: RoundScore, golden: boolean): { score: RoundScore; earned: number } {
  const combo = previous.combo + 1;
  const earned = BALLOONS.basePoints * comboMultiplier(combo) * (golden ? SCORING.goldenMultiplier : 1);
  return { earned, score: { ...previous, combo, points: previous.points + earned } };
}

export function scoreMiss(previous: RoundScore): RoundScore {
  return {
    ...previous,
    combo: 0,
    hearts: previous.hearts === null ? null : Math.max(0, previous.hearts - 1),
  };
}

export function starCount(points: number): number {
  return SCORING.starThresholds.filter((threshold) => points >= threshold).length;
}
