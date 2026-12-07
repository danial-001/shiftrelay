import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Plus, Send } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { api, patch, post, put } from '../../lib/api';
import { sortEntries } from '../../lib/severity';
import type { Severity, PlantData, PlantIssue } from '../../lib/types';
import { CarriedTag, KIND_WORD, SEV_WORD, sevColor } from '../../ui/Tags';
import { useToast } from '../../ui/Toast';

const SEVS: Severity[] = ['stop', 'warn', 'note'];

export function Compose() {
  const q = useQuery<PlantData>({ queryKey: ['line'], queryFn: () => api('line') });
  if (q.isPending) return <div className="empty-state" aria-busy="true">Loading open issues…</div>;
  if (q.isError) return <div className="empty-state" role="alert">{(q.error as Error).message}</div>;
  return <ComposeView data={q.data} />;
}

function ComposeView({ data }: { data: PlantData }) {
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const issues = useMemo(
    () => sortEntries(data.issues.map((s) => ({ ...s, max_carried: Math.max(0, ...s.actions.map((a) => a.carried)) }))),
    [data.issues],
  );
  const [selected, setSelected] = useState<number | null>(issues[0]?.issue_id ?? null);
  const issue = issues.find((s) => s.issue_id === selected) ?? issues[0];
  const refresh = () => qc.invalidateQueries({ queryKey: ['line'] });

  const stop = issues.filter((s) => s.severity === 'stop').length;
  const carriedCount = issues.reduce((n, s) => n + s.actions.filter((a) => a.carried > 0).length, 0);

  const handOver = useMutation({
    mutationFn: async () => {
      const draft = await post<{ id: number }>('handovers');
      return post<{ id: number }>(`handovers/${draft.id}/submit`);
    },
    onSuccess: async (h) => {
      toast.ok(`Handed over to ${data.slot.next}. Waiting for acknowledgement.`);
      await qc.invalidateQueries();
      navigate(`/history/${h.id}`);
    },
    onError: (e) => toast.error((e as Error).message),
  });

  return (
    <>
      <section className="shiftbar" aria-label="Hand over">
        <div className="sb-status">
          <span className="pulse" aria-hidden />
          <div>
            <b>Hand over · {data.slot.label}</b>
            <span className="sub">Update each open issue, then hand over to the {data.slot.next.toLowerCase()} shift. Every change is logged.</span>
          </div>
        </div>
        <div className="sb">
          <span className="label">Open</span>
          <b>{issues.length}</b>
        </div>
        <div className="sb">
          <span className="label">Stop</span>
          <b>{stop}</b>
        </div>
        <div className="sb">
          <span className="label">Carried</span>
          <b>{carriedCount}</b>
          <span className="sub">actions</span>
        </div>
      </section>
      <div className="compose">
        <nav className="pane" aria-label="Open issues">
          <div className="pane-head">
            <h2>Open issues · {issues.length}</h2>
          </div>
          <div className="issue-list scroll">
            {issues.map((s) => (
              <button
                key={s.issue_id}
                type="button"
                className="issue-card"
                style={{ ['--sev' as string]: sevColor(s.severity) }}
                aria-current={s.issue_id === issue?.issue_id}
                onClick={() => setSelected(s.issue_id)}
              >
                <span className="top">
                  <span className="code">{s.code}</span>
                  <span className="name">{s.issue.title}</span>
                  <span className="tags">
                    <CarriedTag n={s.max_carried} />
                  </span>
                </span>
                <p>
                  {SEV_WORD[s.severity]} · {s.actions.length} open action{s.actions.length === 1 ? '' : 's'}
                </p>
              </button>
            ))}
          </div>
          <div className="compose-foot">
            <span className="hint" data-testid="compose-summary">
              Every open action needs an owner and a time.
            </span>
            <button type="button" className="btn btn-primary" disabled={handOver.isPending} onClick={() => handOver.mutate()} data-testid="hand-over">
              <Send size={15} aria-hidden /> {handOver.isPending ? 'Handing over…' : `Hand over to ${data.slot.next}`}
            </button>
          </div>
        </nav>
        <AnimatePresence mode="wait" initial={false}>
          {issue && <IssueEditor key={issue.issue_id} issue={issue} data={data} onChange={refresh} />}
        </AnimatePresence>
      </div>
    </>
  );
}

