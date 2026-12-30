import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '../src/i18n/en.json';
import id from '../src/i18n/id.json';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('localization', () => {
  it('has identical keys in both locales', () => {
    expect(Object.keys(id).sort()).toEqual(Object.keys(en).sort());
  });

  it('prefers a valid saved language over the browser language', async () => {
    vi.stubGlobal('localStorage', { getItem: () => 'en' });
    vi.stubGlobal('navigator', { language: 'id-ID' });
    const { detectLocale, t } = await import('../src/i18n');
    expect(detectLocale()).toBe('en');
    expect(t('game.title')).toBe('Balloon Keep-Up!');
  });

  it('detects Indonesian and formats interpolated numbers for that locale', async () => {
    vi.stubGlobal('localStorage', { getItem: () => 'invalid' });
    vi.stubGlobal('navigator', { language: 'id-ID' });
    const { t } = await import('../src/i18n');
    expect(t('menu.best', { n: 1234 })).toBe('Terbaik: 1.234');
  });

  it('defaults to English and still switches when localStorage throws', async () => {
    const unavailable = () => { throw new Error('Storage blocked'); };
    vi.stubGlobal('localStorage', { getItem: unavailable, setItem: unavailable });
    vi.stubGlobal('navigator', { language: 'fr-FR' });
    const documentElement = { lang: 'en' };
    vi.stubGlobal('document', { documentElement });
    const { detectLocale, localeEvents, setLocale, t } = await import('../src/i18n');
    expect(t('menu.best', { n: 1234 })).toBe('Best: 1,234');
    const change = vi.fn();
    localeEvents.addEventListener('change', change);
    setLocale('id');
    expect(change).toHaveBeenCalledOnce();
    expect(detectLocale()).toBe('id');
    expect(documentElement.lang).toBe('id');
    expect(t('permission.allow')).toBe('Nyalakan Kamera');
  });
});
