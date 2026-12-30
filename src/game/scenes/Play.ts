import Phaser from 'phaser';
import { DIFFICULTIES, DISPLAY, PLAY, POSE, roundDifficulty } from '../../config';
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
import { Balloon, collisionSubsteps, positionBody } from '../Balloon';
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
  private readonly balloons: Balloon[] = [];
  private readonly labels: HitLabel[] = [];
  private readonly tones = new Set<OscillatorNode>();
  private elapsedMs = 0;
  private challengeMs = 0;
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
    this.elapsedMs = this.challengeMs = 0;
    this.spawner = new Spawner(this.difficulty);
    this.score = startingScore(mode, this.difficulty);
    this.graphics = this.add.graphics();
    this.hud = new Hud(this, () => this.requestPause('manual'));
    this.updateHud();
    this.setBounds(this.scale.gameSize);
    this.physics.world.setBoundsCollision(true, true, true, false);
    for (const name of POSE.keypoints) {
      const body = this.physics.add.body(0, 0);
      body.moves = false;
      body.setAllowGravity(false).setImmovable(true);
      body.enable = false;
      this.bumperBodies.set(name, body);
    }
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
      camera.setSuspended(false);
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
    if (this.mode === 'camera' && this.lostTimer.update(bumpers.length, delta)) {
      this.requestPause('lost');
      return;
    }
    if (this.mode === 'camera' && bumpers.length < POSE.minVisibleBumpers) {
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
        if (balloon.finishStep(overlaps, this.elapsedMs)) this.onHit(balloon);
        if (balloon.body.top > height) {
          balloon.body.destroy();
          this.balloons.splice(i, 1);
          this.score = scoreMiss(this.score);
          this.playTone('miss');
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
    camera.update(this.game.loop.rawDelta, this.scale.gameSize);
    const { sample, fit } = camera;
    if (fit !== this.poseFit) {
      this.pose.reset();
      this.previousBumpers.clear();
      this.poseFit = fit;
      this.poseSample = undefined;
    }
    if (sample && fit && sample !== this.poseSample) {
      this.poseSample = sample;
      this.pose.update(mappedPose(sample.keypoints, fit), this.scale.height, DIFFICULTIES[this.difficulty].bumperScale,
        sample.capturedAt, now);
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
    this.stopTones();
    camera.setSuspended(reason !== 'lost');
    const data: PauseOptions = {
      reason,
      resume: () => {
        if (this.mode === 'camera' && !camera.active) this.setInput('demo');
        camera.setSuspended(false);
        this.resetPose();
        this.previousBumpers.clear();
        this.suspended = false;
        this.hud.setPaused(false);
        this.updateHud();
        if (this.sound instanceof Phaser.Sound.WebAudioSoundManager && this.sound.context.state === 'suspended') {
          void this.sound.context.resume().catch(() => undefined);
        }
        this.scene.resume();
      },
      quit: () => {
        if (this.roundMode === 'zen') saveBestScore(this.roundMode, this.difficulty, this.score.points);
        camera.stop();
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
      radius: bumperRadius(name, 0, DIFFICULTIES[this.difficulty].bumperScale),
      vx: clamp((this.pointer.x - from.x) / seconds, -limit, limit),
      vy: clamp((this.pointer.y - from.y) / seconds, -limit, limit),
    }];
  }

  private renderRound(bumpers: readonly Bumper[]): void {
    this.graphics.clear();
    for (const { x, y, radius } of bumpers) {
      this.graphics.fillStyle(DISPLAY.bumperColor, 0.3).fillCircle(x, y, radius);
      this.graphics.lineStyle(5, DISPLAY.bumperColor, 0.3).strokeCircle(x, y, radius + 3);
      this.graphics.lineStyle(2, DISPLAY.white, 0.9).strokeCircle(x, y, radius);
    }
    for (const balloon of this.balloons) {
      const { x, y } = balloon.body.center;
      const { radius } = balloon;
      const progress = (this.elapsedMs - balloon.lastHitMs) / PLAY.hitAnimationMs;
      const squash = progress < 1 ? Math.sin(progress * 2 * Math.PI) * (1 - progress) * 0.17 : 0;
      this.graphics.fillStyle(balloon.color).fillEllipse(x, y, 2 * radius * (1 + squash), 2 * radius * (1 - squash));
      this.graphics.lineStyle(2, DISPLAY.white, 0.9).strokeEllipse(x, y, 2 * radius * (1 + squash), 2 * radius * (1 - squash));
      const knot = y + radius * (1 - squash);
      this.graphics.fillTriangle(x, knot - 4, x + 6, knot + 7, x - 6, knot + 7);
      if (balloon.golden) {
        this.drawStar(x, y, radius * 0.45, DISPLAY.darkSlate);
        if (!this.reducedMotion.matches) {
          const glint = (1 + Math.sin(this.elapsedMs / 150)) * 3;
          this.drawStar(x + radius * 0.92, y - radius * 0.76, 4 + glint, DISPLAY.deepBlue);
          this.drawStar(x - radius * 0.92, y + radius * 0.76, 7 - glint, DISPLAY.white);
        }
      }
    }
    for (let index = this.labels.length - 1; index >= 0; index--) {
      const label = this.labels[index];
      const age = (this.elapsedMs - label.born) / (2 * PLAY.hitAnimationMs);
      if (age >= 1) {
        label.text.destroy();
        this.labels.splice(index, 1);
      } else {
        label.text.setY(label.y - 26 * age).setAlpha(1 - age);
      }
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

  private onHit(balloon: Balloon): void {
    const { x, y } = balloon.body.center;
    const { score, earned } = scoreHit(this.score, balloon.golden);
    this.score = score;
    const text = this.add.text(x, y - balloon.radius, formatNumber(earned, true), {
      fontFamily: DISPLAY.font,
      fontStyle: 'bold',
      fontSize: 22,
      color: '#ffffff',
      stroke: '#14181f',
      strokeThickness: 4,
    }).setOrigin(0.5);
    this.labels.push({ text, y: text.y, born: this.elapsedMs, points: earned });
    this.playTone('hit');
    this.events.emit('balloon-hit', balloon);
  }

  private playTone(kind: 'hit' | 'miss'): void {
    if (!(this.sound instanceof Phaser.Sound.WebAudioSoundManager)) return;
    const { context, destination, mute } = this.sound;
    if (mute || context.state !== 'running') return;
    const tone = context.createOscillator();
    const gain = context.createGain();
    const start = context.currentTime;
    const hit = kind === 'hit';
    const end = start + (hit ? PLAY.hitSfxSeconds : PLAY.missSfxSeconds);
    tone.type = 'sine';
    tone.frequency.setValueAtTime(hit ? 280 : 310, start);
    tone.frequency.exponentialRampToValueAtTime(hit ? 540 : 220, end);
    gain.gain.setValueAtTime(hit ? 0.14 : 0.08, start);
    gain.gain.exponentialRampToValueAtTime(0.001, end);
    tone.connect(gain).connect(destination);
    this.tones.add(tone);
    tone.onended = () => {
      this.tones.delete(tone);
      tone.disconnect();
      gain.disconnect();
    };
    tone.start(start);
    tone.stop(end);
  }

  private stopTones(): void {
    for (const tone of this.tones) tone.stop();
    this.tones.clear();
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
    this.stopTones();
    this.balloons.length = this.labels.length = 0;
    this.bumperBodies.clear();
    this.scale.off(Phaser.Scale.Events.RESIZE, this.onResize);
    this.input.off(Phaser.Input.Events.POINTER_MOVE, this.movePointer);
    this.input.off(Phaser.Input.Events.POINTER_DOWN, this.startPointer);
    this.input.off(Phaser.Input.Events.POINTER_UP, this.endPointer);
    this.input.off(Phaser.Input.Events.POINTER_UP_OUTSIDE, this.endPointer);
    document.removeEventListener('visibilitychange', this.onVisibility);
  }
}
