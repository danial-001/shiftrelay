import type { ReactNode } from 'react';
import { carriedLabel } from '../lib/severity';
import type { IssueKind, Severity } from '../lib/types';

export const SEV_WORD: Record<Severity, string> = { stop: 'Stop', warn: 'Warn', note: 'Note' };
export const KIND_WORD: Record<IssueKind, string> = { fault: 'Fault', quality: 'Quality hold', parts: 'Parts', safety: 'Safety' };

export function SeverityBadge({ severity }: { severity: Severity }) {
  return (
    <span className={`tag tag-dot tag-${severity}`} data-testid="severity">
      {SEV_WORD[severity]}
    </span>
  );
}

/** "Carried 2×" / "Stuck 4×". Nothing for a new action; "Done" for a finished one. */
export function CarriedTag({ n, done = false, showNew = false }: { n: number; done?: boolean; showNew?: boolean }) {
  if (done) return <span className="tag tag-done">Done</span>;
  if (n <= 0) return showNew ? <span className="tag tag-new">New</span> : null;
  return (
    <span className="tag tag-carried" title={`Handed over open ${n} time${n === 1 ? '' : 's'} in a row`}>
      {carriedLabel(n)}
    </span>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="kbd">{children}</kbd>;
}

export function SevDot({ severity }: { severity: Severity }) {
  return <span className={`dot dot-${severity}`} aria-hidden="true" />;
}

/** Severity as a CSS colour variable, for the coloured edge on cards. */
export const sevColor = (s: Severity) => `var(--${s}-500)`;
