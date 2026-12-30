export const POSE = {
  confidence: 0.3,
  keypoints: ['nose', 'left_wrist', 'right_wrist', 'left_knee', 'right_knee'],
  minFps: 15,
  lowFpsMs: 5000,
  reducedFrameInterval: 2,
} as const;

export const DISPLAY = {
  videoDim: 0.35,
  dotRadius: 7,
  dotColor: 0xffdf45,
} as const;
