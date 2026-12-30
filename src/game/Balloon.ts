import type Phaser from 'phaser';
import { BALLOONS, BUMPERS } from '../config';
import type { Bumper, BumperName } from '../pose/bumpers';
import type { Point } from '../pose/mapping';
import { clamp } from '../pose/smoothing';

export function collisionSubsteps(seconds: number, bumperTravel: number): number {
  return Math.max(1, Math.ceil((bumperTravel + BALLOONS.maxSpeed * seconds) / BUMPERS.maxCollisionStep));
}

export function bumpImpulse(balloonX: number, radius: number, bumper: Bumper): Point {
  const offset = (balloonX - bumper.x) / (radius + bumper.radius);
  const transferX = bumper.vx * BALLOONS.horizontalTransfer;
  return {
    x: clamp(transferX, -BALLOONS.maxHorizontalTransfer, BALLOONS.maxHorizontalTransfer)
      + BALLOONS.contactPush * offset,
    y: -Math.max(BALLOONS.minLift, BALLOONS.verticalTransfer * Math.abs(bumper.vy) + BALLOONS.verticalBoost),
  };
}

export class HitCooldown {
  private lastHit = -Infinity;
  private touches = new Set<BumperName>();

  contact(overlaps: readonly Bumper[], elapsedMs: number): Bumper | undefined {
    const nextHit = elapsedMs - this.lastHit >= BALLOONS.hitCooldownMs
      ? overlaps.find(({ name }) => !this.touches.has(name))
      : undefined;
    this.touches = new Set(overlaps.map(({ name }) => name));
    if (nextHit) this.lastHit = elapsedMs;
    return nextHit;
  }
}

function randomBetween(min: number, max: number): number {
  return min + (max - min) * Math.random();
}

export function positionBody(body: Phaser.Physics.Arcade.Body, x: number, y: number): void {
  body.position.set(x - body.halfWidth, y - body.halfHeight);
  body.updateCenter();
}

export class Balloon {
  readonly body: Phaser.Physics.Arcade.Body;
  readonly radius = Math.floor(randomBetween(BALLOONS.minRadius, BALLOONS.maxRadius + 1));
  readonly golden = Math.random() < BALLOONS.goldenChance;
  readonly color = this.golden ? BALLOONS.gold : BALLOONS.palette[Math.floor(Math.random() * BALLOONS.palette.length)];
  lastHitMs = -Infinity;
  private readonly amplitude = randomBetween(BALLOONS.minDriftAmplitude, BALLOONS.maxDriftAmplitude);
  private readonly frequency = randomBetween(BALLOONS.minDriftFrequency, BALLOONS.maxDriftFrequency);
  private readonly phase = randomBetween(0, 2 * Math.PI);
  private readonly cooldown = new HitCooldown();
  private age = 0;
  private appliedDrift = 0;

  constructor(physics: Phaser.Physics.Arcade.ArcadePhysics, width: number, gravity: number) {
    const x = width < this.radius * 2 ? width / 2 : randomBetween(this.radius, width - this.radius);
    this.body = physics.add.body(0, 0, 2 * this.radius, 2 * this.radius);
    this.body.setCircle(this.radius);
    positionBody(this.body, x, this.radius);
    this.body.setGravityY(gravity);
    this.body.setMaxSpeed(BALLOONS.maxSpeed);
    this.body.setCollideWorldBounds(true, BALLOONS.restitution, BALLOONS.restitution);
  }

  prepareStep(seconds: number): void {
    const drift = this.drift(this.age);
    this.age += seconds;
    const driftSpeed = (this.drift(this.age) - drift) / seconds;
    const velocity = this.body.velocity;
    if (velocity.length() > BALLOONS.maxSpeed) velocity.setLength(BALLOONS.maxSpeed);
    const baseX = velocity.x;
    velocity.x += driftSpeed;
    if (velocity.length() > BALLOONS.maxSpeed) velocity.setLength(BALLOONS.maxSpeed);
    this.appliedDrift = velocity.x - baseX;
  }

  finishStep(overlaps: readonly Bumper[], elapsedMs: number): boolean {
    const { blocked, center, velocity } = this.body;
    velocity.x -= blocked.left || blocked.right ? -this.appliedDrift * BALLOONS.restitution : this.appliedDrift;
    const bumper = this.cooldown.contact(overlaps, elapsedMs);
    if (!bumper) return false;
    const impulse = bumpImpulse(center.x, this.radius, bumper);
    this.body.setVelocity(impulse.x, impulse.y);
    if (velocity.length() > BALLOONS.maxSpeed) velocity.setLength(BALLOONS.maxSpeed);
    this.lastHitMs = elapsedMs;
    return true;
  }

  private drift(seconds: number): number {
    return this.amplitude * Math.sin(this.frequency * seconds + this.phase);
  }
}
