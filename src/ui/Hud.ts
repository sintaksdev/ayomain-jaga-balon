import type Phaser from 'phaser';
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
  private readonly time = document.createElement('span');
  private readonly demo = document.createElement('p');
  private readonly notice = document.createElement('p');
  private readonly countdown = document.createElement('p');
  private countdownMessage?: CountdownKey;
  private current?: HudData;

  constructor(scene: Phaser.Scene, onPause: () => void) {
    this.root = uiRegion(scene, 'play', 'hud');
    this.pause = action('play.paused', onPause, { icon: '⏸', iconOnly: true });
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
  }

  private render(): void {
    this.renderCountdown();
    if (!this.current) return;
    const { score, remainingSeconds, demo, cameraInUse, performanceMode } = this.current;
    this.pause.setAttribute('aria-label', t('play.paused'));
    this.points.textContent = `${t('play.score')}: ${formatNumber(score.points)}`;
    this.combo.textContent = t('play.combo', { n: comboMultiplier(score.combo) });
    this.hearts.hidden = score.hearts === null;
    if (score.hearts !== null) this.hearts.textContent = `${t('play.hearts')}: ${formatNumber(score.hearts)} ♥`;
    this.time.hidden = remainingSeconds === undefined;
    if (remainingSeconds !== undefined) this.time.textContent = `${t('play.time')}: ${formatNumber(remainingSeconds)}`;
    this.demo.hidden = !demo;
    this.demo.textContent = t('play.demoBanner');
    this.notice.hidden = !cameraInUse && !performanceMode;
    this.notice.textContent = t(cameraInUse ? 'permission.inUse' : 'play.performanceMode');
  }
}
