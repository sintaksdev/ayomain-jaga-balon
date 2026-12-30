import Phaser from 'phaser';
import { AUDIO } from '../config';
import { audioEnabled } from '../storage';

type Effect = Exclude<keyof typeof AUDIO.tracks, 'music'>;

class GameAudio {
  private sound?: Phaser.Sound.BaseSoundManager;
  private music?: Phaser.Sound.BaseSound;
  private started = false;

  preload(scene: Phaser.Scene): void {
    for (const track of Object.values(AUDIO.tracks)) {
      scene.load.audio(track, `${import.meta.env.BASE_URL}assets/audio/${track}.wav`);
    }
  }

  attach(scene: Phaser.Scene): void {
    this.sound = scene.sound;
    if (scene.cache.audio.exists(AUDIO.tracks.music)) {
      this.music = this.sound.add(AUDIO.tracks.music, { loop: true, volume: AUDIO.musicVolume });
    }
    this.sound.on(Phaser.Sound.Events.UNLOCKED, this.sync);
  }

  activate(): void {
    this.started = true;
    if (this.sound instanceof Phaser.Sound.WebAudioSoundManager && this.sound.context.state === 'suspended') {
      void this.sound.context.resume().then(this.sync).catch(() => undefined);
    }
    this.sync();
  }

  effect(key: Effect): void {
    if (!this.sound || this.sound.locked || !this.started || document.hidden || !audioEnabled('sound')) return;
    const track = AUDIO.tracks[key];
    if (this.sound.game.cache.audio.exists(track)) this.sound.play(track, { volume: AUDIO.effectsVolume });
  }

  sync = (): void => {
    if (!this.sound || this.sound.locked || !this.started) return;
    if (document.hidden) {
      for (const [key, track] of Object.entries(AUDIO.tracks)) {
        if (key !== 'music') this.sound.stopByKey(track);
      }
    }
    if (!this.music) return;
    if (document.hidden || !audioEnabled('music')) {
      if (this.music.isPlaying) this.music.pause();
      return;
    }
    if (this.music.isPaused) this.music.resume();
    else if (!this.music.isPlaying) this.music.play();
  };

  destroy(): void {
    this.sound?.off(Phaser.Sound.Events.UNLOCKED, this.sync);
    this.music?.destroy();
    this.sound = this.music = undefined;
    this.started = false;
  }
}

export const audio = new GameAudio();
