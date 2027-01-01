import Phaser from 'phaser';
import { DIFFICULTIES, PLAY } from '../../config';
import type { Difficulty, GameMode } from '../../config';
import { setLocale } from '../../i18n';
import { camera } from '../../pose/camera';
import { bestScore } from '../../storage';
import { action, audioSettings, copy, group, handHint, illustration, languages, openAbout, panel } from '../../ui/dom';
import type { RoundOptions } from './Play';

const modes = [
  { mode: 'classic', label: 'menu.classic', icon: '🎈' },
  { mode: 'zen', label: 'menu.zen', icon: '☀️' },
  { mode: 'challenge', label: 'menu.challenge', icon: '⏱️' },
] as const;

const difficultyIcons: Record<Difficulty, string> = { easy: '★', medium: '★★', hard: '★★★' };

export interface MenuOptions {
  cameraInUse?: boolean;
}

export class Menu extends Phaser.Scene {
  private selectedMode?: Exclude<GameMode, 'zen'>;
  private refresh!: () => void;
  private hasCamera = false;
  private cameraInUse = false;

  constructor() {
    super('Menu');
  }

  create({ cameraInUse = false }: MenuOptions): void {
    this.selectedMode = undefined;
    this.cameraInUse = cameraInUse;
    this.hasCamera = camera.active;
    this.refresh = panel(this, 'menu', (node) => this.render(node));
  }

  update(): void {
    if (this.hasCamera === camera.active) return;
    this.hasCamera = camera.active;
    this.refresh();
  }

  private render(node: HTMLElement): void {
    const mode = this.selectedMode;
    node.dataset.step = mode ? 'difficulty' : 'mode';
    node.append(illustration(), copy('h1', 'game.title'));
    const dots = document.createElement('div');
    dots.className = 'step-dots';
    dots.setAttribute('aria-hidden', 'true');
    for (const active of [!mode, Boolean(mode)]) {
      const dot = document.createElement('span');
      dot.className = 'step-dot';
      dot.dataset.active = String(active);
      dots.append(dot);
    }
    node.append(dots);
    if (mode) {
      const modePill = copy('p', mode === 'classic' ? 'menu.classic' : 'menu.challenge');
      modePill.className = 'menu-mode-pill';
      node.append(modePill);
    }
    const heading = copy('h2', mode ? 'menu.chooseDifficulty' : 'menu.chooseMode');
    heading.id = 'menu-step';
    heading.setAttribute('aria-live', 'polite');
    node.append(heading);
    if (this.hasCamera) {
      const hint = handHint();
      hint.id = 'menu-hand-hint';
      node.append(hint);
    } else if (this.cameraInUse) node.append(copy('p', 'permission.inUse'));

    const choices = document.createElement('div');
    choices.className = 'menu-choices';
    choices.setAttribute('role', 'group');
    choices.setAttribute('aria-labelledby', heading.id);
    if (mode) {
      for (const difficulty of Object.keys(DIFFICULTIES) as Difficulty[]) {
        choices.append(this.choice(`difficulty.${difficulty}`, difficultyIcons[difficulty],
          () => this.play({ mode, difficulty }), difficulty, bestScore(mode, difficulty)));
      }
      node.append(choices, group(action('menu.back', () => this.showStep(), { icon: '←' })));
    } else {
      for (const { mode: next, label, icon } of modes) {
        choices.append(this.choice(label, icon, () => {
          if (next === 'zen') this.play({ mode: next, difficulty: PLAY.defaultDifficulty });
          else this.showStep(next);
        }, next, next === 'zen' ? bestScore(next, 'easy') : undefined));
      }
      node.append(choices, this.tools());
    }
  }

  private choice(key: string, icon: string, select: () => void, accent: string, best?: number): HTMLButtonElement {
    const button = action(key, select);
    button.className = 'menu-choice';
    button.dataset.accent = accent;
    if (this.hasCamera) button.setAttribute('aria-describedby', 'menu-hand-hint');
    const symbol = document.createElement('span');
    symbol.className = 'menu-icon';
    symbol.textContent = icon;
    symbol.setAttribute('aria-hidden', 'true');
    button.prepend(symbol);
    if (best !== undefined) {
      const badge = copy('span', 'menu.best', { n: best });
      badge.className = 'menu-best';
      button.append(badge);
    }
    return button;
  }

  private showStep(mode?: Exclude<GameMode, 'zen'>): void {
    this.selectedMode = mode;
    this.refresh();
    document.querySelector<HTMLElement>('[data-scene="menu"]')?.scrollTo(0, 0);
  }

  private play(options: RoundOptions): void {
    this.scene.start('Play', { ...options, input: camera.active ? 'camera' : 'demo', cameraInUse: this.cameraInUse });
  }

  private tools(): HTMLElement {
    const input = this.hasCamera
      ? action('menu.switchToMouse', () => camera.stop(), { icon: '👋' })
      : action('permission.allow', () => this.scene.start('Permission'), { icon: '📷' });
    const language = document.createElement('details');
    language.id = 'menu-language';
    language.append(copy('summary', 'settings.language'), languages(setLocale));
    const about = action('menu.about', () => openAbout(this, about), { icon: 'ℹ️' });
    const tools = group(input, language, audioSettings(() => this.refresh()),
      this.details('how-to', 'menu.howTo', ['howto.line1', 'howto.hands', 'howto.line3', 'howto.line4']),
      this.details('parents', 'menu.parents', ['parents.privacy', 'parents.tip']),
      about,
    );
    tools.classList.add('menu-tools');
    return tools;
  }

  private details(id: string, label: string, contents: string[]): HTMLDetailsElement {
    const details = document.createElement('details');
    details.id = id;
    details.append(copy('summary', label), ...contents.map((key) => copy('p', key)));
    return details;
  }
}
