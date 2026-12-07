import { useMutation, useQuery } from '@tanstack/react-query';
import { Lock, ShieldAlert, ShieldCheck, Timer } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { Link, useOutletContext } from 'react-router';
import type { ShellContext } from '../../app/Shell';
import { api } from '../../lib/api';
import { dayLabel, hhmm, shortHash } from '../../lib/format';
import type { HandoverHead } from '../../lib/types';

interface Verify {
  ok: boolean;
  count: number;
  first_broken?: { id: number; shift: string; date: string };
}

export function History() {
  const { me } = useOutletContext<ShellContext>();
  const tz = me.workspace.timezone;
  const q = useQuery<{ handovers: HandoverHead[] }>({ queryKey: ['history'], queryFn: () => api('handovers?limit=60') });
  const verify = useMutation({ mutationFn: () => api<Verify>('handovers/verify') });

  const groups = new Map<string, HandoverHead[]>();
  for (const h of q.data?.handovers ?? []) {
    const day = dayLabel(h.window.start, tz);
    groups.set(day, [...(groups.get(day) ?? []), h]);
  }

  return (
    <div className="page">
      <div className="page-inner">
        <div className="page-head">
          <div>
            <h1>Handovers</h1>
            <p>Every signed handover, sealed with a hash that links to the one before.</p>
          </div>
          <button type="button" className="btn btn-primary" onClick={() => verify.mutate()} disabled={verify.isPending} data-testid="verify">
            <ShieldCheck size={16} aria-hidden /> {verify.isPending ? 'Checking every seal…' : 'Verify chain'}
          </button>
        </div>

        <AnimatePresence>
          {verify.data && (
            <motion.div
              className={`card verify ${verify.data.ok ? 'ok' : 'bad'}`}
              initial={{ opacity: 0, y: -6, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0 }}
              role="status"
              data-testid="verify-result"
            >
              <motion.span
                initial={{ scale: 0, rotate: -30 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 420, damping: 18 }}
                style={{ color: verify.data.ok ? 'var(--run-500)' : 'var(--stop-500)', display: 'inline-flex' }}
              >
                {verify.data.ok ? <ShieldCheck size={26} aria-hidden /> : <ShieldAlert size={26} aria-hidden />}
              </motion.span>
              <div>
                <b>{verify.data.ok ? `${verify.data.count} handovers, chain intact` : 'The chain is broken'}</b>
                <p className="muted" style={{ fontSize: 13 }}>
                  {verify.data.ok
                    ? 'Every seal was recomputed from the stored handover and matches. Nothing was changed after signing.'
                    : `First mismatch: ${verify.data.first_broken?.shift} on ${verify.data.first_broken?.date}. That handover was changed after it was signed.`}
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        {verify.isError && <div className="form-alert" role="alert">{(verify.error as Error).message}</div>}

        {q.isPending && <p className="muted">Loading…</p>}
        {[...groups.entries()].map(([day, items], gi) => (
          <section key={day} className="timeline-day" aria-label={day}>
            <h2 className="label">{day}</h2>
            {items.map((h, i) => (
              <motion.div key={h.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(gi * 2 + i, 12) * 0.03 }}>
                <Link to={`/history/${h.id}`} className="timeline-item" data-testid="history-item">
                  <span className={h.status === 'acknowledged' ? 'lock' : 'muted'} aria-label={h.status === 'acknowledged' ? 'Sealed' : 'Waiting'}>
                    {h.status === 'acknowledged' ? <Lock size={16} aria-hidden /> : <Timer size={16} aria-hidden />}
                  </span>
                  <span className="m" style={{ fontSize: 12 }}>
                    {h.shift.label} → {h.next_shift.name.toUpperCase()}
                  </span>
                  <span className="who" style={{ fontSize: 13 }}>
                    {h.from.name} → {h.to?.name ?? <span className="muted">waiting</span>}
                    <span className="muted"> · {h.entries} station{h.entries === 1 ? '' : 's'}{h.corrections ? ` · ${h.corrections} correction${h.corrections > 1 ? 's' : ''}` : ''}</span>
                  </span>
                  <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
                    {h.late && <span className="tag tag-stop">Late</span>}
                    <span className="m muted" style={{ fontSize: 12 }}>
                      {h.acknowledged_at ? `${hhmm(h.acknowledged_at, tz)} · ${shortHash(h.content_hash ?? '')}` : 'not signed'}
                    </span>
                  </span>
                </Link>
              </motion.div>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}
