import Phaser from 'phaser';
import { DIFFICULTIES, DISPLAY, PLAY } from '../../config';
import { detectLocale, localeEvents, t } from '../../i18n';
import { mappedPose, PoseBumpers } from '../../pose/bumpers';
import type { MoveNetDetector, PoseSample } from '../../pose/detector';
import { coverFit } from '../../pose/mapping';
import type { CoverFit } from '../../pose/mapping';
import type { Play, PlayInput } from './Play';

type Preview = 'permission' | 'camera' | 'demo';

export class Boot extends Phaser.Scene {
  private readonly video = document.querySelector<HTMLVideoElement>('#camera')!;
  private readonly shade = document.querySelector<HTMLElement>('#video-shade')!;
  private readonly controls = document.querySelector<HTMLElement>('#controls')!;
  private readonly title = document.querySelector<HTMLElement>('#game-title')!;
  private readonly cameraTitle = document.querySelector<HTMLElement>('#camera-title')!;
  private readonly privacy = document.querySelector<HTMLElement>('#camera-privacy')!;
  private readonly status = document.querySelector<HTMLElement>('#demo-status')!;
  private readonly cameraError = document.querySelector<HTMLElement>('#camera-error')!;
  private readonly performanceNote = document.querySelector<HTMLElement>('#performance-mode')!;
  private readonly start = document.querySelector<HTMLButtonElement>('#start-camera')!;
  private readonly skip = document.querySelector<HTMLButtonElement>('#skip-camera')!;
  private readonly poseBumpers = new PoseBumpers();
  private detector?: MoveNetDetector;
  private sample?: PoseSample;
  private fit?: CoverFit;
  private preview: Preview = 'permission';
  private request = 0;

  constructor() {
    super('Boot');
  }

  create(): void {
    this.shade.style.opacity = String(DISPLAY.videoDim);
    this.renderText();
    this.showPreview('permission');
    this.start.addEventListener('click', this.startCamera);
    this.skip.addEventListener('click', this.showDemo);
    this.video.addEventListener('resize', this.fitVideo);
    this.scale.on(Phaser.Scale.Events.RESIZE, this.fitVideo);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    localeEvents.addEventListener('change', this.renderText);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.shutdown, this);
  }

  update(): void {
    if (document.hidden || !this.detector || !this.fit) return;
    this.detector.update(this.video, this.game.loop.rawDelta);
    this.performanceNote.hidden = !this.detector.performanceMode;
    const now = performance.now();
    const sample = this.detector.latestSample;
    if (sample && sample !== this.sample) {
      this.sample = sample;
      this.poseBumpers.update(
        mappedPose(sample.keypoints, this.fit), this.scale.height,
        DIFFICULTIES[PLAY.defaultDifficulty].bumperScale, sample.capturedAt, now,
      );
    }
    this.activePlay()?.setCameraBumpers(this.poseBumpers.at(now));
  }

  private activePlay(): Play | undefined {
    return this.scene.isActive('Play') ? this.scene.get('Play') as Play : undefined;
  }

  private play(input: PlayInput): void {
    const play = this.activePlay();
    if (play) play.setInput(input);
    else this.scene.launch('Play', { input });
  }

  private renderText = (): void => {
    document.documentElement.lang = detectLocale();
    document.title = this.title.textContent = t('game.title');
    this.cameraTitle.textContent = t('permission.title');
    this.privacy.textContent = t('permission.body');
    this.status.textContent = t('play.demoBanner');
    this.cameraError.textContent = t('permission.inUse');
    this.performanceNote.textContent = t('play.performanceMode');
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
    if (preview !== 'camera') this.performanceNote.hidden = true;
  }

  private startCamera = async (): Promise<void> => {
    this.stopCamera();
    const request = this.request;
    this.start.disabled = true;
    this.skip.hidden = false;
    this.cameraError.hidden = true;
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
      this.play('camera');
      this.onVisibilityChange();
    } catch (error) {
      if (request === this.request) {
        this.showDemo();
        this.cameraError.hidden = !(error instanceof DOMException
          && (error.name === 'NotReadableError' || error.name === 'TrackStartError'));
      }
    } finally {
      if (request === this.request) this.start.disabled = false;
    }
  };

  private fitVideo = (): void => {
    const { videoWidth: width, videoHeight: height } = this.video;
    if (!width || !height) return;
    const fit = coverFit(this.scale.gameSize, { width, height });
    if (this.fit && (fit.scale !== this.fit.scale || fit.offsetX !== this.fit.offsetX || fit.offsetY !== this.fit.offsetY)) {
      this.resetPose();
      if (this.preview === 'camera') this.activePlay()?.setInput('camera');
    }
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
    this.activePlay()?.setSuspended(document.hidden);
    if (document.hidden) this.resetPose();
  };

  private showDemo = (): void => {
    this.stopCamera();
    this.start.disabled = false;
    this.showPreview('demo');
    this.play('demo');
  };

  private resetPose(): void {
    this.sample = undefined;
    this.poseBumpers.reset();
  }

  private stopCamera(): void {
    this.request++;
    this.detector?.dispose();
    this.detector = undefined;
    const stream = this.video.srcObject;
    if (stream && 'getTracks' in stream) {
      for (const track of stream.getTracks()) track.stop();
    }
    this.video.srcObject = null;
    this.fit = undefined;
    this.resetPose();
  }

  private shutdown(): void {
    this.stopCamera();
    this.start.removeEventListener('click', this.startCamera);
    this.skip.removeEventListener('click', this.showDemo);
    this.video.removeEventListener('resize', this.fitVideo);
    this.scale.off(Phaser.Scale.Events.RESIZE, this.fitVideo);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    localeEvents.removeEventListener('change', this.renderText);
  }
}
