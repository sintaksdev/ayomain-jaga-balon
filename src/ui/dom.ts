import type Phaser from 'phaser';
import { audio } from '../game/Audio';
import { getLocale, localeEvents, t } from '../i18n';
import type { Locale } from '../i18n';
import { audioEnabled, toggleAudio } from '../storage';

type Params = Parameters<typeof t>[1];
type TextTag = 'h1' | 'h2' | 'p' | 'span' | 'summary';

export function copy(tag: TextTag, key: string, params?: Params): HTMLElement {
  const node = document.createElement(tag);
  node.textContent = t(key, params);
  return node;
}

interface ActionOptions {
  icon?: string;
  iconOnly?: boolean;
  pressed?: boolean;
  params?: Params;
}

export function action(key: string, run: () => void, { icon, iconOnly, pressed, params }: ActionOptions = {}): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.control = key;
  const label = t(key, params);
  button.textContent = iconOnly ? icon ?? '' : icon ? `${icon} ${label}` : label;
  if (iconOnly) button.setAttribute('aria-label', label);
  if (pressed !== undefined) button.setAttribute('aria-pressed', String(pressed));
  button.addEventListener('click', () => {
    run();
    audio.effect('select');
  });
  return button;
}

export function group(...children: HTMLElement[]): HTMLDivElement {
  const element = document.createElement('div');
  element.className = 'actions';
  element.append(...children);
  return element;
}

export function languages(choose: (locale: Locale) => void): HTMLElement {
  const nodes = group(
    action('language.en', () => choose('en'), { icon: '🇬🇧', pressed: getLocale() === 'en' }),
    action('language.id', () => choose('id'), { icon: '🇮🇩', pressed: getLocale() === 'id' }),
  );
  nodes.setAttribute('role', 'group');
  nodes.setAttribute('aria-label', t('settings.language'));
  return nodes;
}

export function illustration(): HTMLImageElement {
  const image = document.createElement('img');
  image.className = 'balloon-illustration';
  image.src = `${import.meta.env.BASE_URL}assets/illustrations/balloon-crew.svg`;
  image.alt = '';
  image.setAttribute('aria-hidden', 'true');
  image.draggable = false;
  return image;
}

export function handHint(): HTMLElement {
  const hint = copy('p', 'hand.hint');
  hint.className = 'hand-hint';
  return hint;
}

export function audioSettings(refresh: () => void): HTMLElement {
  const disclosure = document.createElement('details');
  disclosure.id = 'audio-settings';
  const toggles = (['sound', 'music'] as const).map((key) => action(`settings.${key}`, () => {
    toggleAudio(key);
    audio.sync();
    refresh();
  }, { icon: key === 'sound' ? '🔊' : '♫', pressed: audioEnabled(key) }));
  disclosure.append(copy('summary', 'menu.settings'), group(...toggles));
  return disclosure;
}

export function uiRegion(scene: Phaser.Scene, kind: string, className: string): HTMLElement {
  const node = document.createElement('section');
  node.dataset.scene = kind;
  node.className = className;
  document.querySelector('#ui')!.append(node);
  scene.events.once('shutdown', () => node.remove());
  return node;
}

export function onLocale(scene: Phaser.Scene, refresh: () => void): void {
  localeEvents.addEventListener('change', refresh);
  scene.events.once('shutdown', () => localeEvents.removeEventListener('change', refresh));
}

function externalLink(key: string, href: string): HTMLAnchorElement {
  const link = document.createElement('a');
  link.className = 'about-link';
  link.href = href;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = t(key);
  return link;
}

export function openAbout(scene: Phaser.Scene, trigger?: HTMLElement): void {
  if (document.querySelector('[data-scene="about"]')) return;
  const layer = document.createElement('section');
  layer.dataset.scene = 'about';
  layer.className = 'panel-layer about-layer';
  layer.setAttribute('role', 'dialog');
  layer.setAttribute('aria-modal', 'true');
  layer.setAttribute('aria-labelledby', 'about-title');
  const card = document.createElement('div');
  card.className = 'panel about-panel';
  layer.append(card);

  const close = () => {
    localeEvents.removeEventListener('change', render);
    window.removeEventListener('keydown', onKey);
    layer.remove();
    trigger?.focus();
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape') close();
  };
  const render = () => {
    card.replaceChildren();
    const title = copy('h2', 'about.title');
    title.id = 'about-title';
    const links = document.createElement('div');
    links.className = 'about-links';
    links.append(
      externalLink('about.website', 'https://sintaks.dev/'),
      externalLink('about.repo', 'https://github.com/sintaksdev/ayomain-jaga-balon'),
    );
    const closeBtn = action('about.close', close);
    card.append(title, copy('p', 'about.creator'), links, group(closeBtn));
    closeBtn.focus();
  };

  layer.addEventListener('click', (event) => {
    if (event.target === layer) close();
  });
  window.addEventListener('keydown', onKey);
  localeEvents.addEventListener('change', render);
  scene.events.once('shutdown', () => {
    localeEvents.removeEventListener('change', render);
    window.removeEventListener('keydown', onKey);
    layer.remove();
  });
  document.querySelector('#ui')!.append(layer);
  render();
}

export function panel(scene: Phaser.Scene, kind: string, render: (node: HTMLElement) => void): () => void {
  const layer = uiRegion(scene, kind, 'panel-layer');
  const card = document.createElement('div');
  card.className = 'panel';
  layer.append(card);
  const refresh = () => {
    const active = document.activeElement;
    const focused = active instanceof HTMLButtonElement && card.contains(active) ? active.dataset.control : undefined;
    const open = new Set(Array.from(card.querySelectorAll('details[open]'), (detail) => detail.id));
    card.replaceChildren();
    render(card);
    for (const detail of card.querySelectorAll('details')) detail.open = open.has(detail.id);
    if (focused) Array.from(card.querySelectorAll('button')).find((button) => button.dataset.control === focused)?.focus();
  };
  onLocale(scene, refresh);
  refresh();
  return refresh;
}
