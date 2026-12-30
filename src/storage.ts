import { roundDifficulty } from './config';
import type { Difficulty, GameMode } from './config';

type BestKey = `best:${GameMode}:${Difficulty}`;
type StorageKey = 'locale' | BestKey;

const memory = new Map<StorageKey, string>();

export function readStorage(key: StorageKey): string | null {
  const fallback = memory.get(key);
  if (fallback !== undefined) return fallback;
  try {
    return globalThis.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStorage<K extends StorageKey>(key: K, value: K extends 'locale' ? 'en' | 'id' : `${number}`): void {
  try {
    globalThis.localStorage.setItem(key, value);
    memory.delete(key);
  } catch {
    memory.set(key, value);
  }
}

function bestKey(mode: GameMode, difficulty: Difficulty): BestKey {
  return `best:${mode}:${roundDifficulty(mode, difficulty)}`;
}

export function bestScore(mode: GameMode, difficulty: Difficulty): number {
  const score = Number(readStorage(bestKey(mode, difficulty)));
  return Number.isSafeInteger(score) && score >= 0 ? score : 0;
}

export function saveBestScore(mode: GameMode, difficulty: Difficulty, score: number): boolean {
  if (!Number.isSafeInteger(score) || score <= bestScore(mode, difficulty)) return false;
  writeStorage(bestKey(mode, difficulty), `${score}`);
  return true;
}
