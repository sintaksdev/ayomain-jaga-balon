import Phaser from 'phaser';
import { BALLOONS, DIFFICULTIES, DISPLAY, PLAY, POSE } from '../../config';
import type { Difficulty } from '../../config';
import { detectLocale } from '../../i18n';
import { bumperRadius } from '../../pose/bumpers';
import type { Bumper, BumperName } from '../../pose/bumpers';
import type { Point } from '../../pose/mapping';
import { clamp, lerp } from '../../pose/smoothing';
import { Balloon, collisionSubsteps, positionBody } from '../Balloon';
import { Spawner } from '../Spawner';

export type PlayInput = 'camera' | 'demo';

export interface PlayOptions {
  input: PlayInput;
  difficulty?: Difficulty;
}

interface HitLabel {
  text: Phaser.GameObjects.Text;
  y: number;
  born: number;
}

export class Play extends Phaser.Scene {
  private graphics!: Phaser.GameObjects.Graphics;
  private spawner!: Spawner;
  private difficulty: Difficulty = PLAY.defaultDifficulty;
  private mode: PlayInput = 'demo';
  private pointer?: Point;
  private cameraBumpers: readonly Bumper[] = [];
  private previousBumpers = new Map<BumperName, Bumper>();
  private readonly bumperBodies = new Map<BumperName, Phaser.Physics.Arcade.Body>();
  private readonly balloons: Balloon[] = [];
  private readonly labels: HitLabel[] = [];
  private readonly tones = new Set<OscillatorNode>();
  private elapsedMs = 0;
  private suspended = false;

  constructor() {
    super('Play');
  }

  create({ input, difficulty = PLAY.defaultDifficulty }: PlayOptions): void {
    this.difficulty = difficulty;
    this.setInput(input);
    this.suspended = document.hidden;
    this.elapsedMs = 0;
    this.spawner = new Spawner(difficulty);
    this.graphics = this.add.graphics();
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
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.shutdown, this);
  }

  setInput(mode: PlayInput): void {
    this.mode = mode;
    this.pointer = undefined;
    this.cameraBumpers = [];
    this.previousBumpers.clear();
  }

  setCameraBumpers(bumpers: readonly Bumper[]): void {
    this.cameraBumpers = bumpers;
  }

  setSuspended(suspended: boolean): void {
    this.suspended = suspended;
    this.cameraBumpers = [];
    this.previousBumpers.clear();
    if (suspended) this.stopTones();
  }

  update(time: number, delta: number): void {
    if (this.suspended || delta <= 0) return;
    const frameMs = Math.min(delta, PLAY.maxFrameMs);
    const bumpers = this.mode === 'camera' ? this.cameraBumpers : this.demoBumpers(frameMs / 1000);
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
          this.events.emit('balloon-missed', balloon);
        }
      }
    }
    this.previousBumpers = new Map(bumpers.map((bumper) => [bumper.name, bumper]));
    this.renderRound(bumpers);
  }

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
      if (balloon.golden) this.drawStar(x, y, radius * 0.45);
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

  private drawStar(x: number, y: number, radius: number): void {
    const points = Array.from({ length: 10 }, (_, index) => {
      const angle = index * Math.PI / 5 - Math.PI / 2;
      const length = index % 2 === 0 ? radius : radius * 0.45;
      return { x: x + length * Math.cos(angle), y: y + length * Math.sin(angle) };
    });
    this.graphics.fillStyle(DISPLAY.darkSlate).fillPoints(points, true);
  }

  private onHit(balloon: Balloon): void {
    const { x, y } = balloon.body.center;
    const points = new Intl.NumberFormat(detectLocale(), { signDisplay: 'always' }).format(BALLOONS.basePoints);
    const text = this.add.text(x, y - balloon.radius, points, {
      fontFamily: DISPLAY.font,
      fontStyle: 'bold',
      fontSize: 22,
      color: '#ffffff',
      stroke: '#14181f',
      strokeThickness: 4,
    }).setOrigin(0.5);
    this.labels.push({ text, y: text.y, born: this.elapsedMs });
    this.playBoing();
    this.events.emit('balloon-hit', balloon);
  }

  private playBoing(): void {
    if (!(this.sound instanceof Phaser.Sound.WebAudioSoundManager)) return;
    const { context, destination, mute } = this.sound;
    if (mute || context.state !== 'running') return;
    const tone = context.createOscillator();
    const gain = context.createGain();
    const start = context.currentTime;
    const end = start + PLAY.hitSfxSeconds;
    tone.type = 'sine';
    tone.frequency.setValueAtTime(280, start);
    tone.frequency.exponentialRampToValueAtTime(540, end);
    gain.gain.setValueAtTime(0.14, start);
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
    this.previousBumpers.clear();
    if (previousWidth <= 0 || previousHeight <= 0) return;
    for (const { body, radius } of this.balloons) {
      const x = body.center.x * gameSize.width / previousWidth;
      const y = body.center.y * gameSize.height / previousHeight;
      positionBody(body, gameSize.width < 2 * radius ? gameSize.width / 2 : clamp(x, radius, gameSize.width - radius), y);
    }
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
  }
}
