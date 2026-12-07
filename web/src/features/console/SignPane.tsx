import * as Dialog from '@radix-ui/react-dialog';
import { Check, Lock } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { useState } from 'react';
import { hhmm, shortHash } from '../../lib/format';
import { isMac } from '../../lib/keys';
import { needsReadBack } from '../../lib/severity';
import type { ConsoleData, Entry } from '../../lib/types';
import { Kbd } from '../../ui/Tags';

export interface SignPaneProps {
  data: ConsoleData;
  entry: Entry | undefined;
  draft: string;
  saveState: 'idle' | 'saving' | 'saved' | 'error';
  onDraft: (text: string) => void;
  onSelect: (id: number) => void;
  onMarkRead: () => void;
  onAcknowledge: () => void;
  acknowledging: boolean;
  onCorrection: (text: string) => Promise<boolean>;
  readOnly?: boolean;
}

const FOOT = 'Example plant. Every name and number here is made up.';

export function SignPane(p: SignPaneProps) {
  const sealed = p.data.handover.status === 'acknowledged';
  return (
    <aside className="pane sign" aria-label={sealed ? 'Sealed handover' : 'Take the handover'}>
      {sealed ? <SealPanel {...p} /> : p.data.me.can_acknowledge && !p.readOnly ? <TakePanel {...p} /> : <WaitingPanel data={p.data} />}
      <div className="pane-foot">{FOOT}</div>
    </aside>
  );
}

function Handoff({ data }: { data: ConsoleData }) {
  const h = data.handover;
  const to = h.to ?? (data.me.can_acknowledge ? data.me : null);
  return (
    <div className="handoff">
      <span className="avatar">{h.from.initials}</span>
      <span>{h.from.name.split(' ')[0]}</span>
      <span className="arrow" aria-hidden />
      <span>{to ? to.name.split(' ')[0] : h.next_shift.name}</span>
      <span className="avatar alt">{to ? to.initials : '?'}</span>
    </div>
  );
}

function TakePanel({ data, entry, draft, saveState, onDraft, onSelect, onMarkRead, onAcknowledge, acknowledging }: SignPaneProps) {
  const { opened, total, unread, missing_read_back } = data.progress;
  const required = data.entries.filter((e) => needsReadBack(e.severity));
  const done = required.length - missing_read_back.length;
  const ready = unread.length === 0 && missing_read_back.length === 0;
  const pct = total + required.length ? Math.round(((opened + done) / (total + required.length)) * 100) : 0;
  const hint = unread.length
    ? `${unread.length} station${unread.length === 1 ? '' : 's'} still to read. Next: ${unread[0]}.`
    : missing_read_back.length
      ? `${missing_read_back[0]} needs a read-back.`
      : `All ${total} stations read. Ready to sign.`;
  const mustReadBack = entry ? needsReadBack(entry.severity) : false;
  const h = data.handover;

  return (
    <>
      <div>
        <h2>
          Hand over {h.shift.name} → {h.next_shift.name}
        </h2>
        <p className="explain" style={{ marginTop: 6 }}>
          Read every station. For each Stop and Warn, say back what you'll do. Signing seals it.
        </p>
      </div>
      <Handoff data={data} />
      <div className="rb-list" aria-label="Read-backs">
        {required.map((e) => {
          const ok = !missing_read_back.includes(e.code);
          return (
            <button key={e.id} type="button" className={`rb-item ${ok ? 'done' : ''}`} aria-current={e.id === entry?.id} onClick={() => onSelect(e.id)}>
              <span className="chk">{ok && <Check size={14} strokeWidth={3} aria-hidden />}</span>
              <span>
                <span className="t">
                  {e.code} · {e.issue.title}
                </span>
                <span className="q">{ok ? `“${e.read_back?.text}”` : 'Not read back yet'}</span>
              </span>
            </button>
          );
        })}
      </div>
      {entry && (
        <div className="field">
          <label htmlFor="readback">
            Read-back for {entry.code} {mustReadBack ? '(needed)' : '(optional)'}
          </label>
          <textarea
            id="readback"
            className="textarea"
            rows={3}
            value={draft}
            placeholder={mustReadBack ? 'In your own words: what you own, by when, and when you stop the line.' : 'Optional.'}
            onChange={(e) => onDraft(e.target.value)}
            aria-describedby="readback-state"
            data-testid="readback"
          />
          <span id="readback-state" className="saved" aria-live="polite">
            {saveState === 'saving' && 'Saving…'}
            {saveState === 'saved' && 'Saved'}
            {saveState === 'error' && 'Not saved. Check the connection.'}
            {saveState === 'idle' && mustReadBack && draft.trim().length > 0 && draft.trim().length < 20 && 'At least 20 characters.'}
          </span>
        </div>
      )}
      {entry && (
        <button type="button" className="btn" onClick={onMarkRead} data-testid="mark-read">
          {entry.opened ? `${entry.code} read · next station` : `Mark ${entry.code} as read`}
          <Kbd>R</Kbd>
        </button>
      )}
      <div className="progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Handover progress">
        <motion.div initial={false} animate={{ width: `${pct}%` }} transition={{ type: 'spring', stiffness: 160, damping: 26 }} />
      </div>
      <div className="progress-meta">
        <span>
          Read {opened} of {total}
        </span>
        <span>
          Read back {done} of {required.length}
        </span>
      </div>
      <button type="button" className="btn btn-primary btn-lg" disabled={!ready || acknowledging} onClick={onAcknowledge} data-testid="acknowledge">
        {acknowledging ? 'Sealing…' : 'Acknowledge and seal'} <Kbd>{isMac() ? '⌘↵' : 'Ctrl ↵'}</Kbd>
      </button>
      <span className="ack-hint" aria-live="polite" data-testid="ack-hint">
        {hint}
      </span>
    </>
  );
}

