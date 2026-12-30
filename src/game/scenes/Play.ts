import Phaser from 'phaser';
import { BUMPERS, DIFFICULTIES, DISPLAY, EFFECTS, PLAY, POSE, roundDifficulty } from '../../config';
import type { Difficulty, GameMode } from '../../config';
import { formatNumber } from '../../i18n';
import { bumperRadius, mappedPose, PlayerLostTimer, PoseBumpers } from '../../pose/bumpers';
import type { Bumper, BumperName } from '../../pose/bumpers';
import { camera } from '../../pose/camera';
import type { PoseSample } from '../../pose/detector';
import type { CoverFit, Point } from '../../pose/mapping';
import { clamp, lerp } from '../../pose/smoothing';
import { saveBestScore } from '../../storage';
import { onLocale } from '../../ui/dom';
import { Hud } from '../../ui/Hud';
import { audio } from '../Audio';
import { Balloon, collisionSubsteps, positionBody } from '../Balloon';
import { countdownKey } from '../countdown';
import { scoreHit, scoreMiss, startingScore } from '../Scoring';
import type { RoundScore } from '../Scoring';
import { Spawner } from '../Spawner';
import type { GameOverOptions } from './GameOver';
import type { PauseOptions, PauseReason } from './Pause';

export type PlayInput = 'camera' | 'demo';

export interface RoundOptions {
  mode: GameMode;
  difficulty: Difficulty;
}

export interface PlayOptions extends RoundOptions {
  input: PlayInput;
  cameraInUse?: boolean;
}

interface HitLabel {
  text: Phaser.GameObjects.Text;
  y: number;
  born: number;
  points: number;
}

interface BurstParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: number;
  born: number;
}

interface HitRipple {
  x: number;
  y: number;
  radius: number;
  color: number;
  born: number;
}

export class Play extends Phaser.Scene {
  private graphics!: Phaser.GameObjects.Graphics;
  private spawner!: Spawner;
  private hud!: Hud;
  private score!: RoundScore;
  private roundMode: GameMode = 'classic';
  private difficulty: Difficulty = PLAY.defaultDifficulty;
  private mode: PlayInput = 'demo';
  private cameraInUse = false;
  private pointer?: Point;
  private readonly pose = new PoseBumpers();
  private readonly lostTimer = new PlayerLostTimer();
  private poseSample?: PoseSample;
  private poseFit?: CoverFit;
  private previousBumpers = new Map<BumperName, Bumper>();
  private readonly bumperBodies = new Map<BumperName, Phaser.Physics.Arcade.Body>();
  private readonly handSprites = new Map<BumperName, Phaser.GameObjects.Text>();
  private readonly contactAt = new Map<BumperName, number>();
  private readonly balloons: Balloon[] = [];
  private readonly labels: HitLabel[] = [];
  private readonly particles: BurstParticle[] = [];
  private readonly ripples: HitRipple[] = [];
  private elapsedMs = 0;
  private challengeMs = 0;
  private countdownMs = 0;
  private suspended = false;
  private ending = false;
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

  constructor() {
    super('Play');
  }

