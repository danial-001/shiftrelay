import { countBySeverity } from '../../lib/severity';
import type { ConsoleData, Entry } from '../../lib/types';
import { Conveyor } from '../../ui/Logo';

const ZONE: Record<string, string> = { T: 'Trim', C: 'Chassis', F: 'Final' };

/** The line as people see it from the floor: every station in order, coloured by its andon state. */
export function LineMap({
  data,
  selectedId,
  onSelect,
}: {
  data: ConsoleData;
  selectedId: number | null;
  onSelect: (id: number) => void;
}) {
  const byId = new Map<number, Entry>(data.entries.map((e) => [e.id, e]));
  const zones: { zone: string; from: string; to: string; n: number }[] = [];
  for (const s of data.stations) {
    const last = zones[zones.length - 1];
    if (last && last.zone === s.zone) {
      last.to = s.code;
      last.n += 1;
    } else zones.push({ zone: s.zone, from: s.code, to: s.code, n: 1 });
  }
  const counts = countBySeverity(data.stations);
  const cols = `repeat(${data.stations.length}, minmax(0, 1fr)) 1.4fr`;
  return (
    <section className="linemap" aria-label="Line map">
      <div className="lm-head">
        <h2>{data.workspace.name}</h2>
        <span className="hint">
          {data.stations.length} stations and the end-of-line test · {counts.stop} stop, {counts.warn} warn, {counts.note} note
        </span>
        <div className="legend" aria-hidden="true">
          <span><i style={{ background: 'var(--run-500)' }} />Run</span>
          <span><i style={{ background: 'var(--warn-500)' }} />Warn</span>
          <span><i style={{ background: 'var(--stop-500)' }} />Stop</span>
          <span><i style={{ background: 'var(--note-500)' }} />Note</span>
        </div>
      </div>
      <div className="zones" style={{ gridTemplateColumns: `${zones.map((z) => `${z.n}fr`).join(' ')} 1.4fr` }} aria-hidden="true">
        {zones.map((z) => (
          <span key={z.zone} className="zone label">
            {ZONE[z.zone] ?? z.zone} · {z.from} to {z.to}
          </span>
        ))}
        <span className="zone label">Test</span>
      </div>
      <div className="stations" style={{ gridTemplateColumns: cols }}>
        {data.stations.map((s) => {
          const e = s.entry_id ? byId.get(s.entry_id) : undefined;
          const cls = `st ${s.severity ?? ''}`;
          if (!e)
            return (
              <span key={s.number} className={cls} title={`${s.code} ${s.name}: running`}>
                {s.code}
              </span>
            );
          return (
            <button
              key={s.number}
              type="button"
              className={cls}
              aria-current={e.id === selectedId}
              aria-label={`${s.code} ${e.issue.title}, ${e.severity}${e.opened ? ', read' : ''}`}
              title={`${s.code} ${s.name}`}
              onClick={() => onSelect(e.id)}
              data-testid={`map-${s.code}`}
            >
              {s.code}
              {e.opened && <span className="read" aria-hidden />}
            </button>
          );
        })}
        <span className="st eol" title="End-of-line test">EOL</span>
      </div>
      <Conveyor cars={7} seconds={18} />
    </section>
  );
}
