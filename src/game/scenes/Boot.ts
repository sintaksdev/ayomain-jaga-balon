import Phaser from 'phaser';
import { getLocale, localeEvents, t } from '../../i18n';
import { camera } from '../../pose/camera';
import { HandNavigation } from '../../ui/HandNavigation';
import { audio } from '../Audio';

export class Boot extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  preload(): void {
    audio.preload(this);
  }

  create(): void {
    const hand = new HandNavigation();
    const cameraStep = () => camera.update(this.game.loop.rawDelta, this.scale.gameSize);
    const handStep = (_time: number, delta: number) =>
      hand.update(performance.now(), delta, this.scale.gameSize, this.game.canvas);
    const title = () => {
      document.documentElement.lang = getLocale();
      document.title = t('game.title');
    };
    const syncFocus = () => {
      camera.setSuspended(document.hidden);
      if (document.hidden) {
        hand.clear();
        audio.sync();
        this.game.events.emit(Phaser.Core.Events.BLUR);
      } else {
        if (document.hasFocus()) this.game.events.emit(Phaser.Core.Events.FOCUS);
        audio.sync();
      }
    };
    document.querySelector('main')!.style.setProperty('--sky-image',
      `url("${import.meta.env.BASE_URL}assets/illustrations/sky.svg")`);
    audio.attach(this);
    title();
    localeEvents.addEventListener('change', title);
    document.addEventListener('visibilitychange', syncFocus);
    this.game.events.on(Phaser.Core.Events.PRE_STEP, cameraStep);
    this.game.events.on(Phaser.Core.Events.POST_STEP, handStep);
    this.game.events.once(Phaser.Core.Events.DESTROY, () => {
      localeEvents.removeEventListener('change', title);
      document.removeEventListener('visibilitychange', syncFocus);
      this.game.events.off(Phaser.Core.Events.PRE_STEP, cameraStep);
      this.game.events.off(Phaser.Core.Events.POST_STEP, handStep);
      camera.stop();
      audio.destroy();
    });
    this.scene.start('Permission');
  }
}
