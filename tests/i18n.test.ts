import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '../src/i18n/en.json';
import id from '../src/i18n/id.json';

function hardcodedUi(source: string): string[] {
  const file = ts.createSourceFile('source.ts', source, ts.ScriptTarget.Latest, true);
  const violations: string[] = [];
  const textual = (node: ts.Node): boolean => {
    if (ts.isStringLiteralLike(node)) return /\p{L}/u.test(node.text);
    if (ts.isTemplateExpression(node)) return textual(node.head) || node.templateSpans.some(({ expression, literal }) =>
      textual(expression) || textual(literal));
    if (ts.isTemplateLiteralToken(node)) return /\p{L}/u.test(node.text);
    if (ts.isConditionalExpression(node)) return textual(node.whenTrue) || textual(node.whenFalse);
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
      return textual(node.left) || textual(node.right);
    }
    if (ts.isParenthesizedExpression(node)) return textual(node.expression);
    return false;
  };
  const flag = (node: ts.Expression | undefined): void => {
    if (node && textual(node)) violations.push(node.getText(file));
  };
  const visit = (node: ts.Node): void => {
    if (ts.isBinaryExpression(node) && ts.isPropertyAccessExpression(node.left)
        && ['textContent', 'innerText', 'innerHTML', 'outerHTML', 'title', 'ariaLabel'].includes(node.left.name.text)) {
      flag(node.right);
    }
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const { name, expression } = node.expression;
      if (name.text === 'setText') flag(node.arguments[0]);
      if (name.text === 'text' && ts.isPropertyAccessExpression(expression) && expression.name.text === 'add') {
        flag(node.arguments[2]);
      }
      const attr = node.arguments[0];
      if (name.text === 'setAttribute' && attr && ts.isStringLiteralLike(attr)
          && ['aria-label', 'title', 'placeholder', 'alt'].includes(attr.text)) flag(node.arguments[1]);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return violations;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('localization', () => {
  it('has identical keys in both locales', () => {
    expect(Object.keys(id).sort()).toEqual(Object.keys(en).sort());
  });

  it('matches every supplied translation verbatim and keeps only the added camera and hand messages', () => {
    const spec = readFileSync(new URL('../specifications.md', import.meta.url), 'utf8');
    const strings = [...spec.matchAll(/^\| `([\w.]+)` \| (.+?) \| (.+?) \|$/gm)];
    expect(strings).toHaveLength(59);
    const additionalKeys = [
      'permission.inUse', 'play.performanceMode', 'hand.hint', 'menu.classic', 'menu.chooseMode',
      'menu.chooseDifficulty', 'menu.back', 'menu.switchToMouse', 'play.handLost', 'howto.hands',
      'menu.about', 'about.title', 'about.creator', 'about.website', 'about.repo', 'about.close',
    ];
    for (const [index, locale] of [en, id].entries()) {
      const table = Object.fromEntries(strings.map(([_, key, ...translations]) => [key, translations[index]]));
      expect(locale).toEqual({
        ...table,
        ...Object.fromEntries(additionalKeys.map((key) => [key, expect.stringMatching(/\S/)])),
      });
    }
  });

  it('does not put hardcoded user-facing text in scenes or UI components', () => {
    const example = `node.textContent = 'Play now'; node.setAttribute('aria-label', 'Title');
      this.add.text(1, 2, \`Score: \${n}\`); node.textContent = t('menu.play'); node.title = '★';`;
    expect(hardcodedUi(example)).toHaveLength(3);
    for (const folder of ['../src/game/scenes/', '../src/ui/']) {
      const base = new URL(folder, import.meta.url);
      const files = readdirSync(fileURLToPath(base), { recursive: true, encoding: 'utf8' });
      for (const name of files.filter((file) => file.endsWith('.ts'))) {
        expect(hardcodedUi(readFileSync(new URL(name, base), 'utf8')), name).toEqual([]);
      }
    }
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
