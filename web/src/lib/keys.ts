// Console keyboard shortcuts. Pure: maps a key event to an intent so it can be unit-tested.
export type Intent = 'next' | 'prev' | 'read' | 'search' | 'acknowledge' | null;

export interface KeyLike {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey?: boolean;
  /** Typing into an input or textarea: single-letter shortcuts are off. */
  typing: boolean;
}

export function intentFor(e: KeyLike): Intent {
  const mod = e.metaKey || e.ctrlKey;
  if (mod && !e.altKey && e.key.toLowerCase() === 'k') return 'search';
  if (mod && !e.altKey && e.key === 'Enter') return 'acknowledge';
  if (mod || e.altKey || e.typing) return null;
  switch (e.key) {
    case 'j':
    case 'ArrowDown':
      return 'next';
    case 'k':
    case 'ArrowUp':
      return 'prev';
    case 'r':
      return 'read';
    default:
      return null;
  }
}

export function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

export const isMac = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
