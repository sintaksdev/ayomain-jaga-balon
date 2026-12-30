import Phaser from 'phaser';
import { storedLocale } from '../../i18n';
import { camera } from '../../pose/camera';
import { action, copy, group, handHint, illustration, panel } from '../../ui/dom';
import { audio } from '../Audio';

export class Permission extends Phaser.Scene {
  constructor() {
    super('Permission');
  }

  create(): void {
    let leaving = false;
    let pending = false;
    const continueToMenu = (cameraInUse = false) => this.scene.start(storedLocale() ? 'Menu' : 'Language', { cameraInUse });
    const demo = (cameraInUse = false) => {
      if (leaving) return;
      audio.activate();
      leaving = true;
      camera.stop();
      continueToMenu(cameraInUse);
    };
    const start = async () => {
      if (pending || leaving) return;
      audio.activate();
      pending = true;
      refresh();
      const result = await camera.start();
      if (leaving || !this.sys.isActive()) return;
      if (result === 'ready') {
        leaving = true;
        camera.show(this.scale.gameSize);
        camera.setSuspended(false);
        continueToMenu();
      } else {
        demo(result === 'in-use');
      }
    };
    const refresh = panel(this, 'permission', (node) => {
      const allow = action('permission.allow', () => void start(), { icon: '📷' });
      allow.disabled = pending;
      allow.setAttribute('aria-busy', String(pending));
      node.append(illustration(), copy('h1', 'permission.title'), copy('p', 'permission.body'), handHint(),
        group(allow, action('permission.skip', () => demo(), { icon: '👋' })));
    });
    this.events.once('shutdown', () => { leaving = true; });
  }
}
