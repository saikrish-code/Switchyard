import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';

// The palette lives in index.css. This test reads it, so a colour edit that breaks WCAG AA fails here
// instead of shipping: AA needs 4.5:1 for text and 3:1 for the outline of a control.

// Vitest runs from the client folder, and the stylesheet must be read as written: importing it would
// run it through Tailwind, which rewrites the variables.
const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');

function readTheme(selector) {
  const block = css.match(new RegExp(`${selector.replace('.', '\\.')}\\s*\\{([^}]*)\\}`))[1];
  return Object.fromEntries(
    [...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})\s*;/gi)].map((m) => [m[1], m[2]]),
  );
}

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const channel = (v) => {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const luminance = ([r, g, b]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const blend = (fg, bg, alpha) => fg.map((v, i) => Math.round(v * alpha + bg[i] * (1 - alpha)));

const THEMES = { dark: readTheme('.dark'), light: readTheme(':root') };
const WHITE = [255, 255, 255];

describe.each(Object.entries(THEMES))('%s theme', (_name, t) => {
  const c = (name) => rgb(t[name]);
  const surfaces = ['bg', 'surface', 'raised'];

  it('defines every token', () => {
    for (const name of [
      'bg',
      'surface',
      'raised',
      'border',
      'border-strong',
      'text',
      'muted',
      'primary',
      'primary-solid',
      'primary-hover',
      'accent',
      'on',
      'on-fg',
      'partial',
      'partial-fg',
      'off',
      'off-fg',
      'stale',
      'stale-fg',
    ]) {
      expect(t[name], name).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it.each(surfaces)('text, muted and accent read at 4.5:1 on %s', (surface) => {
    for (const ink of ['text', 'muted', 'accent']) {
      expect(contrast(c(ink), c(surface)), `${ink} on ${surface}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('white text on a filled primary button reads at 4.5:1, including on hover', () => {
    expect(contrast(WHITE, c('primary-solid'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(WHITE, c('primary-hover'))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(['on', 'partial', 'off', 'stale'])(
    'the %s pill text reads at 4.5:1 on its tinted background',
    (status) => {
      for (const surface of ['bg', 'surface']) {
        const tint = blend(c(status), c(surface), 0.15);
        expect(contrast(c(`${status}-fg`), tint), `${status} on ${surface}`).toBeGreaterThanOrEqual(
          4.5,
        );
      }
    },
  );

  it('control outlines and the focus ring show at 3:1 against the surfaces they sit on', () => {
    for (const surface of surfaces) {
      expect(
        contrast(c('border-strong'), c(surface)),
        `border-strong on ${surface}`,
      ).toBeGreaterThanOrEqual(3);
      expect(contrast(c('primary'), c(surface)), `primary on ${surface}`).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('the specified dark palette', () => {
  it.each([
    ['bg', '#0b1120'],
    ['surface', '#111827'],
    ['border', '#1f2937'],
    ['text', '#e5e7eb'],
    ['muted', '#94a3b8'],
    ['primary', '#6366f1'],
    ['on', '#22c55e'],
    ['partial', '#f59e0b'],
    ['off', '#ef4444'],
    ['stale', '#64748b'],
  ])('%s is %s', (name, value) => {
    expect(THEMES.dark[name].toLowerCase()).toBe(value);
  });
});
