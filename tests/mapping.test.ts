import { describe, expect, it } from 'vitest';
import { coverFit, isInVideo, mapVideoPoint } from '../src/pose/mapping';

const video = { width: 640, height: 480 };

describe('mirrored cover-fit', () => {
  it('rejects estimated landmarks past the edge of the camera capture', () => {
    expect(isInVideo({ x: 0, y: 479.999 }, video)).toBe(true);
    expect(isInVideo({ x: 500, y: 512 }, video)).toBe(false);
    expect(isInVideo({ x: 640, y: 400 }, video)).toBe(false);
    expect(isInVideo({ x: -1, y: 220 }, video)).toBe(false);
  });

  it('maps the center to the center across aspect ratios', () => {
    for (const canvas of [{ width: 1280, height: 720 }, { width: 300, height: 600 }]) {
      expect(mapVideoPoint({ x: 320, y: 240 }, coverFit(canvas, video))).toEqual({
        x: canvas.width / 2,
        y: canvas.height / 2,
      });
    }
  });

  it('maps the left video edge to the right canvas edge when there is no horizontal crop', () => {
    const fit = coverFit({ width: 1280, height: 720 }, video);
    expect(fit).toEqual({ scale: 2, offsetX: 0, offsetY: -120, canvasWidth: 1280 });
    expect(mapVideoPoint({ x: 0, y: 60 }, fit)).toEqual({ x: 1280, y: 0 });
    expect(mapVideoPoint({ x: 640, y: 420 }, fit)).toEqual({ x: 0, y: 720 });
  });

  it('maps visible video edges to opposite canvas edges after horizontal crop', () => {
    const fit = coverFit({ width: 300, height: 600 }, video);
    expect(fit).toEqual({ scale: 1.25, offsetX: -250, offsetY: 0, canvasWidth: 300 });
    expect(mapVideoPoint({ x: 200, y: 0 }, fit)).toEqual({ x: 300, y: 0 });
    expect(mapVideoPoint({ x: 440, y: 480 }, fit)).toEqual({ x: 0, y: 600 });
    expect(mapVideoPoint({ x: 0, y: 0 }, fit)).toEqual({ x: 550, y: 0 });
  });
});
