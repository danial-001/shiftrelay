import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain ESM script without types
import { tokensCss } from '../../../scripts/gen-tokens.mjs';

const root = resolve(__dirname, '../../..');
const tokens = JSON.parse(readFileSync(join(root, 'docs/brand/tokens.json'), 'utf8')) as {
  color: Record<string, { value: string }>;
  'contrast-pairs': [string, string, number][];
};

function luminance(hex: string): number {
  const n = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16) / 255).map((c) =>
    c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
  ) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}

describe('design tokens', () => {
  it('tokens.css is generated from tokens.json and up to date', () => {
    const css = readFileSync(join(root, 'web/src/styles/tokens.css'), 'utf8');
    expect(css).toBe(tokensCss(tokens));
  });

  it.each(tokens['contrast-pairs'])('%s on %s meets %s:1', (fg, bg, min) => {
    const ratio = contrast(tokens.color[fg]!.value, tokens.color[bg]!.value);
    expect(ratio).toBeGreaterThanOrEqual(min);
  });

  it('severity text issues readable on its 14% tint', () => {
    const mix = (fg: string, bg: string, p: number) => {
      const c = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
      return '#' + [0, 1, 2].map((i) => Math.round(c(fg, i) * p + c(bg, i) * (1 - p)).toString(16).padStart(2, '0')).join('');
    };
    for (const sev of ['stop', 'warn', 'note', 'run', 'carried']) {
      const tint = mix(tokens.color[`${sev}-500`]!.value, tokens.color['bg-2']!.value, 0.14);
      expect(contrast(tokens.color[`${sev}-300`]!.value, tint)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('components use tokens, never raw hex colours', () => {
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (p.endsWith('.tsx') && /#[0-9a-fA-F]{3,8}\b/.test(readFileSync(p, 'utf8'))) offenders.push(p);
      }
    };
    walk(join(root, 'web/src'));
    expect(offenders).toEqual([]);
  });
});
