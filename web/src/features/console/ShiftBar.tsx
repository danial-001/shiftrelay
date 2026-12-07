import { hhmm, minutesLabel } from '../../lib/format';
import { countBySeverity } from '../../lib/severity';
import type { ConsoleData } from '../../lib/types';

/** One line that says where this handover stands: who to whom, what is open, and how long is left. */
export function ShiftBar({ data, now }: { data: ConsoleData; now: Date }) {
  const tz = data.workspace.timezone;
  const h = data.handover;
  const counts = countBySeverity(data.entries);
  const carried = data.entries.filter((e) => e.max_carried > 0).length;
  const sealed = h.status === 'acknowledged';
  const end = new Date(h.window.end);
  const left = (end.getTime() - now.getTime()) / 60000;
  const toName = h.to?.name ?? (data.me.can_acknowledge ? data.me.name : `the ${h.next_shift.name.toLowerCase()} lead`);

  let due: { cls: string; label: string; text: string };
  if (sealed) due = { cls: 'done', label: `Sealed ${hhmm(h.acknowledged_at!, tz)}`, text: `Acknowledged by ${h.to?.name}` };
  else if (left >= 0) due = { cls: '', label: `Window closes ${hhmm(h.window.end, tz)}`, text: `Hand over in ${minutesLabel(left)}` };
  else due = { cls: 'late', label: `Window closed ${hhmm(h.window.end, tz)}`, text: `${minutesLabel(-left)} late` };

  return (
    <section className="shiftbar" aria-label="Shift handover status">
      <div className="sb-status">
        <span className={`pulse ${sealed ? 'sealed' : ''}`} aria-hidden="true" />
        <div>
          <b>
            {h.shift.name} → {h.next_shift.name}
          </b>
          <span className="sub">
            {h.from.name} → {toName}
            {h.submitted_at && ` · handed over ${hhmm(h.submitted_at, tz)}`}
          </span>
        </div>
      </div>
      <div className="sb">
        <span className="label">Open</span>
        <b>{data.entries.length}</b>
        <span className="sub">stations</span>
      </div>
      <div className="sb">
        <span className="label">Stop</span>
        <b style={{ color: counts.stop ? 'var(--stop-300)' : undefined }}>{counts.stop}</b>
        <span className="sub">{counts.warn} warn · {counts.note} note</span>
      </div>
      <div className="sb">
        <span className="label">Carried</span>
        <b>{carried}</b>
        <span className="sub">from earlier shifts</span>
      </div>
      <div className="sb">
        <span className="label">Read</span>
        <b data-testid="read-count">
          {data.progress.opened}/{data.progress.total}
        </b>
      </div>
      <div className={`sb-due ${due.cls}`} data-testid="due">
        <div>
          <span className="label">{due.label}</span>
          <div>
            <b>{due.text}</b>
          </div>
        </div>
      </div>
    </section>
  );
}
