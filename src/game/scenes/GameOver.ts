import Phaser from 'phaser';
import { camera } from '../../pose/camera';
import { action, copy, group, panel } from '../../ui/dom';
import { starCount } from '../Scoring';
import type { PlayOptions } from './Play';

export interface GameOverOptions {
  round: PlayOptions;
  score: number;
  best: boolean;
}

export class GameOver extends Phaser.Scene {
  constructor() {
    super('GameOver');
  }

  create({ round, score, best }: GameOverOptions): void {
    camera.setSuspended(true);
    camera.hide();
    panel(this, 'game-over', (node) => {
      node.append(copy('h1', 'gameover.title'), copy('p', 'gameover.score', { n: score }));
      const stars = document.createElement('p');
      stars.className = 'stars';
      const earned = starCount(score);
      stars.textContent = '★'.repeat(earned) + '☆'.repeat(3 - earned);
      node.append(stars);
      if (best) node.append(copy('p', 'gameover.newBest'));
      node.append(group(
        action('gameover.again', () => this.scene.start('Play', round), { icon: '↻' }),
        action('gameover.menu', () => this.scene.start('Menu'), { icon: '🏠' }),
      ));
    });
  }
}