function WaitingPanel({ data }: { data: ConsoleData }) {
  const tz = data.workspace.timezone;
  const h = data.handover;
  const reason = data.me.is_author
    ? `You handed this over${h.submitted_at ? ` at ${hhmm(h.submitted_at, tz)}` : ''}. The ${h.next_shift.name.toLowerCase()} shift lead reads every station and signs it.`
    : data.me.role === 'operator'
      ? 'The shift lead reads every station and signs the handover. You can read it here.'
      : 'Read-only.';
  return (
    <>
      <h2>Waiting for the next lead</h2>
      <Handoff data={data} />
      <p className="explain">{reason}</p>
      <div className="progress-meta">
        <span>{data.entries.length} stations</span>
        <span>
          Read {data.progress.opened} of {data.progress.total}
        </span>
      </div>
    </>
  );
}

function SealPanel({ data, onCorrection, entry }: SignPaneProps) {
  const tz = data.workspace.timezone;
  const seal = data.seal!;
  const h = data.handover;
  const reduce = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const stuck = data.entries
    .flatMap((e) => e.actions.map((a) => ({ e, a })))
    .filter(({ a }) => a.status === 'open')
    .sort((x, y) => y.a.carried - x.a.carried)[0];
  return (
    <>
      <motion.section
        className="plate"
        data-testid="seal-panel"
        initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 1.1, rotate: -1.5 }}
        animate={{ opacity: 1, scale: 1, rotate: 0 }}
        transition={{ duration: 0.6, ease: [0.2, 0.9, 0.3, 1.15] }}
        aria-label="Handover sealed"
      >
        <i className="rivet" />
        <i className="rivet" />
        <i className="rivet" />
        <i className="rivet" />
        <div className="plate-head">
          <span className="plate-lock">
            <Lock size={22} strokeWidth={2.2} aria-hidden />
          </span>
          <div>
            <span className="label">{data.workspace.plant}</span>
            <h2>Handover sealed</h2>
          </div>
        </div>
        <div className="plate-grid">
          <div>
            <span className="label">Shift</span>
            <div className="v">
              {h.shift.name} → {h.next_shift.name}
              <small>{h.shift.label}</small>
            </div>
          </div>
          <div>
            <span className="label">Acknowledged</span>
            <div className="v">
              {seal.by.name}
              <small>at {hhmm(seal.at, tz)}</small>
            </div>
          </div>
          <div>
            <span className="label">Handed over by</span>
            <div className="v">{h.from.name}</div>
          </div>
          <div>
            <span className="label">Still stuck</span>
            <div className="v">{stuck && stuck.a.carried >= 3 ? `${stuck.e.code} · ${stuck.a.carried} shifts` : 'Nothing'}</div>
          </div>
        </div>
        <div className="seal-hash m" data-testid="seal-hash">
          <span>seal {shortHash(seal.hash)}</span>
          {seal.chain_count >= 0 ? <span className="ok">chain ✓ {seal.chain_count} handovers</span> : <span className="bad">chain ✗ broken</span>}
        </div>
      </motion.section>
      <p className="explain">It can't be edited now, only corrected. A correction is added beside it with your name and the time.</p>
      {entry && (
        <Dialog.Root open={open} onOpenChange={setOpen}>
          <Dialog.Trigger asChild>
            <button type="button" className="btn btn-block" data-testid="add-correction">
              Add a correction to {entry.code}
            </button>
          </Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay className="overlay" />
            <Dialog.Content className="dialog">
              <form
                className="dialog-body"
                onSubmit={async (e) => {
                  e.preventDefault();
                  setBusy(true);
                  const ok = await onCorrection(text);
                  setBusy(false);
                  if (ok) {
                    setOpen(false);
                    setText('');
                  }
                }}
              >
                <Dialog.Title>Correction for {entry.code}</Dialog.Title>
                <Dialog.Description className="explain">
                  The signed handover stays exactly as it was. Your correction is added underneath, with your name and the time.
                </Dialog.Description>
                <label htmlFor="correction" className="sr-only">
                  Correction
                </label>
                <textarea
                  id="correction"
                  className="textarea"
                  autoFocus
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="What was wrong, and what is right."
                  data-testid="correction-text"
                />
                <div className="dialog-actions">
                  <Dialog.Close asChild>
                    <button type="button" className="btn">
                      Cancel
                    </button>
                  </Dialog.Close>
                  <button type="submit" className="btn btn-primary" disabled={busy || text.trim().length < 5} data-testid="save-correction">
                    {busy ? 'Adding…' : 'Add correction'}
                  </button>
                </div>
              </form>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      )}
    </>
  );
}
