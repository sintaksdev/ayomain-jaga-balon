import Phaser from 'phaser';
import { getLocale, localeEvents, storedLocale, t } from '../../i18n';

export class Boot extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create(): void {
    const title = () => {
      document.documentElement.lang = getLocale();
      document.title = t('game.title');
    };
    const syncFocus = () => {
      if (document.hidden) this.game.events.emit(Phaser.Core.Events.BLUR);
      else if (document.hasFocus()) this.game.events.emit(Phaser.Core.Events.FOCUS);
    };
    title();
    localeEvents.addEventListener('change', title);
    document.addEventListener('visibilitychange', syncFocus);
    this.game.events.once(Phaser.Core.Events.DESTROY, () => {
      localeEvents.removeEventListener('change', title);
      document.removeEventListener('visibilitychange', syncFocus);
    });
    this.scene.start(storedLocale() ? 'Menu' : 'Language');
  }
}
