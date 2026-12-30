import Phaser from 'phaser';
import { camera } from '../../pose/camera';
import { action, copy, group, panel } from '../../ui/dom';
import type { RoundOptions } from './Play';

export class Permission extends Phaser.Scene {
  constructor() {
    super('Permission');
  }

  create(options: RoundOptions): void {
    let leaving = false;
    let pending = false;
    const demo = (cameraInUse = false) => {
      if (leaving) return;
      leaving = true;
      camera.stop();
      this.scene.start('Play', { ...options, input: 'demo', cameraInUse });
    };
    const start = async () => {
      if (pending || leaving) return;
      pending = true;
      refresh();
      const result = await camera.start();
      if (leaving || !this.sys.isActive()) return;
      if (result === 'ready') {
        leaving = true;
        this.scene.start('Calibration', options);
      } else {
        demo(result === 'in-use');
      }
    };
    const refresh = panel(this, 'permission', (node) => {
      const allow = action('permission.allow', () => void start(), { icon: '📷' });
      allow.disabled = pending;
      node.append(copy('h1', 'permission.title'), copy('p', 'permission.body'),
        group(allow, action('permission.skip', () => demo(), { icon: '👋' })));
    });
    this.events.once('shutdown', () => { leaving = true; });
  }
}
