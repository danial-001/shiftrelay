import { useQuery } from '@tanstack/react-query';
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'motion/react';
import { useEffect } from 'react';
import { api } from '../../lib/api';
import type { Insights } from '../../lib/types';

function Tween({ value, suffix = '' }: { value: number; suffix?: string }) {
  const reduce = useReducedMotion();
  const mv = useMotionValue(reduce ? value : 0);
  const text = useTransform(mv, (v) => `${Math.round(v)}${suffix}`);
  useEffect(() => {
    const c = animate(mv, value, { duration: reduce ? 0 : 0.45, ease: [0.2, 0.7, 0.2, 1] });
    return () => c.stop();
  }, [mv, value, reduce]);
  return <motion.span>{text}</motion.span>;
}

const SEV_COLOR = { stop: 'var(--stop-500)', warn: 'var(--warn-500)', note: 'var(--note-500)' } as const;

export function InsightsPage() {
  const q = useQuery<Insights>({ queryKey: ['insights'], queryFn: () => api('insights') });
  if (q.isPending) return <div className="empty-state" aria-busy="true">Loading…</div>;
  if (q.isError) return <div className="empty-state" role="alert">{(q.error as Error).message}</div>;
  const d = q.data;
  const maxTimes = Math.max(1, ...d.most_carried.map((m) => m.times));
  const maxHours = Math.max(1, ...d.time_to_close.map((t) => t.hours ?? 0));
  const rbPct = d.read_back.stop_total ? Math.round((d.read_back.stop_with / d.read_back.stop_total) * 100) : 100;
  const wPct = d.read_back.warn_total ? Math.round((d.read_back.warn_with / d.read_back.warn_total) * 100) : 0;

  return (
    <div className="page">
      <div className="page-inner">
        <div className="page-head">
          <div>
            <h1>Trends</h1>
            <p>Where handovers leak on this line: what keeps getting passed on, and how fast things close.</p>
          </div>
        </div>
        <div className="grid-2" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
          {[
            ['Sealed handovers', d.sealed_count, ''],
            ['Open actions now', d.open_actions, ''],
            ['Late acknowledgements', d.late_count, ''],
            ['Median wait to sign', d.median_wait_minutes ?? 0, ' min'],
          ].map(([label, value, suffix]) => (
            <div key={label as string} className="card card-pad">
              <span className="label">{label}</span>
              <span className="stat" data-testid="stat"><Tween value={value as number} suffix={suffix as string} /></span>
            </div>
          ))}
        </div>
        <div className="grid-2">
          <section className="card card-pad" style={{ gap: 14 }}>
            <h2 className="label">Most carried actions · longest run</h2>
            {d.most_carried.map((m, i) => (
              <div key={m.action_id} className="bar-row">
                <span style={{ fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  <b className="d">{m.station}</b> {m.text}
                  {m.status === 'done' && <span className="hint"> · closed</span>}
                </span>
                <span className="m" style={{ textAlign: 'right', fontSize: 12, color: m.times >= 3 ? 'var(--carried-300)' : 'var(--warn-300)' }}>
                  {m.times >= 3 ? 'Stuck ' : ''}{m.times}×
                </span>
                <div className="bar-track">
                  <motion.div
                    className="bar-fill"
                    style={{ background: m.times >= 3 ? 'var(--carried-500)' : 'var(--warn-500)' }}
                    initial={{ width: 0 }}
                    animate={{ width: `${(m.times / maxTimes) * 100}%` }}
                    transition={{ delay: 0.1 + i * 0.06, duration: 0.5, ease: [0.2, 0.7, 0.2, 1] }}
                  />
                </div>
              </div>
            ))}
          </section>
          <section className="card card-pad" style={{ gap: 14 }}>
            <h2 className="label">Time to close an action · median by andon state</h2>
            {d.time_to_close.map((t, i) => (
              <div key={t.severity} className="bar-row">
                <span style={{ fontSize: 13 }}>{t.severity[0]!.toUpperCase() + t.severity.slice(1)} <span className="hint">· {t.count} closed</span></span>
                <span className="m" style={{ textAlign: 'right', fontSize: 12 }}>{t.hours === null ? '—' : `${t.hours} h`}</span>
                <div className="bar-track">
                  <motion.div
                    className="bar-fill"
                    style={{ background: SEV_COLOR[t.severity] }}
                    initial={{ width: 0 }}
                    animate={{ width: `${((t.hours ?? 0) / maxHours) * 100}%` }}
                    transition={{ delay: 0.1 + i * 0.06, duration: 0.5, ease: [0.2, 0.7, 0.2, 1] }}
                  />
                </div>
              </div>
            ))}
          </section>
          <section className="card card-pad" style={{ gap: 10 }}>
            <h2 className="label">Late acknowledgements · after the window</h2>
            {d.late.length === 0 && <p className="muted">None this week.</p>}
            {d.late.map((l) => (
              <div key={l.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 13, borderTop: '1px solid var(--bg-tag)', paddingTop: 8 }}>
                <span className="m">{l.label}</span>
                <span className="muted">{l.by}</span>
                <span className="tag tag-stop">+{l.minutes_late} min</span>
              </div>
            ))}
          </section>
          <section className="card card-pad" style={{ gap: 14 }}>
            <h2 className="label">Read-back completeness</h2>
            {[
              ['Stop stations', rbPct, 'var(--stop-500)'],
              ['Warn stations', wPct, 'var(--warn-500)'],
            ].map(([label, pct, color]) => (
              <div key={label as string} className="bar-row">
                <span style={{ fontSize: 13 }}>{label}</span>
                <span className="m" style={{ textAlign: 'right', fontSize: 12 }}><Tween value={pct as number} suffix="%" /></span>
                <div className="bar-track">
                  <motion.div className="bar-fill" style={{ background: color as string }} initial={{ width: 0 }}
                    animate={{ width: `${pct}%` }} transition={{ duration: 0.5, ease: [0.2, 0.7, 0.2, 1] }} />
                </div>
              </div>
            ))}
            <p className="hint">A handover can't be signed until every Stop and Warn station is read back, so both stay at 100%.</p>
          </section>
        </div>
      </div>
    </div>
  );
}
