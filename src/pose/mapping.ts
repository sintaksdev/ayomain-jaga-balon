export interface Point {
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

export function isInVideo({ x, y }: Point, { width, height }: Size): boolean {
  return x >= 0 && y >= 0 && x < width && y < height;
}

export interface CoverFit {
  scale: number;
  offsetX: number;
  offsetY: number;
  canvasWidth: number;
}

export function coverFit(canvas: Size, video: Size): CoverFit {
  const scale = Math.max(canvas.width / video.width, canvas.height / video.height);
  return {
    scale,
    offsetX: (canvas.width - video.width * scale) / 2,
    offsetY: (canvas.height - video.height * scale) / 2,
    canvasWidth: canvas.width,
  };
}

export function mapVideoPoint(point: Point, fit: CoverFit): Point {
  return {
    x: fit.canvasWidth - (fit.offsetX + point.x * fit.scale),
    y: fit.offsetY + point.y * fit.scale,
  };
}
