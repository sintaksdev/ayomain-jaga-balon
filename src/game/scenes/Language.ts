import Phaser from 'phaser';
import { setLocale } from '../../i18n';
import { copy, languages, panel } from '../../ui/dom';

export class Language extends Phaser.Scene {
  constructor() {
    super('Language');
  }

  create(): void {
    panel(this, 'language', (node) => node.append(
      copy('h1', 'language.title'),
      languages((locale) => {
        setLocale(locale);
        this.scene.start('Menu');
      }),
    ));
  }
}
