import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DISPLAY, PLAIN } from '../src/ui/fonts';

const filesIn = (folder: string): string[] =>
  readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    return statSync(path).isDirectory() ? filesIn(path) : /\.(ts|css|html)$/.test(name) ? [path] : [];
  });
const page = readFileSync('index.html', 'utf8');
const files = ['index.html', ...filesIn('src')].map((path) => ({ path, text: readFileSync(path, 'utf8') }));

/** The lists of fonts in a text: `font-family: a, b;`, `font-family="a, b"`, `font: 700 1em/1 a, b;` and the variables of the page. */
function families(text: string): string[] {
  // The stand-ins are declared with the names of the fonts of the device. That is the one right place for these names.
  const rest = text.replace(/@font-face\s*\{[^}]*\}/g, '');
  return [
    ...[...rest.matchAll(/font-family\s*[:=]\s*("[^"]*"|[^;}\n]+)/g)].map((m) => m[1]!),
    ...[...rest.matchAll(/(?<![-\w])font\s*:\s*([^;}\n]*[\d.](?:px|r?em)[^;}\n]*)/g)].map((m) => m[1]!),
  ];
}

describe('fonts', () => {
  it('uses only the two fonts of the game', () => {
    const wrong = files.flatMap(({ path, text }) => families(text).filter((list) => !/^(inherit|var\(--(display|plain)\)|"?(Fraunces|'?Plus Jakarta Sans))/.test(list.trim())).map((list) => `${path}: ${list}`));
    expect(wrong).toEqual([]);
  });

  it('names no font of a device outside the stand-ins', () => {
    const names = /system-ui|Segoe|Georgia|Consolas|Menlo|Helvetica|Times New Roman|\bArial\b|Roboto|ui-(serif|sans-serif|monospace|rounded)|\bmonospace\b/;
    const wrong = files.filter(({ text }) => names.test(text.replace(/@font-face\s*\{[^}]*\}/g, ''))).map((f) => f.path);
    expect(wrong).toEqual([]);
  });

  it('ends every list with a stand-in of the same size', () => {
    expect(DISPLAY).toMatch(/^Fraunces, 'Fraunces stand-in', serif$/);
    expect(PLAIN).toMatch(/^'Plus Jakarta Sans', 'Jakarta stand-in', sans-serif$/);
    expect(page).toContain(`--display: ${DISPLAY};`);
    expect(page).toContain(`--plain: ${PLAIN};`);
  });

  it('has the files, asks for the two main ones first and shows text while they load', () => {
    const asked = [...page.matchAll(/url\('\/(src\/ui\/fonts\/[^']+)'\)/g)].map((m) => m[1]!);
    expect(asked).toHaveLength(3);
    for (const file of asked) expect(readFileSync(file).subarray(0, 4).toString('latin1'), file).toBe('wOF2');
    expect(asked.reduce((sum, file) => sum + statSync(file).size, 0)).toBeLessThan(150_000);
    const early = [...page.matchAll(/rel="preload" href="\/([^"]+)" as="font" type="font\/woff2" crossorigin/g)].map((m) => m[1]);
    expect(early).toEqual(asked.filter((file) => !file.includes('italic')));
    expect(page.match(/src: url\(/g)).toHaveLength(page.match(/font-display: swap/g)!.length);
  });

  it('comes with the licences', () => {
    for (const [file, owner] of [['OFL-Fraunces.txt', 'The Fraunces Project Authors'], ['OFL-PlusJakartaSans.txt', 'The Plus Jakarta Sans Project Authors']] as const) {
      const text = readFileSync(`public/fonts/${file}`, 'utf8');
      expect(text).toContain(owner);
      expect(text).toContain('SIL OPEN FONT LICENSE Version 1.1');
      expect(text).toContain('THE FONT SOFTWARE IS PROVIDED "AS IS"');
    }
  });
});
