import Phaser from 'phaser';
import { PLAY, POSE } from '../../config';
import { setLocale } from '../../i18n';
import { visibleBumpers } from '../../pose/bumpers';
import { camera } from '../../pose/camera';
import { action, audioSettings, copy, group, handHint, languages, panel } from '../../ui/dom';

export type PauseReason = 'manual' | 'hidden' | 'lost';

export interface PauseOptions {
  reason: PauseReason;
  resume: () => void;
  usePointer: () => void;
  quit: () => void;
}

const countdown = ['countdown.three', 'countdown.two', 'countdown.one', 'countdown.go'] as const;

export class Pause extends Phaser.Scene {
  private options!: PauseOptions;
  private refresh!: () => void;
  private countdownMs = 0;
  private step = -1;
  private leaving = false;
  private lost = false;

  constructor() {
    super('Pause');
  }

  create(options: PauseOptions): void {
    this.options = options;
    this.lost = options.reason === 'lost';
    this.leaving = false;
    this.countdownMs = 0;
    this.step = -1;
    this.refresh = panel(this, 'pause', (node) => {
      const message = this.step === -1 ? this.lost ? 'play.playerLost' : 'play.paused' : countdown[this.step];
      const heading = copy('h1', message);
      heading.setAttribute('aria-live', 'polite');
      const controls = group(action('play.quit', this.quit, { icon: '🏠' }));
      if (!this.lost) controls.prepend(action('play.resume', this.resume, { icon: '▶' }));
      if (camera.active) controls.append(action('permission.skip', this.usePointer, { icon: '👋' }));
      node.append(heading);
      if (camera.active) node.append(handHint());
      node.append(controls, languages(setLocale), audioSettings(() => this.refresh()));
    });
    document.addEventListener('visibilitychange', this.onVisibility);
    this.events.once('shutdown', () => document.removeEventListener('visibilitychange', this.onVisibility));
  }

  update(_time: number, delta: number): void {
    if (!this.lost || this.leaving || document.hidden) return;
    if (!camera.active) {
      this.lost = false;
      this.setStep(-1);
      this.refresh();
      return;
    }
    const visible = visibleBumpers(camera.sample?.keypoints ?? []).size;
    if (visible < POSE.minVisibleBumpers) {
      this.countdownMs = 0;
      this.setStep(-1);
      return;
    }
    this.countdownMs += delta;
    const step = Math.floor(this.countdownMs / PLAY.countdownStepMs);
    if (step >= countdown.length) this.resume();
    else this.setStep(step);
  }

  private setStep(step: number): void {
    if (this.step === step) return;
    this.step = step;
    this.refresh();
  }

  private onVisibility = (): void => {
    this.countdownMs = 0;
    this.setStep(-1);
  };

  private usePointer = (): void => {
    if (this.leaving || document.hidden) return;
    this.options.usePointer();
    this.resume();
  };

  private resume = (): void => {
    if (this.leaving || document.hidden) return;
    this.leaving = true;
    this.options.resume();
    this.scene.stop();
  };

  private quit = (): void => {
    if (this.leaving) return;
    this.leaving = true;
    this.options.quit();
    this.scene.start('Menu');
  };
}
