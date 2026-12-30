import { readStorage, writeStorage } from '../storage';
import en from './en.json';
import id from './id.json';

export type Locale = 'en' | 'id';

const messages: Record<Locale, Record<string, string>> = { en, id };
const languageNames: Record<string, string | undefined> = {
  'language.en': new Intl.DisplayNames('en', { type: 'language' }).of('en'),
  'language.id': new Intl.DisplayNames('id', { type: 'region' }).of('ID'),
};
export const localeEvents = new EventTarget();

export function storedLocale(): Locale | undefined {
  const saved = readStorage('locale');
  return saved === 'en' || saved === 'id' ? saved : undefined;
}

export function detectLocale(): Locale {
  const saved = storedLocale();
  if (saved) return saved;
  return globalThis.navigator?.language.toLowerCase().startsWith('id') ? 'id' : 'en';
}

let locale = detectLocale();

export function getLocale(): Locale {
  return locale;
}

const numbers = {
  en: new Intl.NumberFormat('en'),
  id: new Intl.NumberFormat('id'),
};
const signedPoints = {
  en: new Intl.NumberFormat('en', { signDisplay: 'always' }),
  id: new Intl.NumberFormat('id', { signDisplay: 'always' }),
};

export function formatNumber(value: number, signed = false): string {
  return (signed ? signedPoints : numbers)[locale].format(value);
}

export function setLocale(next: Locale): void {
  locale = next;
  writeStorage('locale', locale);
  if (typeof document !== 'undefined') document.documentElement.lang = locale;
  localeEvents.dispatchEvent(new Event('change'));
}

export function t(key: string, params?: Record<string, string | number>): string {
  const dictionary = messages[locale];
  const template = Object.hasOwn(dictionary, key) ? dictionary[key]
    : Object.hasOwn(languageNames, key) ? languageNames[key] ?? key : key;
  return template.replace(/\{(\w+)\}/g, (placeholder, name: string) => {
    if (!params || !Object.hasOwn(params, name)) return placeholder;
    const value = params[name];
    return typeof value === 'number' ? formatNumber(value) : value;
  });
}
