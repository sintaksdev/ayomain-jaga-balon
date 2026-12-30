import Phaser from 'phaser';
import { camera } from '../../pose/camera';
import { action, copy, group, handHint, illustration, panel } from '../../ui/dom';
import { audio } from '../Audio';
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
    audio.effect('finish');
    panel(this, 'game-over', (node) => {
      node.append(illustration(), copy('h1', 'gameover.title'), copy('p', 'gameover.score', { n: score }));
      const stars = document.createElement('p');
      stars.className = 'stars';
      const earned = starCount(score);
      stars.textContent = '★'.repeat(earned) + '☆'.repeat(3 - earned);
      node.append(stars);
      if (best) node.append(copy('p', 'gameover.newBest'));
      if (camera.active) node.append(handHint());
      const controls = group(
        action('gameover.again', () => this.scene.start('Play', round), { icon: '↻' }),
        action('gameover.menu', () => this.scene.start('Menu'), { icon: '🏠' }),
      );
      if (camera.active) controls.append(action('permission.skip',
        () => this.scene.start('Play', { ...round, input: 'demo' }), { icon: '👋' }));
      node.append(controls);
    });
  }
}
