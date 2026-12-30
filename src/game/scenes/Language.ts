import Phaser from 'phaser';
import { setLocale } from '../../i18n';
import { camera } from '../../pose/camera';
import { copy, handHint, illustration, languages, panel } from '../../ui/dom';
import type { MenuOptions } from './Menu';

export class Language extends Phaser.Scene {
  constructor() {
    super('Language');
  }

  create(options: MenuOptions): void {
    panel(this, 'language', (node) => {
      node.append(illustration(), copy('h1', 'language.title'));
      if (camera.active) node.append(handHint());
      node.append(languages((locale) => {
        setLocale(locale);
        this.scene.start('Menu', options);
      }));
    });
  }
}
