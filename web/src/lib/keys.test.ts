import { describe, expect, it } from 'vitest';
import { intentFor, isTyping } from './keys';

const k = (key: string, extra: Partial<Parameters<typeof intentFor>[0]> = {}) =>
  intentFor({ key, metaKey: false, ctrlKey: false, altKey: false, typing: false, ...extra });

describe('console shortcuts', () => {
  it('maps J, K, R and arrows', () => {
    expect(k('j')).toBe('next');
    expect(k('ArrowDown')).toBe('next');
    expect(k('k')).toBe('prev');
    expect(k('ArrowUp')).toBe('prev');
    expect(k('r')).toBe('read');
    expect(k('x')).toBeNull();
  });
  it('maps ⌘K / Ctrl+K and ⌘↵ / Ctrl+Enter, even while typing', () => {
    expect(k('k', { metaKey: true })).toBe('search');
    expect(k('K', { ctrlKey: true, typing: true })).toBe('search');
    expect(k('Enter', { metaKey: true, typing: true })).toBe('acknowledge');
    expect(k('Enter', { ctrlKey: true })).toBe('acknowledge');
  });
  it('ignores letters while typing a read-back', () => {
    expect(k('j', { typing: true })).toBeNull();
    expect(k('r', { typing: true })).toBeNull();
    expect(k('Enter')).toBeNull();
  });
  it('detects typing targets', () => {
    expect(isTyping(document.createElement('textarea'))).toBe(true);
    expect(isTyping(document.createElement('input'))).toBe(true);
    expect(isTyping(document.createElement('button'))).toBe(false);
    expect(isTyping(null)).toBe(false);
  });
});
