import * as Dialog from '@radix-ui/react-dialog';
import { Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Entry } from '../lib/types';
import { SevDot } from './Tags';

/** ⌘K: jump to a station by code, issue or action. */
export function CommandBar({
  open,
  onOpenChange,
  entries,
  onPick,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  entries: Entry[];
  onPick: (entryId: number) => void;
}) {
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const results = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = entries.map((e) => ({
      e,
      hay: [e.code, e.code.replace('-', ''), e.issue.title, e.issue.detail, e.issue.ref, ...e.actions.map((a) => a.text)]
        .join(' ')
        .toLowerCase(),
    }));
    return (needle ? list.filter((x) => x.hay.includes(needle)) : list).slice(0, 12).map((x) => x.e);
  }, [entries, q]);

  const pick = (e: Entry | undefined) => {
    if (!e) return;
    onPick(e.id);
    onOpenChange(false);
    setQ('');
  };

  return (
    <Dialog.Root open={open} onOpenChange={(v) => { onOpenChange(v); if (!v) setQ(''); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="dialog" aria-describedby={undefined}>
          <Dialog.Title className="sr-only">Search stations</Dialog.Title>
          <div style={{ display: 'flex', alignItems: 'center', paddingLeft: 14 }}>
            <Search size={16} className="muted" aria-hidden />
            <input
              autoFocus
              className="palette-input"
              placeholder="Station code, issue or action…"
              aria-label="Search stations, issues and actions"
              value={q}
              onChange={(ev) => { setQ(ev.target.value); setActive(0); }}
              onKeyDown={(ev) => {
                if (ev.key === 'ArrowDown') { ev.preventDefault(); setActive((a) => Math.min(a + 1, results.length - 1)); }
                if (ev.key === 'ArrowUp') { ev.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
                if (ev.key === 'Enter') { ev.preventDefault(); pick(results[active]); }
              }}
            />
          </div>
          <div className="palette-list" role="listbox" aria-label="Stations">
            {results.length === 0 && <p className="hint" style={{ padding: 12 }}>No station matches “{q}”.</p>}
            {results.map((e, i) => (
              <button
                key={e.id}
                type="button"
                role="option"
                aria-selected={i === active}
                className="palette-item"
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(e)}
              >
                <span className="code">{e.code}</span>
                <SevDot severity={e.severity} />
                <b style={{ fontWeight: 600 }}>{e.issue.title}</b>
                <span className="sub">{e.actions[0]?.text ?? e.issue.subline}</span>
              </button>
            ))}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
