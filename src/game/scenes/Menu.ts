import Phaser from 'phaser';
import { DIFFICULTIES, PLAY, roundDifficulty } from '../../config';
import type { Difficulty, GameMode } from '../../config';
import { setLocale, t } from '../../i18n';
import { camera } from '../../pose/camera';
import { bestScore } from '../../storage';
import { action, audioSettings, copy, group, handHint, illustration, languages, panel } from '../../ui/dom';
import type { RoundOptions } from './Play';

const modes = [
  { mode: 'classic', label: 'menu.play', icon: '🎈' },
  { mode: 'zen', label: 'menu.zen', icon: '☀️' },
  { mode: 'challenge', label: 'menu.challenge', icon: '⏱️' },
] as const;

export interface MenuOptions {
  cameraInUse?: boolean;
}

export class Menu extends Phaser.Scene {
  private difficulty: Difficulty = PLAY.defaultDifficulty;
  private refresh!: () => void;
  private hasCamera = false;
  private cameraInUse = false;

  constructor() {
    super('Menu');
  }

  create({ cameraInUse = false }: MenuOptions): void {
    this.cameraInUse = cameraInUse;
    this.hasCamera = camera.active;
    this.refresh = panel(this, 'menu', (node) => {
      const tiers = group(...(Object.keys(DIFFICULTIES) as Difficulty[]).map((difficulty) =>
        action(`difficulty.${difficulty}`, () => {
          this.difficulty = difficulty;
          this.refresh();
        }, { pressed: difficulty === this.difficulty })));
      const choices = document.createElement('div');
      choices.className = 'modes';
      for (const { mode, label, icon } of modes) {
        const item = document.createElement('div');
        item.append(action(label, () => this.play(mode), { icon }),
          copy('p', 'menu.best', { n: bestScore(mode, this.difficulty) }));
        choices.append(item);
      }
      node.append(illustration(), copy('h1', 'game.title'), copy('p', 'game.tagline'));
      if (this.hasCamera) node.append(handHint());
      else if (this.cameraInUse) node.append(copy('p', 'permission.inUse'));
      const input = this.hasCamera
        ? action('permission.skip', () => camera.stop(), { icon: '👋' })
        : action('permission.allow', () => this.scene.start('Permission'), { icon: '📷' });
      const tools = group(input, languages(setLocale));
      tools.classList.add('menu-tools');
      const details = group(audioSettings(() => this.refresh()),
        this.details('how-to', 'menu.howTo', ['howto.line1', 'howto.line2', 'howto.line3', 'howto.line4']),
        this.details('parents', 'menu.parents', ['parents.privacy', 'parents.tip']),
      );
      details.classList.add('menu-details');
      node.append(tiers, choices, tools, details);
      tiers.setAttribute('aria-label', t(`difficulty.${this.difficulty}`));
      tiers.setAttribute('role', 'group');
    });
  }

  update(): void {
    if (this.hasCamera === camera.active) return;
    this.hasCamera = camera.active;
    this.refresh();
  }

  private play(mode: GameMode): void {
    const options: RoundOptions = { mode, difficulty: roundDifficulty(mode, this.difficulty) };
    if (camera.active) this.scene.start('Calibration', options);
    else this.scene.start('Play', { ...options, input: 'demo', cameraInUse: this.cameraInUse });
  }

  private details(id: string, label: string, contents: string[]): HTMLDetailsElement {
    const details = document.createElement('details');
    details.id = id;
    details.append(copy('summary', label), ...contents.map((key) => copy('p', key)));
    return details;
  }
}
