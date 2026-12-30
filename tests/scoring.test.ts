import { afterEach, describe, expect, it, vi } from 'vitest';
import { roundDifficulty } from '../src/config';
import { comboMultiplier, scoreHit, scoreMiss, starCount, startingScore } from '../src/game/Scoring';
import type { Difficulty } from '../src/config';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('scoring', () => {
  it('awards ten per hit and multiplies starting on the fifth consecutive hit', () => {
    let score = startingScore('classic', 'medium');
    for (let hit = 1; hit <= 5; hit++) {
      const next = scoreHit(score, false);
      expect(next.earned).toBe(hit === 5 ? 20 : 10);
      score = next.score;
    }
    expect(score).toEqual({ points: 60, combo: 5, hearts: 3 });
  });

  it('caps combo at ×5 and triples golden points independently', () => {
    expect(comboMultiplier(19)).toBe(4);
    expect(comboMultiplier(20)).toBe(5);
    expect(comboMultiplier(100)).toBe(5);
    expect(scoreHit({ points: 160, combo: 19, hearts: null }, true)).toEqual({
      earned: 150, score: { points: 310, combo: 20, hearts: null },
    });
  });

  it('resets the combo on a miss and only Classic loses a heart', () => {
    const tiers: [Difficulty, number][] = [['easy', 5], ['medium', 3], ['hard', 3]];
    for (const [tier, hearts] of tiers) {
      const before = startingScore('classic', tier);
      expect(before.hearts).toBe(hearts);
      expect(scoreMiss({ ...before, points: 70, combo: 6 })).toEqual({ points: 70, combo: 0, hearts: hearts - 1 });
    }
    for (const mode of ['zen', 'challenge'] as const) {
      const before = startingScore(mode, 'hard');
      expect(scoreMiss({ ...before, combo: 7 }).hearts).toBeNull();
    }
    expect(scoreMiss({ points: 0, combo: 0, hearts: 0 }).hearts).toBe(0);
    expect(roundDifficulty('zen', 'hard')).toBe('easy');
    expect(roundDifficulty('challenge', 'hard')).toBe('hard');
  });

  it('assigns stars at the exact score thresholds', () => {
    expect([0, 99, 100, 299, 300, 599, 600, 2000].map(starCount)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
  });
});

describe('best scores', () => {
  it('persists the best completed score by mode and difficulty, with Zen in Easy', async () => {
    const storage = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (key: string) => storage.get(key) ?? null, setItem: storage.set.bind(storage) });
    const { saveBestScore } = await import('../src/storage');
    expect(saveBestScore('classic', 'hard', 90)).toBe(true);
    expect(saveBestScore('classic', 'hard', 80)).toBe(false);
    expect(saveBestScore('challenge', 'hard', 170)).toBe(true);
    expect(saveBestScore('zen', 'hard', 40)).toBe(true);
    vi.resetModules();
    const { bestScore } = await import('../src/storage');
    expect(bestScore('classic', 'hard')).toBe(90);
    expect(bestScore('classic', 'medium')).toBe(0);
    expect(bestScore('challenge', 'hard')).toBe(170);
    expect(bestScore('zen', 'easy')).toBe(40);
  });

  it('keeps scores in memory when either reading or writing storage throws', async () => {
    const blocked = () => { throw new Error('Storage blocked'); };
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked });
    const { bestScore, saveBestScore } = await import('../src/storage');
    expect(saveBestScore('classic', 'easy', 10)).toBe(true);
    expect(bestScore('classic', 'easy')).toBe(10);
    expect(bestScore('classic', 'hard')).toBe(0);
  });
});
