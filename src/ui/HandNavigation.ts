import { HAND_NAV } from '../config';
import { mappedPose } from '../pose/bumpers';
import { camera } from '../pose/camera';
import type { PoseSample } from '../pose/detector';
import { HandDwell, handPosition, reachArea } from '../pose/handDwell';
import type { HandCandidate, ReachArea, Wrist } from '../pose/handDwell';
import type { CoverFit, Point, Size } from '../pose/mapping';
import { lerp } from '../pose/smoothing';

const wrists = ['left_wrist', 'right_wrist'] as const;

export class HandNavigation {
  private readonly cursor = document.querySelector<HTMLElement>('#hand-cursor')!;
  private readonly dwell = new HandDwell<HTMLElement>();
  private readonly positions = new Map<Wrist, Point>();
  private sample?: PoseSample;
  private fit?: CoverFit;
  private reach?: ReachArea;
  private highlighted?: HTMLElement;

  update(time: number, delta: number, size: Size, canvas: HTMLCanvasElement): void {
    const layer = document.querySelector<HTMLElement>('#ui > section:last-of-type');
    const { sample, fit } = camera;
    if (document.hidden || !layer || layer.dataset.scene === 'permission' || !fit || !sample
        || time - sample.capturedAt > HAND_NAV.sampleMaxAgeMs || size.width <= 0 || size.height <= 0) {
      this.clear();
      return;
    }
    if (fit !== this.fit) {
      this.positions.clear();
      this.dwell.reset();
      this.fit = fit;
      this.sample = undefined;
      this.reach = undefined;
    }
    if (sample !== this.sample) {
      const mapped = mappedPose(sample.keypoints, fit);
      this.sample = sample;
      const next = reachArea(size, mapped);
      const previous = this.reach;
      const smooth = (a: number, b: number) => lerp(a, b, HAND_NAV.reachSmoothingAlpha);
      this.reach = previous ? {
        x: smooth(previous.x, next.x),
        y: smooth(previous.y, next.y),
        halfWidth: smooth(previous.halfWidth, next.halfWidth),
        halfHeight: smooth(previous.halfHeight, next.halfHeight),
      } : next;
      for (const wrist of wrists) {
        const point = mapped.get(wrist);
        if (!point) {
          this.positions.delete(wrist);
          continue;
        }
        const previous = this.positions.get(wrist);
        this.positions.set(wrist, previous ? {
          x: lerp(previous.x, point.x, HAND_NAV.smoothingAlpha),
          y: lerp(previous.y, point.y, HAND_NAV.smoothingAlpha),
        } : point);
      }
    }

    const rect = canvas.getBoundingClientRect();
    if (!this.reach || rect.width < 1 || rect.height < 1) {
      this.clear();
      return;
    }
    const hands: HandCandidate<HTMLElement>[] = [];
    for (const [wrist, position] of this.positions) {
      const projected = handPosition(position, this.reach, rect);
      const x = rect.left + projected.x;
      const y = rect.top + projected.y;
      const target = document.elementFromPoint(x, y)
        ?.closest<HTMLElement>('button:not([disabled]), summary');
      hands.push({
        x, y, wrist,
        target: target && layer.contains(target) && !target.closest('[inert]') ? target : undefined,
        dwellMs: layer.dataset.scene === 'play' ? HAND_NAV.pauseDwellMs : HAND_NAV.dwellMs,
      });
    }
    hands.sort((a, b) => a.y - b.y);
    const { hand, progress, trigger } = this.dwell.update(hands, time);
    if (!hand || (layer.dataset.scene === 'play' && !hand.target)) {
      this.hide();
      return;
    }
    this.cursor.hidden = false;
    this.cursor.dataset.engaged = String(progress > 0);
    this.cursor.style.translate = `${hand.x}px ${hand.y}px`;
    this.cursor.style.setProperty('--hand-progress', `${progress}turn`);
    this.highlight(progress > 0 ? hand.target : undefined);
    if (trigger) trigger.click();
    if (!hand.target && layer.scrollHeight > layer.clientHeight) {
      const bounds = layer.getBoundingClientRect();
      const direction = hand.y < bounds.top + HAND_NAV.scrollZonePx ? -1
        : hand.y > bounds.bottom - HAND_NAV.scrollZonePx ? 1 : 0;
      if (direction) layer.scrollTop += direction * HAND_NAV.scrollSpeedPxPerSecond * delta / 1000;
    }
  }

  clear(): void {
    this.hide();
    this.dwell.reset();
    this.positions.clear();
    this.sample = undefined;
    this.reach = undefined;
  }

  private hide(): void {
    this.cursor.hidden = true;
    this.highlight();
  }

  private highlight(element?: HTMLElement): void {
    if (element === this.highlighted) return;
    this.highlighted?.removeAttribute('data-hand-target');
    this.highlighted = element;
    element?.setAttribute('data-hand-target', '');
  }
}
