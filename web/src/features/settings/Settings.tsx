import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Link2 } from 'lucide-react';
import { useState } from 'react';
import { useOutletContext } from 'react-router';
import type { ShellContext } from '../../app/Shell';
import { api, del, patch, post } from '../../lib/api';
import type { MemberRef, ShiftDefJson } from '../../lib/types';
import { useToast } from '../../ui/Toast';

const ROLE: Record<string, string> = { manager: 'Plant manager', shift_lead: 'Shift lead', operator: 'Operator' };

export function Settings() {
  const { me } = useOutletContext<ShellContext>();
  const qc = useQueryClient();
  const toast = useToast();
  const team = useQuery<{ members: MemberRef[]; limits: Record<string, number>; shifts: ShiftDefJson[] }>({
    queryKey: ['team'],
    queryFn: () => api('team'),
  });
  const [line, setLine] = useState({ name: me.workspace.name, plant: me.workspace.plant });
  const [role, setRole] = useState('operator');
  const [link, setLink] = useState('');
  const [confirm, setConfirm] = useState('');
  const isManager = me.real_member.role === 'manager';

  const save = useMutation({
    mutationFn: () => patch('workspace', line),
    onSuccess: () => { toast.ok('Line saved.'); void qc.invalidateQueries({ queryKey: ['me'] }); },
    onError: (e) => toast.error((e as Error).message),
  });
  const invite = useMutation({
    mutationFn: () => post<{ path: string }>('team/invites', { role }),
    onSuccess: (r) => setLink(`${window.location.origin}${r.path}`),
    onError: (e) => toast.error((e as Error).message),
  });
  const remove = useMutation({
    mutationFn: () => del('workspace', { confirm }),
    onSuccess: () => { qc.clear(); window.location.assign('/'); },
    onError: (e) => toast.error((e as Error).message),
  });

  return (
    <div className="page">
      <div className="page-inner" style={{ maxWidth: 920 }}>
        <div className="page-head">
          <div>
            <h1>Line &amp; team</h1>
            <p>{me.workspace.plant} · {me.workspace.name}</p>
          </div>
        </div>
        <div>
          <section className="section">
            <div><h2>Line</h2><p className="desc">Line and plant name, shown in the top bar.</p></div>
            <form style={{ display: 'grid', gap: 12 }} onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
              <div className="field"><label htmlFor="w-name">Line name</label>
                <input id="w-name" className="input" value={line.name} disabled={!isManager} onChange={(e) => setLine({ ...line, name: e.target.value })} /></div>
              <div className="field"><label htmlFor="w-hosp">Plant</label>
                <input id="w-hosp" className="input" value={line.plant} disabled={!isManager} onChange={(e) => setLine({ ...line, plant: e.target.value })} /></div>
              <p className="hint">{me.workspace.station_count} stations in three zones (Trim, Chassis, Final) · time zone {me.workspace.timezone}</p>
              {isManager && <div><button type="submit" className="btn">Save line</button></div>}
            </form>
          </section>
          <section className="section">
            <div><h2>Shifts</h2><p className="desc">The overlap is the handover window.</p></div>
            <div className="people">
              {team.data?.shifts.map((s) => (
                <div key={s.id} className="person"><b style={{ width: 80 }}>{s.name}</b><span className="m muted">{s.starts_at}–{s.ends_at}</span></div>
              ))}
            </div>
          </section>
          <section className="section">
            <div><h2>People &amp; roles</h2><p className="desc">Shift leads and the plant manager can hand over and acknowledge.</p></div>
            <div className="people">
              {team.data?.members.map((m) => (
                <div key={m.id} className="person">
                  <span className="avatar">{m.initials}</span>
                  <b style={{ fontWeight: 500 }}>{m.name}</b>
                  <span className="hint" style={{ marginLeft: 'auto' }}>{ROLE[m.role]}</span>
                </div>
              ))}
            </div>
          </section>
          {isManager && (
            <section className="section">
              <div><h2>Invite link</h2><p className="desc">One use, expires in 7 days.</p></div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <label htmlFor="role" className="sr-only">Role</label>
                  <select id="role" className="select" style={{ width: 200 }} value={role} onChange={(e) => setRole(e.target.value)}>
                    <option value="operator">Operator</option>
                    <option value="shift_lead">Shift lead</option>
                    <option value="manager">Plant manager</option>
                  </select>
                  <button type="button" className="btn" onClick={() => invite.mutate()}><Link2 size={14} aria-hidden /> Create link</button>
                </div>
                {link && (
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input className="input m" readOnly value={link} aria-label="Invite link" style={{ fontSize: 12 }} />
                    <button type="button" className="btn" onClick={() => { void navigator.clipboard.writeText(link); toast.ok('Link copied.'); }}>
                      <Copy size={14} aria-hidden /> Copy
                    </button>
                  </div>
                )}
              </div>
            </section>
          )}
          <section className="section">
            <div><h2>Demo limits</h2><p className="desc">This is a portfolio demo. The plant, people and numbers are made up.</p></div>
            <p className="m muted" style={{ fontSize: 12 }}>
              {team.data && `${team.data.limits.members} MEMBERS · ${team.data.limits.stations} STATIONS · ${team.data.limits.handovers} HANDOVERS · ${team.data.limits.actions} ACTIONS`}
            </p>
          </section>
          {isManager && (
            <section className="section">
              <div><h2 style={{ color: 'var(--stop-300)' }}>Danger zone</h2><p className="desc">Deletes the line, its sealed history and your team's access. This is the only way sealed handovers are ever removed.</p></div>
              <form style={{ display: 'flex', flexDirection: 'column', gap: 10 }} onSubmit={(e) => { e.preventDefault(); remove.mutate(); }}>
                <div className="field">
                  <label htmlFor="confirm">Type <span className="m">{me.workspace.name}</span> to confirm</label>
                  <input id="confirm" className="input" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
                </div>
                <div><button type="submit" className="btn btn-danger" disabled={confirm !== me.workspace.name}>Delete line</button></div>
              </form>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
