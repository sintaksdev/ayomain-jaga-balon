import Phaser from 'phaser';
import { DISPLAY, POSE } from '../../config';
import { visibleBumpers } from '../../pose/bumpers';
import { camera } from '../../pose/camera';
import { action, copy, panel } from '../../ui/dom';
import type { RoundOptions } from './Play';

export class Calibration extends Phaser.Scene {
  private options!: RoundOptions;
  private refresh!: () => void;
  private outline!: Phaser.GameObjects.Graphics;
  private readyMs = 0;
  private head = false;
  private hands = false;
  private leaving = false;
  private performanceMode = false;

  constructor() {
    super('Calibration');
  }

  create(options: RoundOptions): void {
    this.options = options;
    this.readyMs = 0;
    this.head = this.hands = this.leaving = false;
    this.performanceMode = camera.performanceMode;
    camera.show(this.scale.gameSize);
    camera.setSuspended(false);
    this.outline = this.add.graphics();
    this.resize();
    document.addEventListener('visibilitychange', this.onVisibility);
    this.scale.on(Phaser.Scale.Events.RESIZE, this.resize);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      document.removeEventListener('visibilitychange', this.onVisibility);
      this.scale.off(Phaser.Scale.Events.RESIZE, this.resize);
    });
    this.refresh = panel(this, 'calibration', (node) => {
      node.append(copy('h1', 'calibration.title'));
      if (this.head) node.append(copy('p', 'calibration.head'));
      if (this.hands) node.append(copy('p', 'calibration.hands'));
      node.append(copy('p', this.head && this.hands ? 'calibration.ready' : 'calibration.center'));
      if (this.performanceMode) node.append(copy('p', 'play.performanceMode'));
      node.append(action('permission.skip', () => this.demo(), { icon: '👋' }));
    });
  }

  update(_time: number, delta: number): void {
    if (this.leaving || document.hidden) return;
    if (!camera.active) {
      this.demo();
      return;
    }
    camera.update(this.game.loop.rawDelta, this.scale.gameSize);
    const visible = visibleBumpers(camera.sample?.keypoints ?? []);
    const head = visible.has('nose');
    const hands = visible.has('left_wrist') || visible.has('right_wrist');
    if (head !== this.head || hands !== this.hands || this.performanceMode !== camera.performanceMode) {
      this.head = head;
      this.hands = hands;
      this.performanceMode = camera.performanceMode;
      this.refresh();
    }
    this.readyMs = head && hands ? this.readyMs + delta : 0;
    if (this.readyMs >= POSE.calibrationMs) {
      this.leaving = true;
      this.scene.start('Play', { ...this.options, input: 'camera' });
    }
  }

  private resize = (): void => {
    const { width, height } = this.scale.gameSize;
    const size = Math.min(width, height);
    camera.layout(this.scale.gameSize);
    this.outline.clear().lineStyle(3, DISPLAY.white, 0.75)
      .strokeCircle(width / 2, height * 0.2, size * 0.07)
      .strokeEllipse(width / 2, height * 0.42, size * 0.34, size * 0.31);
  };

  private onVisibility = (): void => {
    this.readyMs = 0;
    camera.setSuspended(document.hidden);
  };

  private demo(): void {
    if (this.leaving) return;
    this.leaving = true;
    camera.stop();
    this.scene.start('Play', { ...this.options, input: 'demo' });
  }
}
