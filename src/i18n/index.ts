import { readStorage, writeStorage } from '../storage';
import en from './en.json';
import id from './id.json';

export type Locale = 'en' | 'id';

const messages: Record<Locale, Record<string, string>> = { en, id };
export const localeEvents = new EventTarget();

export function detectLocale(): Locale {
  const saved = readStorage('locale');
  if (saved === 'en' || saved === 'id') return saved;
  return globalThis.navigator?.language.toLowerCase().startsWith('id') ? 'id' : 'en';
}

let locale = detectLocale();

export function setLocale(next: Locale): void {
  locale = next;
  writeStorage('locale', locale);
  if (typeof document !== 'undefined') document.documentElement.lang = locale;
  localeEvents.dispatchEvent(new Event('change'));
}

export function t(key: string, params?: Record<string, string | number>): string {
  const template = messages[locale][key] ?? en[key as keyof typeof en] ?? key;
  return template.replace(/\{(\w+)\}/g, (placeholder, name: string) => {
    if (!params || !Object.hasOwn(params, name)) return placeholder;
    const value = params[name];
    return typeof value === 'number' ? new Intl.NumberFormat(locale).format(value) : value;
  });
}
