import type Phaser from 'phaser';
import { EFFECTS } from '../config';
import type { CountdownKey } from '../game/countdown';
import { comboMultiplier } from '../game/Scoring';
import type { RoundScore } from '../game/Scoring';
import { formatNumber, t } from '../i18n';
import { action, onLocale, uiRegion } from './dom';

interface HudData {
  score: RoundScore;
  remainingSeconds?: number;
  demo: boolean;
  cameraInUse: boolean;
  performanceMode: boolean;
}

export class Hud {
  private readonly root: HTMLElement;
  private readonly pause: HTMLButtonElement;
  private readonly points = document.createElement('span');
  private readonly combo = document.createElement('span');
  private readonly hearts = document.createElement('span');
  private readonly heartsLabel = document.createElement('span');
  private readonly heartsPips = document.createElement('span');
  private readonly time = document.createElement('span');
  private readonly demo = document.createElement('p');
  private readonly notice = document.createElement('p');
  private readonly countdown = document.createElement('p');
  private countdownMessage?: CountdownKey;
  private current?: HudData;

  constructor(scene: Phaser.Scene, onPause: () => void) {
    this.root = uiRegion(scene, 'play', 'hud');
    this.pause = action('play.paused', onPause, { icon: '⏸', iconOnly: true });
    this.points.className = 'hud-chip hud-score';
    this.combo.className = 'hud-chip hud-combo';
    this.hearts.className = 'hud-chip hud-hearts';
    this.heartsPips.className = 'hud-heart-pips';
    this.heartsPips.setAttribute('aria-hidden', 'true');
    this.hearts.append(this.heartsLabel, this.heartsPips);
    this.time.className = 'hud-chip hud-time';
    const stats = document.createElement('div');
    stats.className = 'hud-stats';
    stats.append(this.points, this.combo, this.hearts, this.time);
    const banners = document.createElement('div');
    banners.className = 'hud-banners';
    banners.append(this.demo, this.notice);
    this.countdown.className = 'round-countdown';
    this.countdown.setAttribute('role', 'status');
    this.countdown.hidden = true;
    this.root.append(stats, this.pause, banners, this.countdown);
    onLocale(scene, () => this.render());
  }

  update(data: HudData): void {
    const current = this.current;
    if (current?.score === data.score && current.remainingSeconds === data.remainingSeconds && current.demo === data.demo
        && current.cameraInUse === data.cameraInUse && current.performanceMode === data.performanceMode) return;
    this.current = data;
    this.render();
  }

  setPaused(paused: boolean): void {
    this.pause.hidden = paused;
    this.root.inert = paused;
  }

  setCountdown(message?: CountdownKey): void {
    if (message === this.countdownMessage) return;
    this.countdownMessage = message;
    this.renderCountdown();
  }

  private renderCountdown(): void {
    this.countdown.hidden = this.countdownMessage === undefined;
    this.countdown.textContent = this.countdownMessage ? t(this.countdownMessage) : '';
    if (this.countdownMessage) {
      this.countdown.style.animation = 'none';
      void this.countdown.offsetWidth;
      this.countdown.style.animation = '';
    }
  }

  private render(): void {
    this.renderCountdown();
    if (!this.current) return;
    const { score, remainingSeconds, demo, cameraInUse, performanceMode } = this.current;
    const multiplier = comboMultiplier(score.combo);
    this.pause.setAttribute('aria-label', t('play.paused'));
    this.points.textContent = `${t('play.score')}: ${formatNumber(score.points)}`;
    this.combo.textContent = t('play.combo', { n: multiplier });
    this.combo.dataset.hot = String(multiplier > 1);
    this.hearts.hidden = score.hearts === null;
    if (score.hearts !== null) {
      this.heartsLabel.textContent = `${t('play.hearts')}: ${formatNumber(score.hearts)}`;
      this.heartsPips.textContent = '♥'.repeat(Math.max(0, Math.min(score.hearts, 5)));
      this.hearts.dataset.low = String(score.hearts <= 1);
    }
    this.time.hidden = remainingSeconds === undefined;
    if (remainingSeconds !== undefined) {
      this.time.textContent = `${t('play.time')}: ${formatNumber(remainingSeconds)}`;
      this.time.dataset.low = String(remainingSeconds <= EFFECTS.challengeWarningSeconds);
    }
    this.demo.hidden = !demo;
    this.demo.textContent = t('play.demoBanner');
    this.notice.hidden = !cameraInUse && !performanceMode;
    this.notice.textContent = t(cameraInUse ? 'permission.inUse' : 'play.performanceMode');
  }
}
