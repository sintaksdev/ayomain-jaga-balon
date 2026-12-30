import { HAND_NAV, POSE } from '../config';
import { scoredPose } from '../pose/bumpers';
import type { ScoredPoint } from '../pose/bumpers';
import { camera } from '../pose/camera';
import type { PoseSample } from '../pose/detector';
import { HandDwell, handPosition, reachArea } from '../pose/handDwell';
import type { HandCandidate, ReachArea } from '../pose/handDwell';
import { CursorFilter, HandLock, HandPresence, stabilizeReach } from '../pose/handTrack';
import type { TrackedHand } from '../pose/handTrack';
import type { CoverFit, Point, Size } from '../pose/mapping';

const controlSelector = 'button:not([disabled]), summary';

interface Candidate {
  hand: TrackedHand;
  point: Point;
  target?: HTMLElement;
}

export class HandNavigation {
  private readonly cursor = document.querySelector<HTMLElement>('#hand-cursor')!;
  private readonly dwell = new HandDwell<HTMLElement>();
  private readonly presence = new HandPresence();
  private readonly lock = new HandLock();
  private readonly filter = new CursorFilter();
  private hands: TrackedHand[] = [];
  private sample?: PoseSample;
  private fit?: CoverFit;
  private reach?: ReachArea;
  private highlighted?: HTMLElement;
  private rendered?: Point;

  update(time: number, delta: number, size: Size, canvas: HTMLCanvasElement): void {
    const layer = document.querySelector<HTMLElement>('#ui > section:last-of-type');
    const { sample, fit } = camera;
    if (document.hidden || !layer || layer.dataset.scene === 'permission' || !fit || !sample
        || time - sample.capturedAt > HAND_NAV.maxSampleAgeMs || size.width <= 0 || size.height <= 0) {
      this.clear();
      return;
    }
    if (fit !== this.fit) {
      this.clear();
      this.fit = fit;
    }
    if (sample !== this.sample) {
      this.sample = sample;
      const scored = scoredPose(sample.keypoints, fit);
      const landmarks = new Map<string, Point>();
      const wrists = new Map<string, ScoredPoint>();
      for (const [name, point] of scored) {
        if (point.score >= POSE.confidence) landmarks.set(name, point);
        if (name === 'left_wrist' || name === 'right_wrist') wrists.set(name, point);
      }
      this.hands = this.presence.update(wrists, time);
      this.reach = stabilizeReach(this.reach, reachArea(size, landmarks));
    }

    const reach = this.reach;
    const rect = canvas.getBoundingClientRect();
    if (!reach || this.hands.length === 0 || rect.width < 1 || rect.height < 1) {
      this.hide();
      return;
    }

    const candidates: Candidate[] = this.hands.map((hand) => {
      const projected = handPosition(hand, reach, rect);
      const point = { x: rect.left + projected.x, y: rect.top + projected.y };
      const element = document.elementFromPoint(point.x, point.y)?.closest<HTMLElement>(controlSelector);
      const target = element && layer.contains(element) && !element.closest('[inert]') ? element : undefined;
      return { hand, point, target };
    });
    const locked = this.lock.pick(this.hands);
    const preferred = candidates.find(({ hand }) => hand.wrist === locked?.wrist) ?? candidates[0];
    const chosen = preferred.target ? preferred : candidates.find(({ target }) => target) ?? preferred;
    this.lock.hold(chosen.hand.wrist);

    const point = this.filter.update(chosen.point);
    const element = document.elementFromPoint(point.x, point.y)?.closest<HTMLElement>(controlSelector);
    const target = element && layer.contains(element) && !element.closest('[inert]') ? element : undefined;
    const hand: HandCandidate<HTMLElement> = {
      x: point.x,
      y: point.y,
      wrist: chosen.hand.wrist,
      target,
      dwellMs: layer.dataset.scene === 'play' ? HAND_NAV.pauseDwellMs : HAND_NAV.dwellMs,
    };
    const { hand: active, progress, trigger } = this.dwell.update([hand], time);
    if (!active || (layer.dataset.scene === 'play' && !active.target)) {
      this.hide();
      return;
    }
    this.show(active, progress);
    if (trigger) trigger.click();
    if (!active.target && layer.scrollHeight > layer.clientHeight) {
      const bounds = layer.getBoundingClientRect();
      const direction = active.y < bounds.top + HAND_NAV.scrollZonePx ? -1
        : active.y > bounds.bottom - HAND_NAV.scrollZonePx ? 1 : 0;
      if (direction) layer.scrollTop += direction * HAND_NAV.scrollSpeedPxPerSecond * delta / 1000;
    }
  }

  clear(): void {
    this.hide();
    this.dwell.reset();
    this.presence.reset();
    this.lock.reset();
    this.hands = [];
    this.sample = undefined;
    this.reach = undefined;
  }

  private show(hand: HandCandidate<HTMLElement>, progress: number): void {
    const rendered = this.rendered;
    if (!rendered || Math.abs(rendered.x - hand.x) >= 0.5 || Math.abs(rendered.y - hand.y) >= 0.5) {
      this.cursor.style.translate = `${hand.x}px ${hand.y}px`;
      this.rendered = { x: hand.x, y: hand.y };
    }
    this.cursor.hidden = false;
    this.cursor.dataset.engaged = String(progress > 0);
    this.cursor.style.setProperty('--hand-progress', `${progress}turn`);
    this.highlight(progress > 0 ? hand.target : undefined);
  }

  private hide(): void {
    this.cursor.hidden = true;
    this.filter.reset();
    this.rendered = undefined;
    this.highlight();
  }

  private highlight(element?: HTMLElement): void {
    if (element === this.highlighted) return;
    this.highlighted?.removeAttribute('data-hand-target');
    this.highlighted = element;
    element?.setAttribute('data-hand-target', '');
  }
}