function IssueEditor({ issue, data, onChange }: { issue: PlantIssue; data: PlantData; onChange: () => void }) {
  const toast = useToast();
  const [summary, setSummary] = useState(issue.summary);
  const [ifs, setIfs] = useState(issue.if_then);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  useEffect(() => setSummary(issue.summary), [issue.summary]);

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    try {
      await fn();
      onChange();
      setSavedAt(new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }));
      if (ok) toast.ok(ok);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <motion.article
      className="pane pane-detail detail scroll"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      aria-labelledby="station-title"
    >
      <div className="dh">
        <span className="code-big">{issue.code}</span>
        <div>
          <h1 id="station-title">{issue.issue.title}</h1>
          <div className="meta">
            {KIND_WORD[issue.issue.kind]}
            {issue.issue.ref && ` · ${issue.issue.ref}`} · {issue.issue.detail}
          </div>
        </div>
        <div className="seg tags" role="group" aria-label="Severity">
          {SEVS.map((s) => (
            <button
              key={s}
              type="button"
              className={s}
              aria-pressed={issue.severity === s}
              onClick={() => void run(() => patch(`issues/${issue.issue_id}`, { severity: s }))}
            >
              {SEV_WORD[s]}
            </button>
          ))}
        </div>
      </div>

      <section className="box">
        <div className="box-head">
          <label htmlFor="summary" className="label">What the next shift needs to know</label>
          {savedAt && <span className="saved">Saved {savedAt}</span>}
        </div>
        <textarea
          id="summary"
          className="textarea"
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          onBlur={() => summary !== issue.summary && void run(() => patch(`issues/${issue.issue_id}`, { summary }))}
          data-testid="summary-input"
        />
      </section>

      <section className="box">
        <div className="box-head">
          <h2 className="label">Open actions</h2>
          <span className="hint">Owner · due · carried</span>
        </div>
        {issue.actions.map((a) => (
          <div key={a.id} className="actions-row" style={{ gridTemplateColumns: 'minmax(0,1fr) 130px 52px auto auto' }}>
            <span>{a.text}</span>
            <span className="owner">{a.owner || <span style={{ color: 'var(--stop-300)' }}>No owner</span>}</span>
            <span className="due m">{a.due || '—'}</span>
            <CarriedTag n={a.carried} />
            <button
              type="button"
              className="btn"
              style={{ height: 28, padding: '0 8px' }}
              aria-label={`Mark “${a.text}” done`}
              onClick={() => void run(() => post(`actions/${a.id}/done`), 'Action done.')}
            >
              <Check size={14} aria-hidden /> Done
            </button>
          </div>
        ))}
        <AddAction issueId={issue.issue_id} team={data.team} onAdded={onChange} />
      </section>

      <section className="box" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div className="box-head">
          <h2 className="label">If this happens, do this</h2>
          <button type="button" className="btn btn-ghost" style={{ height: 28 }} onClick={() => setIfs((x) => [...x, { if: '', then: '' }])}>
            <Plus size={14} aria-hidden /> Add
          </button>
        </div>
        {ifs.map((f, i) => (
          <div key={i} style={{ display: 'grid', gridTemplateColumns: 'auto 1fr auto 1fr', gap: 8, alignItems: 'center' }}>
            <span className="label" style={{ color: 'var(--warn-300)' }}>IF</span>
            <input className="input" style={{ height: 36 }} aria-label="If" value={f.if}
              onChange={(e) => setIfs((x) => x.map((y, j) => (j === i ? { ...y, if: e.target.value } : y)))} />
            <span className="label" style={{ color: 'var(--run-300)' }}>THEN</span>
            <input className="input" style={{ height: 36 }} aria-label="Then" value={f.then}
              onChange={(e) => setIfs((x) => x.map((y, j) => (j === i ? { ...y, then: e.target.value } : y)))} />
          </div>
        ))}
        <div>
          <button type="button" className="btn" onClick={() => void run(() => put(`issues/${issue.issue_id}/contingencies`, { items: ifs.filter((f) => f.if.trim() && f.then.trim()) }), 'Plans saved.')}>
            Save plans
          </button>
        </div>
      </section>

      <AddReading issueId={issue.issue_id} onAdded={onChange} />
    </motion.article>
  );
}

function AddAction({ issueId, team, onAdded }: { issueId: number; team: PlantData['team']; onAdded: () => void }) {
  const toast = useToast();
  const [text, setText] = useState('');
  const [owner, setOwner] = useState('');
  const [due, setDue] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const body = owner.startsWith('m:') ? { owner_id: Number(owner.slice(2)) } : { owner_label: owner };
      await post(`issues/${issueId}/actions`, { text, due, ...body });
      setText('');
      setDue('');
      onAdded();
      toast.ok('Action added.');
    } catch (err) {
      toast.error((err as Error).message);
    }
  };
  return (
    <form className="inline-form" onSubmit={submit} aria-label="Add an action">
      <input className="input" placeholder="New action…" aria-label="Action" value={text} onChange={(e) => setText(e.target.value)} data-testid="new-action" />
      <select className="select" aria-label="Owner" value={owner} onChange={(e) => setOwner(e.target.value)} data-testid="new-action-owner">
        <option value="">Owner…</option>
        {team.map((m) => (
          <option key={m.id} value={`m:${m.id}`}>{m.name}</option>
        ))}
        <option value="Maintenance on call">Maintenance on call</option>
        <option value="Tool supplier">Tool supplier</option>
        <option value="Logistics">Logistics</option>
      </select>
      <input className="input m" placeholder="08:00" aria-label="Due" value={due} onChange={(e) => setDue(e.target.value)} data-testid="new-action-due" />
      <button type="submit" className="btn" disabled={!text.trim()}>
        <Plus size={14} aria-hidden /> Add
      </button>
    </form>
  );
}

function AddReading({ issueId, onAdded }: { issueId: number; onAdded: () => void }) {
  const toast = useToast();
  const [kind, setKind] = useState('torque');
  const [value, setValue] = useState('');
  return (
    <section className="box">
      <div className="box-head">
        <h2 className="label">Add a reading</h2>
      </div>
      <form
        style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await post(`issues/${issueId}/observations`, { kind, value: Number(value) });
            setValue('');
            onAdded();
            toast.ok('Reading recorded.');
          } catch (err) {
            toast.error((err as Error).message);
          }
        }}
      >
        <select className="select" style={{ width: 200, height: 38 }} aria-label="Reading" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="torque">Torque (Nm)</option>
          <option value="stops">Stops per hour</option>
          <option value="cycle">Cycle time (s)</option>
        </select>
        <input className="input m" style={{ width: 96, height: 38 }} inputMode="decimal" aria-label="Value" value={value} onChange={(e) => setValue(e.target.value)} />
        <button type="submit" className="btn" disabled={value === ''}>Record</button>
      </form>
    </section>
  );
}
