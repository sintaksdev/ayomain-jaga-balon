import { DISPLAY, POSE } from '../config';
import type { MoveNetDetector } from './detector';
import { coverFit } from './mapping';
import type { CoverFit, Size } from './mapping';

type CameraResult = 'ready' | 'unavailable' | 'in-use' | 'cancelled';

class Camera {
  private readonly video = document.querySelector<HTMLVideoElement>('#camera')!;
  private readonly shade = document.querySelector<HTMLElement>('#video-shade')!;
  private detector?: MoveNetDetector;
  private request = 0;
  private geometry?: { width: number; height: number; videoWidth: number; videoHeight: number; fit: CoverFit };

  get active(): boolean {
    return this.detector !== undefined;
  }

  get sample() {
    const sample = this.detector?.latestSample;
    return sample && performance.now() - sample.capturedAt <= POSE.sampleMaxAgeMs ? sample : undefined;
  }

  get fit(): CoverFit | undefined {
    return this.geometry?.fit;
  }

  get performanceMode(): boolean {
    return this.detector?.performanceMode ?? false;
  }

  async start(): Promise<CameraResult> {
    this.stop();
    const request = this.request;
    try {
      if (!navigator.mediaDevices?.getUserMedia) return 'unavailable';
      const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: POSE.cameraWidth }, height: { ideal: POSE.cameraHeight } } });
      if (request !== this.request) {
        for (const track of stream.getTracks()) track.stop();
        return 'cancelled';
      }
      this.video.srcObject = stream;
      this.video.muted = true;
      for (const track of stream.getVideoTracks()) {
        track.addEventListener('ended', () => {
          if (request === this.request) this.stop();
        }, { once: true });
      }
      await this.video.play();
      if (request !== this.request) return 'cancelled';
      const { MoveNetDetector } = await import('./detector');
      if (request !== this.request) return 'cancelled';
      const detector = await MoveNetDetector.create(() => {
        if (request === this.request) this.stop();
      });
      if (request !== this.request) {
        detector.dispose();
        return 'cancelled';
      }
      this.detector = detector;
      return 'ready';
    } catch (error) {
      if (request !== this.request) return 'cancelled';
      this.stop();
      return error instanceof DOMException && ['NotReadableError', 'TrackStartError'].includes(error.name)
        ? 'in-use' : 'unavailable';
    }
  }

  update(delta: number, size: Size): void {
    if (document.hidden || !this.detector) return;
    this.layout(size);
    this.detector.update(this.video, delta);
  }

  layout({ width, height }: Size): void {
    const { videoWidth, videoHeight } = this.video;
    if (!videoWidth || !videoHeight) return;
    const previous = this.geometry;
    if (previous?.width === width && previous.height === height
        && previous.videoWidth === videoWidth && previous.videoHeight === videoHeight) return;
    const fit = coverFit({ width, height }, { width: videoWidth, height: videoHeight });
    this.geometry = { width, height, videoWidth, videoHeight, fit };
    Object.assign(this.video.style, {
      width: `${videoWidth * fit.scale}px`,
      height: `${videoHeight * fit.scale}px`,
      left: `${fit.offsetX}px`,
      top: `${fit.offsetY}px`,
    });
  }

  show(size: Size): void {
    this.layout(size);
    this.shade.style.opacity = String(DISPLAY.videoDim);
    this.video.hidden = this.shade.hidden = false;
  }

  hide(): void {
    this.video.hidden = this.shade.hidden = true;
  }

  setSuspended(suspended: boolean): void {
    this.detector?.setSuspended(suspended || document.hidden);
  }

  stop(): void {
    this.request++;
    this.detector?.dispose();
    this.detector = undefined;
    const stream = this.video.srcObject;
    if (stream && 'getTracks' in stream) {
      for (const track of stream.getTracks()) track.stop();
    }
    this.video.srcObject = null;
    this.geometry = undefined;
    this.hide();
  }
}

export const camera = new Camera();
