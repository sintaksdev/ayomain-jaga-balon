import Phaser from 'phaser';
import { Boot } from './game/scenes/Boot';

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  transparent: true,
  scale: { mode: Phaser.Scale.RESIZE },
  physics: { default: 'arcade' },
  scene: [Boot],
});
