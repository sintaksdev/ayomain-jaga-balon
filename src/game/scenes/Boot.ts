import Phaser from 'phaser';
import { DISPLAY, POSE } from '../../config';
import { detectLocale, localeEvents, t } from '../../i18n';
import type { MoveNetDetector } from '../../pose/detector';
import { coverFit, mapVideoPoint } from '../../pose/mapping';
import type { CoverFit, Point } from '../../pose/mapping';

type Preview = 'permission' | 'camera' | 'demo';

export class Boot extends Phaser.Scene {
  private readonly video = document.querySelector<HTMLVideoElement>('#camera')!;
  private readonly shade = document.querySelector<HTMLElement>('#video-shade')!;
  private readonly controls = document.querySelector<HTMLElement>('#controls')!;
  private readonly title = document.querySelector<HTMLElement>('#game-title')!;
  private readonly cameraTitle = document.querySelector<HTMLElement>('#camera-title')!;
  private readonly privacy = document.querySelector<HTMLElement>('#camera-privacy')!;
  private readonly status = document.querySelector<HTMLElement>('#demo-status')!;
  private readonly start = document.querySelector<HTMLButtonElement>('#start-camera')!;
  private readonly skip = document.querySelector<HTMLButtonElement>('#skip-camera')!;
  private graphics!: Phaser.GameObjects.Graphics;
  private detector?: MoveNetDetector;
  private fit?: CoverFit;
  private pointer?: Point;
  private preview: Preview = 'permission';
  private request = 0;

  constructor() {
    super('Boot');
  }

  create(): void {
    this.graphics = this.add.graphics();
    this.shade.style.opacity = String(DISPLAY.videoDim);
    this.renderText();
    this.showPreview('permission');
    this.start.addEventListener('click', this.startCamera);
    this.skip.addEventListener('click', this.showDemo);
    this.video.addEventListener('resize', this.fitVideo);
    this.scale.on(Phaser.Scale.Events.RESIZE, this.fitVideo);
    this.input.on('pointermove', this.movePointer);
    this.input.on('pointerdown', this.movePointer);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    localeEvents.addEventListener('change', this.renderText);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.shutdown, this);
  }

  update(): void {
    this.graphics.clear();
    if (document.hidden) return;
    if (this.preview === 'demo' && this.pointer) this.drawDot(this.pointer);
    if (!this.detector || !this.fit) return;
    this.detector.update(this.video, this.game.loop.rawDelta);
    for (const name of POSE.keypoints) {
      const point = this.detector.latestKeypoints.find((keypoint) => keypoint.name === name);
      if (point && (point.score ?? 0) >= POSE.confidence) {
        this.drawDot(mapVideoPoint(point, this.fit));
      }
    }
  }

  private drawDot(point: Point): void {
    this.graphics.fillStyle(DISPLAY.dotColor).fillCircle(point.x, point.y, DISPLAY.dotRadius);
  }

  private renderText = (): void => {
    document.documentElement.lang = detectLocale();
    document.title = this.title.textContent = t('game.title');
    this.cameraTitle.textContent = t('permission.title');
    this.privacy.textContent = t('permission.body');
    this.status.textContent = t('play.demoBanner');
    this.start.textContent = `📷 ${t('permission.allow')}`;
    this.skip.textContent = `👋 ${t('permission.skip')}`;
  };

  private showPreview(preview: Preview): void {
    this.preview = preview;
    this.controls.dataset.mode = preview;
    this.title.hidden = this.cameraTitle.hidden = this.privacy.hidden = preview !== 'permission';
    this.status.hidden = preview !== 'demo';
    this.start.hidden = preview === 'camera';
    this.skip.hidden = preview === 'demo';
    this.video.hidden = this.shade.hidden = preview !== 'camera';
  }

  private startCamera = async (): Promise<void> => {
    this.stopCamera();
    const request = this.request;
    this.start.disabled = true;
    this.skip.hidden = false;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: 'user' },
      });
      if (request !== this.request) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }
      this.video.srcObject = stream;
      this.video.muted = true;
      for (const track of stream.getVideoTracks()) {
        track.addEventListener('ended', () => {
          if (request === this.request) this.showDemo();
        }, { once: true });
      }
      await this.video.play();
      if (request !== this.request) return;
      this.fitVideo();
      this.showPreview('camera');

      const { MoveNetDetector } = await import('../../pose/detector');
      if (request !== this.request) return;
      const detector = await MoveNetDetector.create(this.showDemo);
      if (request !== this.request) {
        detector.dispose();
        return;
      }
      this.detector = detector;
      this.onVisibilityChange();
    } catch {
      if (request === this.request) this.showDemo();
    } finally {
      if (request === this.request) this.start.disabled = false;
    }
  };

  private fitVideo = (): void => {
    const { videoWidth: width, videoHeight: height } = this.video;
    if (!width || !height) return;
    const fit = coverFit(this.scale.gameSize, { width, height });
    this.fit = fit;
    Object.assign(this.video.style, {
      width: `${width * fit.scale}px`,
      height: `${height * fit.scale}px`,
      left: `${fit.offsetX}px`,
      top: `${fit.offsetY}px`,
    });
  };

  private onVisibilityChange = (): void => {
    this.detector?.setSuspended(document.hidden);
    if (document.hidden) this.graphics.clear();
  };

  private movePointer = (pointer: Phaser.Input.Pointer): void => {
    if (this.preview === 'demo') this.pointer = { x: pointer.x, y: pointer.y };
  };

  private showDemo = (): void => {
    this.stopCamera();
    this.start.disabled = false;
    this.showPreview('demo');
  };

  private stopCamera(): void {
    this.request++;
    this.detector?.dispose();
    this.detector = undefined;
    const stream = this.video.srcObject;
    if (stream && 'getTracks' in stream) {
      for (const track of stream.getTracks()) track.stop();
    }
    this.video.srcObject = null;
    this.fit = this.pointer = undefined;
  }

  private shutdown(): void {
    this.stopCamera();
    this.start.removeEventListener('click', this.startCamera);
    this.skip.removeEventListener('click', this.showDemo);
    this.video.removeEventListener('resize', this.fitVideo);
    this.scale.off(Phaser.Scale.Events.RESIZE, this.fitVideo);
    this.input.off('pointermove', this.movePointer);
    this.input.off('pointerdown', this.movePointer);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    localeEvents.removeEventListener('change', this.renderText);
  }
}
