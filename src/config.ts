export const POSE = {
  confidence: 0.3,
  wrists: ['left_wrist', 'right_wrist'],
  smoothingAlpha: 0.5,
  maxBumperSpeed: 600,
  sampleMaxAgeMs: 380,
  lostPlayerMs: 3000,
  minVisibleHands: 1,
  minFps: 15,
  lowFpsMs: 5000,
  reducedFrameInterval: 2,
  personMaxJumpRatio: 0.3,
  personLostMs: 600,
  inferenceIntervalMs: 50,
  cameraWidth: 640,
  cameraHeight: 480,
} as const;

export const BUMPERS = {
  radius: 34,
  palmExtension: 0.35,
  fistMs: 180,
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
  minRadius: 41,
  maxRadius: 55,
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
  challengeMs: 60_000,
  countdownStepMs: 1000,
  countdownKeys: ['countdown.three', 'countdown.two', 'countdown.one', 'countdown.go'],
} as const;

export const HAND_NAV = {
  dwellMs: 850,
  pauseDwellMs: 1400,
  repeatDelayMs: 380,
  holdRadiusPx: 27,
  releaseRadiusPx: 42,
  reachSmoothingAlpha: 0.14,
  reachGain: 1.35,
  minReachWidthRatio: 0.22,
  maxReachWidthRatio: 0.38,
  reachHeightRatio: 0.27,
  reachCenterBelowShoulderRatio: 0.045,
  shoulderBelowNoseRatio: 0.16,
  shoulderReachScale: 0.95,
  scrollZonePx: 45,
  scrollSpeedPxPerSecond: 420,
  minConfidence: 0.55,
  keepConfidence: 0.35,
  confirmMs: 110,
  releaseMs: 220,
  maxSampleAgeMs: 200,
  preferredWrist: 'right_wrist',
  cursorDeadZonePx: 7,
  cursorSmoothingAlpha: 0.35,
  maxCursorStepPx: 160,
  reachDeadZonePx: 12,
} as const;

export const AUDIO = {
  musicEnabled: true,
  effectsEnabled: true,
  musicVolume: 0.25,
  effectsVolume: 0.4,
  tracks: { music: 'music', select: 'select', hit: 'hit', golden: 'golden', miss: 'miss', finish: 'finish' },
} as const;

export const SCORING = {
  hitsPerMultiplier: 5,
  maxMultiplier: 5,
  goldenMultiplier: 3,
  starThresholds: [100, 300, 600],
} as const;

export const EFFECTS = {
  burstParticles: 9,
  goldenBurstParticles: 14,
  particleLifeMs: 460,
  rippleLifeMs: 320,
  lowZoneRatio: 0.18,
  challengeWarningSeconds: 10,
  stringSegments: 5,
  stringLengthRatio: 1.05,
  skyBubbles: 10,
} as const;

export const DISPLAY = {
  videoDim: 0.35,
  bumperColor: 0x2563eb,
  bumperGlow: 0x60a5fa,
  deepBlue: 0x1e40af,
  white: 0xffffff,
  darkSlate: 0x14181f,
  goldGlow: 0xfacc15,
  dangerColor: 0xd55e00,
  font: '"Plus Jakarta Sans", sans-serif',
} as const;
