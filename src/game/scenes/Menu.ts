import Phaser from 'phaser';
import { DIFFICULTIES, PLAY, roundDifficulty } from '../../config';
import type { Difficulty, GameMode } from '../../config';
import { setLocale, t } from '../../i18n';
import { camera } from '../../pose/camera';
import { bestScore } from '../../storage';
import { action, copy, group, languages, panel } from '../../ui/dom';
import type { RoundOptions } from './Play';

const modes = [
  { mode: 'classic', label: 'menu.play', icon: '🎈' },
  { mode: 'zen', label: 'menu.zen', icon: '☀️' },
  { mode: 'challenge', label: 'menu.challenge', icon: '⏱️' },
] as const;

export class Menu extends Phaser.Scene {
  private difficulty: Difficulty = PLAY.defaultDifficulty;

  constructor() {
    super('Menu');
  }

  create(): void {
    camera.stop();
    const refresh = panel(this, 'menu', (node) => {
      const tiers = group(...(Object.keys(DIFFICULTIES) as Difficulty[]).map((difficulty) =>
        action(`difficulty.${difficulty}`, () => {
          this.difficulty = difficulty;
          refresh();
        }, { pressed: difficulty === this.difficulty })));
      const choices = document.createElement('div');
      choices.className = 'modes';
      for (const { mode, label, icon } of modes) {
        const item = document.createElement('div');
        item.append(action(label, () => this.play(mode), { icon }),
          copy('p', 'menu.best', { n: bestScore(mode, this.difficulty) }));
        choices.append(item);
      }
      node.append(
        copy('h1', 'game.title'), copy('p', 'game.tagline'),
        tiers, choices, languages(setLocale),
        this.details('how-to', 'menu.howTo', ['howto.line1', 'howto.line2', 'howto.line3', 'howto.line4']),
        this.details('parents', 'menu.parents', ['parents.privacy', 'parents.tip']),
      );
      tiers.setAttribute('aria-label', t(`difficulty.${this.difficulty}`));
      tiers.setAttribute('role', 'group');
    });
  }

  private play(mode: GameMode): void {
    const options: RoundOptions = { mode, difficulty: roundDifficulty(mode, this.difficulty) };
    this.scene.start('Permission', options);
  }

  private details(id: string, label: string, contents: string[]): HTMLDetailsElement {
    const details = document.createElement('details');
    details.id = id;
    details.append(copy('summary', label), ...contents.map((key) => copy('p', key)));
    return details;
  }
}
