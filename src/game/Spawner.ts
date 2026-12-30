import { DIFFICULTIES } from '../config';
import type { Difficulty } from '../config';

export function spawnInterval(difficulty: Difficulty, seconds: number): number {
  const { initialInterval, minInterval, slope } = DIFFICULTIES[difficulty];
  return Math.max(minInterval, initialInterval - slope * seconds);
}

export class Spawner {
  private lastSpawn = 0;

  constructor(private readonly difficulty: Difficulty) {}

  shouldSpawn(seconds: number, activeCount: number): boolean {
    if (activeCount >= DIFFICULTIES[this.difficulty].maxBalloons
        || seconds - this.lastSpawn < spawnInterval(this.difficulty, seconds)) return false;
    this.lastSpawn = seconds;
    return true;
  }
}
