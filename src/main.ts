import '@fontsource/plus-jakarta-sans/latin-400.css';
import '@fontsource/plus-jakarta-sans/latin-700.css';
import Phaser from 'phaser';
import { Boot } from './game/scenes/Boot';
import { Play } from './game/scenes/Play';

export const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  transparent: true,
  scale: { mode: Phaser.Scale.RESIZE },
  physics: { default: 'arcade', arcade: { customUpdate: true, fixedStep: false, useTree: false } },
  scene: [Boot, Play],
});
