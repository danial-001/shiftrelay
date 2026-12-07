import * as Tooltip from '@radix-ui/react-tooltip';
import { useQueryClient } from '@tanstack/react-query';
import { BarChart3, ChevronDown, ClipboardList, Factory, History, LogOut, Search, Users, UserRound } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { post } from '../lib/api';
import { clockLabel } from '../lib/format';
import { isMac, isTyping } from '../lib/keys';
import type { Me } from '../lib/types';
import { LogoMark } from '../ui/Logo';
import { Kbd } from '../ui/Tags';
import { useToast } from '../ui/Toast';
import { useNow } from './hooks';

export interface ShellContext {
  searchOpen: boolean;
  setSearchOpen: (v: boolean) => void;
  me: Me;
}

const ROLE: Record<string, string> = { manager: 'Plant manager', shift_lead: 'Shift lead', operator: 'Operator' };

const NAV = [
  { to: '/line', label: 'Line', icon: Factory },
  { to: '/handover', label: 'Hand over', icon: ClipboardList },
  { to: '/history', label: 'Handovers', icon: History },
  { to: '/insights', label: 'Trends', icon: BarChart3 },
  { to: '/settings', label: 'Team', icon: Users },
];

function Menu({
  trigger,
  label,
  align = 'left',
  children,
}: {
  trigger: ReactNode;
  label: string;
  align?: 'left' | 'right';
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <div onClick={() => setOpen((o) => !o)}>{trigger}</div>
      {open && (
        <div className="menu" role="menu" aria-label={label} style={{ position: 'absolute', top: 38, [align]: 0 }}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

export function Shell({ me }: { me: Me }) {
  const [searchOpen, setSearchOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const qc = useQueryClient();
  const toast = useToast();
  const now = useNow(15_000);
  const clock = clockLabel(now, me.workspace.timezone);
  const viewing = me.member.id !== me.real_member.id;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (!location.pathname.startsWith('/line') && !location.pathname.startsWith('/history/')) navigate('/line');
        setSearchOpen(true);
      } else if (e.key === '/' && !isTyping(e.target)) {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [location.pathname, navigate]);

  const switchTo = async (memberId: number) => {
    try {
      await post('auth/view-as', { member_id: memberId });
      await qc.invalidateQueries();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const signOut = async () => {
    await post('auth/logout').catch(() => undefined);
    qc.clear();
    navigate('/');
    window.location.reload();
  };

  return (
    <Tooltip.Provider delayDuration={250}>
      <div className="shell">
        <header className="topbar">
          <NavLink to="/line" className="logo" aria-label="ShiftRelay line console">
            <LogoMark />
            <b>ShiftRelay</b>
          </NavLink>
          <Menu
            label="Line"
            trigger={
              <button type="button" className="crumb" aria-haspopup="menu" data-testid="plant-switch">
                <span className="full">{me.workspace.plant} /</span>
                <b style={{ fontWeight: 600 }}>{me.workspace.name}</b> <ChevronDown size={14} aria-hidden />
              </button>
            }
          >
            {(close) => (
              <>
                <div className="menu-label label">{me.workspace.plant}</div>
                <div className="menu-item" style={{ cursor: 'default' }}>
                  {me.workspace.name}
                  {me.workspace.is_example && <span className="tag" style={{ marginLeft: 'auto' }}>Example</span>}
                </div>
                {me.view_as && (
                  <>
                    <div className="menu-label label" style={{ marginTop: 6 }}>View as (example only)</div>
                    {me.view_as.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={m.id === me.member.id}
                        className="menu-item"
                        onClick={() => { close(); void switchTo(m.id); }}
                      >
                        <span className="avatar" style={{ width: 24, height: 24, fontSize: 10 }}>{m.initials}</span>
                        <span>{m.name}{m.id === me.real_member.id ? ' (you)' : ''}</span>
                        <span className="hint" style={{ marginLeft: 'auto' }}>{ROLE[m.role]}</span>
                      </button>
                    ))}
                  </>
                )}
              </>
            )}
          </Menu>
          <nav className="nav" aria-label="Main">
            {NAV.map(({ to, label, icon: Icon }) => (
              <NavLink key={to} to={to} end={to === '/line'}>
                <Icon size={16} aria-hidden />
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>
          <span className="grow" />
          <button type="button" className="search-btn" onClick={() => setSearchOpen(true)} data-testid="search-button" aria-label="Search stations">
            <Search size={14} aria-hidden /> <span className="text">Search</span>
            <Kbd>{isMac() ? '⌘K' : 'Ctrl K'}</Kbd>
          </button>
          {viewing && (
            <span className="viewas" title="Example: you are seeing the line as this person" data-testid="viewing-as" aria-label={`Viewing as ${me.member.name}`}>
              <UserRound size={11} aria-hidden /> <span className="viewas-text">VIEWING AS {me.member.name.toUpperCase()}</span>
            </span>
          )}
          <span className="clock" aria-label={`Plant time ${clock.time}`} data-testid="clock">
            <b>{clock.time}</b>
            <span>{clock.day}</span>
          </span>
          <Menu
            label="Account"
            align="right"
            trigger={
              <button type="button" className="avatar" aria-label={`${me.member.name}, account menu`} aria-haspopup="menu">
                {me.member.initials}
              </button>
            }
          >
            {(close) => (
              <div>
                <div className="menu-label">
                  <b style={{ fontSize: 13 }}>{me.user.name}</b>
                  <div className="hint">{me.user.email} · {ROLE[me.real_member.role]}</div>
                </div>
                <button type="button" className="menu-item" role="menuitem" onClick={() => { close(); void signOut(); }}>
                  <LogOut size={14} aria-hidden /> Sign out
                </button>
              </div>
            )}
          </Menu>
        </header>
        <div className="main">
          <Outlet context={{ searchOpen, setSearchOpen, me } satisfies ShellContext} />
        </div>
      </div>
    </Tooltip.Provider>
  );
}
