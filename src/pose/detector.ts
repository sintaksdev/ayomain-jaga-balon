import { ready, setBackend } from '@tensorflow/tfjs';
import { createDetector, movenet, SupportedModels } from '@tensorflow-models/pose-detection';
import type { Keypoint, PoseDetector } from '@tensorflow-models/pose-detection';
import { POSE } from '../config';

export class MoveNetDetector {
  private inFlight = false;
  private disposed = false;
  private suspended = false;
  private revision = 0;
  private lastVideoTime = -1;
  private lowFpsMs = 0;
  private reducedRate = false;
  private frame = 0;
  private keypoints: readonly Keypoint[] = [];

  private constructor(
    private readonly detector: PoseDetector,
    private readonly onError: () => void,
  ) {}

  static async create(onError: () => void): Promise<MoveNetDetector> {
    if (!await setBackend('webgl')) throw new Error('WebGL backend unavailable');
    await ready();
    const detector = await createDetector(SupportedModels.MoveNet, {
      modelType: movenet.modelType.SINGLEPOSE_LIGHTNING,
      enableSmoothing: false,
      modelUrl: `${import.meta.env.BASE_URL}models/movenet-lightning/model.json`,
    });
    return new MoveNetDetector(detector, onError);
  }

  get latestKeypoints(): readonly Keypoint[] {
    return this.keypoints;
  }

  setSuspended(suspended: boolean): void {
    if (this.suspended === suspended) return;
    this.suspended = suspended;
    this.revision++;
    this.keypoints = [];
    this.lastVideoTime = -1;
    this.lowFpsMs = 0;
    this.frame = 0;
  }

  update(video: HTMLVideoElement, deltaMs: number): void {
    if (this.disposed || this.suspended) return;
    this.lowFpsMs = deltaMs > 1000 / POSE.minFps ? this.lowFpsMs + deltaMs : 0;
    this.reducedRate ||= this.lowFpsMs >= POSE.lowFpsMs;
    this.frame++;
    if (this.reducedRate && this.frame % POSE.reducedFrameInterval !== 0) return;
    if (this.inFlight || video.readyState < video.HAVE_CURRENT_DATA
        || video.currentTime === this.lastVideoTime) return;
    this.lastVideoTime = video.currentTime;
    void this.estimate(video);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (!this.inFlight) this.detector.dispose();
  }

  private async estimate(video: HTMLVideoElement): Promise<void> {
    this.inFlight = true;
    const revision = this.revision;
    try {
      const [pose] = await this.detector.estimatePoses(video);
      if (!this.disposed && revision === this.revision) this.keypoints = pose?.keypoints ?? [];
    } catch {
      if (!this.disposed && revision === this.revision) this.onError();
    } finally {
      this.inFlight = false;
      if (this.disposed) this.detector.dispose();
    }
  }
}
