export const POSE = {
  confidence: 0.3,
  keypoints: ['nose', 'left_wrist', 'right_wrist', 'left_knee', 'right_knee'],
  smoothingAlpha: 0.5,
  maxBumperSpeed: 600,
  calibrationMs: 2000,
  lostPlayerMs: 3000,
  minVisibleBumpers: 2,
  minFps: 15,
  lowFpsMs: 5000,
  reducedFrameInterval: 2,
} as const;

export const BUMPERS = {
  fallbackTorsoRatio: 0.25,
  minRadius: 28,
  radiusFactors: { nose: 0.45, left_wrist: 0.4, right_wrist: 0.4, left_knee: 0.35, right_knee: 0.35 },
  maxCollisionStep: 14,
} as const;

export const DIFFICULTIES = {
  easy: { initialInterval: 3, minInterval: 1.8, slope: 0.01, maxBalloons: 3, gravity: 45, bumperScale: 1.3, hearts: 5 },
  medium: { initialInterval: 2.5, minInterval: 1.2, slope: 0.015, maxBalloons: 5, gravity: 60, bumperScale: 1, hearts: 3 },
  hard: { initialInterval: 2, minInterval: 0.8, slope: 0.02, maxBalloons: 7, gravity: 80, bumperScale: 0.9, hearts: 3 },
} as const;

export type Difficulty = keyof typeof DIFFICULTIES;
export type GameMode = 'classic' | 'zen' | 'challenge';

export function roundDifficulty(mode: GameMode, selected: Difficulty): Difficulty {
  return mode === 'zen' ? 'easy' : selected;
}

export const BALLOONS = {
  minRadius: 34,
  maxRadius: 46,
  minDriftAmplitude: 10,
  maxDriftAmplitude: 30,
  minDriftFrequency: 0.5,
  maxDriftFrequency: 1.5,
  maxSpeed: 700,
  restitution: 0.8,
  horizontalTransfer: 0.6,
  maxHorizontalTransfer: 300,
  contactPush: 150,
  verticalTransfer: 0.8,
  verticalBoost: 350,
  minLift: 400,
  hitCooldownMs: 250,
  goldenChance: 0.05,
  basePoints: 10,
  palette: [0x0072b2, 0x009e73, 0xd55e00, 0xcc79a7, 0x56b4e9],
  gold: 0xf0e442,
} as const;

export const PLAY = {
  defaultDifficulty: 'easy',
  maxFrameMs: 100,
  hitAnimationMs: 300,
  hitSfxSeconds: 0.16,
  missSfxSeconds: 0.28,
  challengeMs: 60_000,
  countdownStepMs: 1000,
} as const;

export const SCORING = {
  hitsPerMultiplier: 5,
  maxMultiplier: 5,
  goldenMultiplier: 3,
  starThresholds: [100, 300, 600],
} as const;

export const DISPLAY = {
  videoDim: 0.35,
  bumperColor: 0x2563eb,
  deepBlue: 0x1e40af,
  white: 0xffffff,
  darkSlate: 0x14181f,
  font: '"Plus Jakarta Sans", sans-serif',
} as const;
