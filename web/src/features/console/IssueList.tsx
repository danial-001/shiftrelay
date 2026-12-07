import { Check } from 'lucide-react';
import { motion } from 'motion/react';
import type { Entry } from '../../lib/types';
import { CarriedTag, SeverityBadge, sevColor } from '../../ui/Tags';

/** The stations in this handover, most urgent first. */
export function IssueList({
  ordered,
  selectedId,
  onSelect,
}: {
  ordered: Entry[];
  selectedId: number | null;
  onSelect: (id: number) => void;
}) {
  return (
    <nav className="pane pane-list" aria-label="Stations in this handover">
      <div className="pane-head">
        <h2>Open at handover · {ordered.length}</h2>
        <span className="hint">Stop first, then longest carried</span>
      </div>
      <div className="issue-list scroll">
        {ordered.map((e, i) => (
          <motion.button
            key={e.id}
            type="button"
            className="issue-card"
            style={{ ['--sev' as string]: sevColor(e.severity) }}
            aria-current={e.id === selectedId}
            onClick={() => onSelect(e.id)}
            initial={{ opacity: 0, x: -8 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: Math.min(i, 12) * 0.04, duration: 0.28, ease: [0.2, 0.7, 0.2, 1] }}
            data-testid={`station-${e.code}`}
          >
            <span className="top">
              <span className="code">{e.code}</span>
              <span className="name">{e.issue.title}</span>
              <span className="tags">
                <SeverityBadge severity={e.severity} />
                <CarriedTag n={e.max_carried} />
              </span>
            </span>
            <p>
              {e.issue.detail}
              {e.issue.subline && ` · ${e.issue.subline}`}
            </p>
            {e.opened && <Check className="read" size={14} strokeWidth={2.6} aria-label="read" />}
          </motion.button>
        ))}
      </div>
    </nav>
  );
}