  create({ input, mode, difficulty, cameraInUse = false }: PlayOptions): void {
    this.roundMode = mode;
    this.difficulty = roundDifficulty(mode, difficulty);
    this.cameraInUse = cameraInUse;
    this.setInput(input === 'camera' && camera.active ? 'camera' : 'demo');
    this.suspended = this.ending = false;
    this.elapsedMs = this.challengeMs = this.countdownMs = 0;
    this.spawner = new Spawner(this.difficulty);
    this.score = startingScore(mode, this.difficulty);
    this.graphics = this.add.graphics();
    this.hud = new Hud(this, () => this.requestPause('manual'));
    this.hud.setCountdown(countdownKey(0));
    this.updateHud();
    this.setBounds(this.scale.gameSize);
    this.physics.world.setBoundsCollision(true, true, true, false);
    const radius = bumperRadius(DIFFICULTIES[this.difficulty].bumperScale);
    for (const name of POSE.wrists) {
      const body = this.physics.add.body(0, 0);
      body.moves = false;
      body.setAllowGravity(false).setImmovable(true);
      body.enable = false;
      this.bumperBodies.set(name, body);
      const hand = this.add.text(0, 0, '\u{1F590}\u{FE0F}', { fontSize: `${Math.round(radius * 1.9)}px` })
        .setOrigin(0.5).setDepth(10).setVisible(false);
      this.handSprites.set(name, hand);
    }
    this.contactAt.clear();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.onResize);
    this.input.on(Phaser.Input.Events.POINTER_MOVE, this.movePointer);
    this.input.on(Phaser.Input.Events.POINTER_DOWN, this.startPointer);
    this.input.on(Phaser.Input.Events.POINTER_UP, this.endPointer);
    this.input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, this.endPointer);
    document.addEventListener('visibilitychange', this.onVisibility);
    onLocale(this, () => {
      for (const label of this.labels) label.text.setText(formatNumber(label.points, true));
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.shutdown, this);
    if (document.hidden) this.requestPause('hidden');
  }

  private setInput(mode: PlayInput): void {
    this.mode = mode;
    this.pointer = undefined;
    this.resetPose();
    this.previousBumpers.clear();
    if (mode === 'camera') {
      camera.show(this.scale.gameSize);
    } else {
      camera.stop();
    }
  }

  private resetPose(): void {
    this.pose.reset();
    this.lostTimer.reset();
    this.poseSample = this.poseFit = undefined;
  }

  update(time: number, delta: number): void {
    if (this.suspended || this.ending || document.hidden || delta <= 0) return;
    if (this.mode === 'camera' && !camera.active) this.setInput('demo');
    let frameMs = Math.min(delta, PLAY.maxFrameMs);
    const bumpers = this.mode === 'camera' ? this.trackCamera() : this.demoBumpers(frameMs / 1000);
    if (countdownKey(this.countdownMs)) {
      this.countdownMs += frameMs;
      this.hud.setCountdown(countdownKey(this.countdownMs));
      this.renderRound(bumpers);
      this.updateHud();
      return;
    }
    if (this.mode === 'camera' && this.lostTimer.update(bumpers.length, delta)) {
      this.requestPause('lost');
      return;
    }
    if (this.mode === 'camera' && bumpers.length < POSE.minVisibleHands) {
      this.previousBumpers.clear();
      this.renderRound(bumpers);
      this.updateHud();
      return;
    }
    if (this.roundMode === 'challenge') {
      const activeMs = Math.min(this.game.loop.rawDelta, PLAY.challengeMs - this.challengeMs);
      this.challengeMs += activeMs;
      frameMs = Math.min(frameMs, activeMs);
      if (frameMs <= 0) return;
    }
    const moving = bumpers.map((point) => ({ point, from: this.previousBumpers.get(point.name) ?? point }));
    const travel = Math.max(0, ...moving.map(({ point, from }) => Math.hypot(point.x - from.x, point.y - from.y)));
    const steps = collisionSubsteps(frameMs / 1000, travel);
    for (const [name, body] of this.bumperBodies) {
      const bumper = bumpers.find((point) => point.name === name);
      body.enable = Boolean(bumper);
      if (bumper && body.radius !== bumper.radius) body.setCircle(bumper.radius);
    }
    const stepMs = frameMs / steps;
    const stepSeconds = stepMs / 1000;
    const samples = moving.map(({ point }) => ({ ...point }));
    const { width, height } = this.scale.gameSize;
    const { gravity } = DIFFICULTIES[this.difficulty];
    for (let step = 1; step <= steps; step++) {
      const fraction = step / steps;
      this.elapsedMs += stepMs;
      for (const [i, { point, from }] of moving.entries()) {
        const sample = samples[i];
        sample.x = lerp(from.x, point.x, fraction);
        sample.y = lerp(from.y, point.y, fraction);
        positionBody(this.bumperBodies.get(point.name)!, sample.x, sample.y);
      }
      if (this.spawner.shouldSpawn(this.elapsedMs / 1000, this.balloons.length)) {
        const balloon = new Balloon(this.physics, width, gravity);
        this.balloons.push(balloon);
        this.events.emit('balloon-spawned', balloon);
      }
      for (const balloon of this.balloons) balloon.prepareStep(stepSeconds);
      this.physics.world.update(time, stepMs);
      for (let i = this.balloons.length - 1; i >= 0; i--) {
        const balloon = this.balloons[i];
        const overlaps = samples.filter(({ name }) => this.physics.overlap(balloon.body, this.bumperBodies.get(name)!));
        for (const { name } of overlaps) this.contactAt.set(name, this.elapsedMs);
        if (balloon.finishStep(overlaps, this.elapsedMs)) this.onHit(balloon);
        if (balloon.body.top > height) {
          balloon.body.destroy();
          this.balloons.splice(i, 1);
          this.score = scoreMiss(this.score);
          audio.effect('miss');
          this.events.emit('balloon-missed', balloon);
          if (this.score.hearts === 0) {
            this.finishRound();
            return;
          }
        }
      }
    }
    this.previousBumpers = new Map(bumpers.map((bumper) => [bumper.name, bumper]));
    this.renderRound(bumpers);
    this.updateHud();
    if (this.roundMode === 'challenge' && this.challengeMs >= PLAY.challengeMs) this.finishRound();
  }

  private trackCamera(): Bumper[] {
    const now = performance.now();
    const { sample, fit } = camera;
    if (fit !== this.poseFit) {
      this.pose.reset();
      this.previousBumpers.clear();
      this.poseFit = fit;
      this.poseSample = undefined;
    }
    if (!sample) {
      this.pose.reset();
      this.poseSample = undefined;
      return [];
    }
    if (sample && fit && sample !== this.poseSample) {
      this.poseSample = sample;
      this.pose.update(mappedPose(sample.keypoints, fit), DIFFICULTIES[this.difficulty].bumperScale, sample.capturedAt, now);
    }
    return this.pose.at(now);
  }

  private updateHud(): void {
    this.hud.update({
      score: this.score,
      remainingSeconds: this.roundMode === 'challenge' ? Math.ceil((PLAY.challengeMs - this.challengeMs) / 1000) : undefined,
      demo: this.mode === 'demo',
      cameraInUse: this.cameraInUse,
      performanceMode: this.mode === 'camera' && camera.performanceMode,
    });
  }

  private finishRound(): void {
    this.ending = true;
    const { points } = this.score;
    const best = saveBestScore(this.roundMode, this.difficulty, points);
    const round: PlayOptions = { mode: this.roundMode, difficulty: this.difficulty, input: this.mode };
    const data: GameOverOptions = { round, score: points, best };
    this.scene.start('GameOver', data);
  }

  private requestPause(reason: PauseReason): void {
    if (this.suspended || this.ending) return;
    this.suspended = true;
    this.hud.setPaused(true);
    const data: PauseOptions = {
      reason,
      resume: () => {
        if (this.mode === 'camera' && !camera.active) this.setInput('demo');
        this.resetPose();
        this.previousBumpers.clear();
        this.suspended = false;
        this.hud.setPaused(false);
        this.updateHud();
        this.scene.resume();
      },
      usePointer: () => this.setInput('demo'),
      quit: () => {
        if (this.roundMode === 'zen') saveBestScore(this.roundMode, this.difficulty, this.score.points);
        this.scene.stop();
      },
    };
    this.scene.pause();
    this.scene.launch('Pause', data);
  }

  private onVisibility = (): void => {
    if (!document.hidden) return;
    this.requestPause('hidden');
  };

  private demoBumpers(seconds: number): Bumper[] {
    if (!this.pointer) return [];
    const name = 'left_wrist';
    const limit = POSE.maxBumperSpeed;
    const from = this.previousBumpers.get(name) ?? this.pointer;
    return [{
      ...this.pointer,
      name,
      radius: bumperRadius(DIFFICULTIES[this.difficulty].bumperScale),
      vx: clamp((this.pointer.x - from.x) / seconds, -limit, limit),
      vy: clamp((this.pointer.y - from.y) / seconds, -limit, limit),
    }];
  }

  private renderRound(bumpers: readonly Bumper[]): void {
    this.graphics.clear();
    const { width, height } = this.scale.gameSize;
    if (this.mode === 'demo' && !this.reducedMotion.matches) {
      this.drawSkyBubbles(width, height);
    }
    this.drawDangerGlow(width, height);
    for (const name of POSE.wrists) {
      this.handSprites.get(name)?.setVisible(false);
    }
    for (const { x, y, radius, vx, vy, name } of bumpers) {
      const speedRatio = clamp(Math.hypot(vx, vy) / POSE.maxBumperSpeed, 0, 1);
      this.graphics.fillStyle(DISPLAY.bumperGlow, 0.12 + speedRatio * 0.08).fillCircle(x, y, radius + 8);
      this.graphics.lineStyle(2.5, DISPLAY.white, 0.5).strokeCircle(x, y, radius);
      const hand = this.handSprites.get(name);
      if (hand) {
        const gripping = this.elapsedMs - (this.contactAt.get(name) ?? -Infinity) < BUMPERS.fistMs;
        hand.setText(gripping ? '\u{270A}' : '\u{1F590}\u{FE0F}')
          .setPosition(x, y)
          .setScale(gripping && !this.reducedMotion.matches ? 1.15 : 1)
          .setVisible(true);
      }
    }
    for (const balloon of this.balloons) {
      const { x, y } = balloon.body.center;
      const { radius } = balloon;
      const progress = (this.elapsedMs - balloon.lastHitMs) / PLAY.hitAnimationMs;
      const justHit = progress >= 0 && progress < 1;
      const squash = justHit ? Math.sin(progress * 2 * Math.PI) * (1 - progress) * 0.19 : 0;
      const rx = radius * (1 + squash);
      const ry = radius * (1 - squash);
      const knot = y + ry;
      if (balloon.golden) {
        const pulse = this.reducedMotion.matches ? 0 : (1 + Math.sin(this.elapsedMs / 180)) * 5;
        this.graphics.fillStyle(DISPLAY.goldGlow, 0.18).fillCircle(x, y, radius + 10 + pulse);
      }
      this.drawString(x, knot + 6, radius, balloon.body.velocity.x, balloon.lastHitMs);
      this.graphics.fillStyle(balloon.color).fillEllipse(x, y, 2 * rx, 2 * ry);
      this.graphics.fillStyle(DISPLAY.white, 0.24).fillEllipse(x - rx * 0.3, y - ry * 0.32, rx * 0.48, ry * 0.62);
      this.graphics.lineStyle(2.5, DISPLAY.white, 0.92).strokeEllipse(x, y, 2 * rx, 2 * ry);
      this.graphics.fillStyle(balloon.color).fillTriangle(x, knot - 4, x + 7, knot + 8, x - 7, knot + 8);
      this.graphics.lineStyle(1.5, DISPLAY.white, 0.7).strokeTriangle(x, knot - 4, x + 7, knot + 8, x - 7, knot + 8);
      if (!balloon.golden) this.drawFace(x, y, radius, squash, justHit);
      if (balloon.golden) {
        this.drawStar(x, y, radius * 0.46, DISPLAY.darkSlate);
        if (!this.reducedMotion.matches) {
          const glint = (1 + Math.sin(this.elapsedMs / 150)) * 3.5;
          this.drawStar(x + radius * 0.92, y - radius * 0.76, 4 + glint, DISPLAY.deepBlue);
          this.drawStar(x - radius * 0.92, y + radius * 0.76, 7 - glint, DISPLAY.white);
          this.drawStar(x - radius * 0.88, y - radius * 0.7, 3.5 + glint * 0.5, DISPLAY.goldGlow);
        }
      }
    }
    this.renderRipples();
    this.renderParticles();
    for (let index = this.labels.length - 1; index >= 0; index--) {
      const label = this.labels[index];
      const age = (this.elapsedMs - label.born) / (2 * PLAY.hitAnimationMs);
      if (age >= 1) {
        label.text.destroy();
        this.labels.splice(index, 1);
      } else {
        const pop = age < 0.25 ? 0.8 + (age / 0.25) * 0.5 : 1.3 - ((age - 0.25) / 0.75) * 0.3;
        label.text.setY(label.y - 36 * age).setScale(pop).setAlpha(1 - age * age);
      }
    }
  }

  private drawSkyBubbles(width: number, height: number): void {
    const t = this.elapsedMs / 1000;
    for (let i = 0; i < EFFECTS.skyBubbles; i++) {
      const seed = i + 1;
      const x = ((seed * 0.173) % 1) * width + Math.sin(t * (0.4 + seed * 0.05) + seed * 2) * 18;
      const span = height + 80;
      const y = ((seed * 197 - t * (14 + seed * 2.5)) % span + span) % span - 40;
      const r = 10 + (seed % 4) * 7;
      this.graphics.fillStyle(DISPLAY.white, 0.28).fillCircle(x, y, r);
      this.graphics.lineStyle(1.5, DISPLAY.bumperGlow, 0.22).strokeCircle(x, y, r);
    }
  }

  private drawDangerGlow(width: number, height: number): void {
    const threshold = height * (1 - EFFECTS.lowZoneRatio);
    let lowest = 0;
    for (const balloon of this.balloons) {
      if (balloon.body.bottom > threshold) {
        lowest = Math.max(lowest, clamp((balloon.body.bottom - threshold) / (height * EFFECTS.lowZoneRatio), 0, 1));
      }
    }
    if (lowest <= 0) return;
    this.graphics.fillStyle(DISPLAY.dangerColor, 0.12 * lowest).fillRect(0, height - 28, width, 28);
    this.graphics.lineStyle(3, DISPLAY.dangerColor, 0.4 * lowest).lineBetween(0, height - 2, width, height - 2);
  }

  private drawString(x: number, y: number, radius: number, vx: number, seed: number): void {
    const len = radius * EFFECTS.stringLengthRatio;
    const stepY = len / EFFECTS.stringSegments;
    const sway = clamp(-vx * 0.04, -14, 14);
    const color = this.mode === 'demo' ? DISPLAY.deepBlue : DISPLAY.white;
    this.graphics.lineStyle(2.2, color, this.mode === 'demo' ? 0.5 : 0.78);
    this.graphics.beginPath();
    this.graphics.moveTo(x, y);
    for (let i = 1; i <= EFFECTS.stringSegments; i++) {
      const f = i / EFFECTS.stringSegments;
      const wave = Math.sin(this.elapsedMs / 240 + seed * 0.01 + i * 1.1) * 6 * f;
      this.graphics.lineTo(x + sway * f + wave, y + stepY * i);
    }
    this.graphics.strokePath();
  }

  private renderRipples(): void {
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const ripple = this.ripples[i];
      const age = (this.elapsedMs - ripple.born) / EFFECTS.rippleLifeMs;
      if (age >= 1) {
        this.ripples.splice(i, 1);
        continue;
      }
      const r = ripple.radius * (0.85 + age * 0.95);
      this.graphics.lineStyle(4 * (1 - age), ripple.color, (1 - age) * 0.75).strokeCircle(ripple.x, ripple.y, r);
    }
  }

  private renderParticles(): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      const ageMs = this.elapsedMs - p.born;
      const age = ageMs / EFFECTS.particleLifeMs;
      if (age >= 1) {
        this.particles.splice(i, 1);
        continue;
      }
      const dt = ageMs / 1000;
      const px = p.x + p.vx * dt;
      const py = p.y + p.vy * dt + 220 * dt * dt;
      this.graphics.fillStyle(p.color, 1 - age).fillCircle(px, py, Math.max(1.5, p.radius * (1 - age * 0.6)));
    }
  }

  private drawStar(x: number, y: number, radius: number, color: number): void {
    const points = Array.from({ length: 10 }, (_, index) => {
      const angle = index * Math.PI / 5 - Math.PI / 2;
      const length = index % 2 === 0 ? radius : radius * 0.45;
      return { x: x + length * Math.cos(angle), y: y + length * Math.sin(angle) };
    });
    this.graphics.fillStyle(color).fillPoints(points, true);
  }

  private drawFace(x: number, y: number, radius: number, squash: number, surprised: boolean): void {
    const w = radius * (1 + squash);
    const h = radius * (1 - squash);
    this.graphics.fillStyle(DISPLAY.white, 0.85).fillEllipse(x - w * 0.48, y - h * 0.52, w * 0.22, h * 0.3);
    for (const side of [-1, 1]) {
      const eyeX = x + side * w * 0.24;
      this.graphics.fillStyle(DISPLAY.white).fillCircle(eyeX, y - h * 0.1, w * 0.125);
      this.graphics.fillStyle(DISPLAY.darkSlate).fillCircle(eyeX + w * 0.02, y - h * 0.09, w * (surprised ? 0.072 : 0.058));
    }
    if (surprised) {
      this.graphics.fillStyle(DISPLAY.darkSlate).fillEllipse(x, y + h * 0.16, w * 0.14, h * 0.17);
    } else {
      this.graphics.lineStyle(w * 0.055, DISPLAY.darkSlate);
      this.graphics.beginPath().arc(x, y + h * 0.045, w * 0.22, 0.15 * Math.PI, 0.85 * Math.PI).strokePath();
    }
  }

  private onHit(balloon: Balloon): void {
    const { x, y } = balloon.body.center;
    const { score, earned } = scoreHit(this.score, balloon.golden);
    this.score = score;
    const text = this.add.text(x, y - balloon.radius, formatNumber(earned, true), {
      fontFamily: DISPLAY.font,
      fontStyle: 'bold',
      fontSize: balloon.golden ? 28 : 23,
      color: balloon.golden ? '#fde047' : '#ffffff',
      stroke: '#14181f',
      strokeThickness: 5,
    }).setOrigin(0.5);
    this.labels.push({ text, y: text.y, born: this.elapsedMs, points: earned });
    this.ripples.push({
      x,
      y,
      radius: balloon.radius,
      color: balloon.golden ? DISPLAY.goldGlow : DISPLAY.white,
      born: this.elapsedMs,
    });
    if (!this.reducedMotion.matches) {
      const count = balloon.golden ? EFFECTS.goldenBurstParticles : EFFECTS.burstParticles;
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
        const speed = 110 + Math.random() * 140;
        this.particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 60,
          radius: balloon.golden ? 6.5 : 5,
          color: i % 2 === 0 ? balloon.color : balloon.golden ? DISPLAY.goldGlow : DISPLAY.white,
          born: this.elapsedMs,
        });
      }
    }
    audio.effect(balloon.golden ? 'golden' : 'hit');
    this.events.emit('balloon-hit', balloon);
  }

  private setBounds({ width, height }: Phaser.Structs.Size): void {
    this.physics.world.setBounds(0, 0, width, height);
  }

  private onResize = (gameSize: Phaser.Structs.Size, _baseSize: Phaser.Structs.Size, _displaySize: Phaser.Structs.Size,
    previousWidth: number, previousHeight: number): void => {
    this.setBounds(gameSize);
    if (this.mode === 'camera') camera.layout(gameSize);
    this.previousBumpers.clear();
    if (previousWidth <= 0 || previousHeight <= 0) return;
    for (const { body, radius } of this.balloons) {
      const x = body.center.x * gameSize.width / previousWidth;
      const y = body.center.y * gameSize.height / previousHeight;
      positionBody(body, gameSize.width < 2 * radius ? gameSize.width / 2 : clamp(x, radius, gameSize.width - radius), y);
    }
    if (this.suspended) this.renderRound([]);
  };

  private movePointer = ({ x, y }: Phaser.Input.Pointer): void => {
    if (this.mode === 'demo' && !this.suspended) this.pointer = { x, y };
  };

  private startPointer = (pointer: Phaser.Input.Pointer): void => {
    if (pointer.wasTouch) this.previousBumpers.clear();
    this.movePointer(pointer);
  };

  private endPointer = (pointer: Phaser.Input.Pointer): void => {
    if (pointer.wasTouch) {
      this.pointer = undefined;
      this.previousBumpers.clear();
    }
  };

  private shutdown(): void {
    this.balloons.length = this.labels.length = this.particles.length = this.ripples.length = 0;
    this.bumperBodies.clear();
    this.scale.off(Phaser.Scale.Events.RESIZE, this.onResize);
    this.input.off(Phaser.Input.Events.POINTER_MOVE, this.movePointer);
    this.input.off(Phaser.Input.Events.POINTER_DOWN, this.startPointer);
    this.input.off(Phaser.Input.Events.POINTER_UP, this.endPointer);
    this.input.off(Phaser.Input.Events.POINTER_UP_OUTSIDE, this.endPointer);
    document.removeEventListener('visibilitychange', this.onVisibility);
  }
}
