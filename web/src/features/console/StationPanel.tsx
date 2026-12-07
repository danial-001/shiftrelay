import { ShieldAlert } from 'lucide-react';
import { motion } from 'motion/react';
import { hhmm } from '../../lib/format';
import type { ConsoleData, Entry } from '../../lib/types';
import { CarriedTag, KIND_WORD, SeverityBadge } from '../../ui/Tags';
import { TrendChart } from './TrendChart';

const ZONE: Record<string, string> = { T: 'Trim', C: 'Chassis', F: 'Final' };

const rise = (i: number) => ({
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  transition: { delay: 0.03 + i * 0.05, duration: 0.3, ease: [0.2, 0.7, 0.2, 1] as const },
});

export function StationPanel({ entry, data }: { entry: Entry; data: ConsoleData }) {
  const tz = data.workspace.timezone;
  const station = data.stations.find((s) => s.number === entry.station);
  const open = entry.actions.filter((a) => a.status === 'open');
  const done = entry.actions.filter((a) => a.status === 'done');
  const carriedMost = [...open].sort((a, b) => b.carried - a.carried)[0];
  const trail = carriedMost && carriedMost.carried > 0 ? carriedMost.trail : [];
  const next = data.handover.next_shift.name.toLowerCase();
  const meta = [
    station ? `${ZONE[station.zone] ?? station.zone} zone` : null,
    station?.name ? `${station.name} station` : null,
    KIND_WORD[entry.issue.kind],
    entry.issue.ref || null,
  ].filter(Boolean);

  return (
    <motion.article className="pane pane-detail detail scroll" key={entry.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.18 }} aria-labelledby="issue-title">
      <motion.header className="dh" {...rise(0)}>
        <span className="code-big">{entry.code}</span>
        <div>
          <h1 id="issue-title">{entry.issue.title}</h1>
          <div className="meta">{meta.join(' · ')}</div>
        </div>
        <div className="tags">
          <SeverityBadge severity={entry.severity} />
          <CarriedTag n={entry.max_carried} />
        </div>
      </motion.header>

      <motion.p className="summary" data-testid="summary" {...rise(1)}>
        {entry.summary}
      </motion.p>
      {entry.issue.safety && (
        <motion.div className="safety" {...rise(1)}>
          <ShieldAlert size={16} aria-hidden /> <span>{entry.issue.safety}</span>
        </motion.div>
      )}

      {entry.corrections.map((c) => (
        <motion.div key={c.id} className="correction" initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} data-testid="correction">
          <span className="label">
            Correction · {c.by} · {hhmm(c.at, tz)} · the signed text above is kept
          </span>
          <span>{c.text}</span>
        </motion.div>
      ))}

      {entry.chart && (
        <motion.div {...rise(2)}>
          <TrendChart chart={entry.chart} />
        </motion.div>
      )}

      <motion.section className="box" {...rise(3)}>
        <div className="box-head">
          <span className="label">For the {next} shift</span>
          <span className="hint">Owner · due · carried</span>
        </div>
        {open.length === 0 && <p className="hint">No open actions.</p>}
        {[...open, ...done].map((a) => (
          <div key={a.id} className={`actions-row ${a.status === 'done' ? 'done' : ''}`} data-testid="action-row">
            <span className="text">{a.text}</span>
            <span className="owner">{a.owner}</span>
            <span className="due m">{a.due}</span>
            <CarriedTag n={a.carried} done={a.status === 'done'} showNew />
          </div>
        ))}
      </motion.section>

      {(trail.length > 1 || entry.if_then.length > 0) && (
        <motion.div className="two" {...rise(4)}>
          {trail.length > 1 && carriedMost ? (
            <section className="box" aria-label="Carried across shifts">
              <div className="box-head">
                <span className="label">
                  Why it says {carriedMost.carried >= 3 ? 'stuck' : 'carried'} {carriedMost.carried}×
                </span>
              </div>
              <div className="trail">
                {trail.slice(-6).map((t, i, all) => (
                  <motion.div
                    key={`${t.label}-${t.n}`}
                    className={`trail-step ${t.n === 0 ? 'raised' : 'carry'} ${i === all.length - 1 ? 'now' : ''}`}
                    title={t.note}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.3 + i * 0.07, duration: 0.26 }}
                  >
                    <i />
                    <span className="m">{t.label}</span>
                  </motion.div>
                ))}
              </div>
              <p className="trail-note">
                <b>{carriedMost.text}.</b> {trail[trail.length - 1]?.note}
              </p>
            </section>
          ) : (
            <span />
          )}
          {entry.if_then.length > 0 && (
            <section className="box">
              <div className="box-head">
                <span className="label">If this happens, do this</span>
              </div>
              <div className="ifthen">
                {entry.if_then.map((f) => (
                  <IfThen key={f.if} when={f.if} then={f.then} />
                ))}
              </div>
            </section>
          )}
        </motion.div>
      )}
    </motion.article>
  );
}

function IfThen({ when, then }: { when: string; then: string }) {
  return (
    <>
      <span className="if">IF</span>
      <span>{when}</span>
      <span className="then">THEN</span>
      <span>{then}</span>
    </>
  );
}
