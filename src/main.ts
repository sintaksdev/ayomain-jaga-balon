import '@fontsource/plus-jakarta-sans/latin-400.css';
import '@fontsource/plus-jakarta-sans/latin-700.css';
import Phaser from 'phaser';
import { Boot } from './game/scenes/Boot';
import { Language } from './game/scenes/Language';
import { Menu } from './game/scenes/Menu';
import { Permission } from './game/scenes/Permission';
import { Calibration } from './game/scenes/Calibration';
import { Play } from './game/scenes/Play';
import { Pause } from './game/scenes/Pause';
import { GameOver } from './game/scenes/GameOver';
import './ui/styles.css';

export const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  transparent: true,
  scale: { mode: Phaser.Scale.RESIZE },
  physics: { default: 'arcade', arcade: { customUpdate: true, fixedStep: false, useTree: false } },
  scene: [Boot, Language, Menu, Permission, Calibration, Play, Pause, GameOver],
});
