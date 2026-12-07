import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ClipboardList } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useOutletContext, useParams, useSearchParams } from 'react-router';
import { api, ApiError, post, put } from '../../lib/api';
import { intentFor, isTyping } from '../../lib/keys';
import { needsReadBack, sortEntries } from '../../lib/severity';
import type { ConsoleData } from '../../lib/types';
import type { ShellContext } from '../../app/Shell';
import { useNow } from '../../app/hooks';
import { CommandBar } from '../../ui/CommandBar';
import { useToast } from '../../ui/Toast';
import { IssueList } from './IssueList';
import { LineMap } from './LineMap';
import { ShiftBar } from './ShiftBar';
import { SignPane } from './SignPane';
import { StationPanel } from './StationPanel';

type Tab = 'stations' | 'issue' | 'sign';

export function ConsolePage({ readOnly = false }: { readOnly?: boolean }) {
  const { id } = useParams();
  const key = ['console', id ?? 'current'];
  const query = useQuery<ConsoleData | { handover: null }>({
    queryKey: key,
    queryFn: () => api(id ? `handovers/${id}/console` : 'handovers/current'),
  });
  if (query.isPending) return <div className="empty-state" aria-busy="true">Loading the line…</div>;
  if (query.isError) return <div className="empty-state" role="alert">{(query.error as Error).message}</div>;
  if (!query.data.handover)
    return (
      <div className="empty-state">
        <ClipboardList size={28} aria-hidden />
        <h1>No handover yet</h1>
        <p>Log the open issues on your line, then hand over to the next shift.</p>
        <Link to="/handover" className="btn btn-primary">Start a handover</Link>
      </div>
    );
  return <ConsoleView data={query.data as ConsoleData} queryKey={key} readOnly={readOnly} />;
}

function ConsoleView({ data, queryKey, readOnly }: { data: ConsoleData; queryKey: string[]; readOnly: boolean }) {
  const qc = useQueryClient();
  const toast = useToast();
  const now = useNow(30_000);
  const { searchOpen, setSearchOpen } = useOutletContext<ShellContext>();
  const [params, setParams] = useSearchParams();
  const ordered = useMemo(() => sortEntries(data.entries), [data.entries]);
  const stationParam = params.get('station');
  const [selectedId, setSelectedId] = useState<number | null>(
    () => ordered.find((e) => e.code === stationParam)?.id ?? ordered[0]?.id ?? null,
  );
  const entry = ordered.find((e) => e.id === selectedId) ?? ordered[0];
  const [tab, setTab] = useState<Tab>('issue');
  const hId = data.handover.id;
  const canTake = data.me.can_acknowledge && !readOnly;

  const select = useCallback(
    (entryId: number) => {
      setSelectedId(entryId);
      const e = data.entries.find((x) => x.id === entryId);
      if (e) setParams((p) => { p.set('station', e.code); return p; }, { replace: true });
      setTab('issue');
      document.querySelector('.pane-detail')?.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [data.entries, setParams],
  );

  // ---- read progress (optimistic)
  const setCache = (fn: (d: ConsoleData) => ConsoleData) =>
    qc.setQueryData<ConsoleData>(queryKey, (d) => (d && d.handover ? fn(d) : d));

  const opened = useMutation({
    mutationFn: (entryId: number) => post(`handovers/${hId}/opened`, { entry_id: entryId }),
    onMutate: (entryId) => {
      setCache((d) => {
        const target = d.entries.find((e) => e.id === entryId);
        if (!target || target.opened) return d;
        const entries = d.entries.map((e) => (e.id === entryId ? { ...e, opened: true } : e));
        const unread = d.progress.unread.filter((c) => c !== target.code);
        return { ...d, entries, progress: { ...d.progress, opened: d.progress.total - unread.length, unread } };
      });
    },
    onError: (err) => {
      toast.error((err as Error).message);
      void qc.invalidateQueries({ queryKey });
    },
  });

  const markRead = useCallback(() => {
    if (!entry || !canTake) return;
    if (!entry.opened) opened.mutate(entry.id);
    const idx = ordered.findIndex((e) => e.id === entry.id);
    const nextUnread =
      ordered.slice(idx + 1).find((e) => !e.opened && e.id !== entry.id) ??
      ordered.slice(0, idx).find((e) => !e.opened && e.id !== entry.id);
    if (nextUnread) select(nextUnread.id);
  }, [entry, canTake, opened, ordered, select]);

  // ---- read-back drafts, autosaved
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const timers = useRef<Record<number, number>>({});
  const pending = useRef<Record<number, Promise<void>>>({});

  const saveReadBack = useCallback(
    (entryId: number, text: string) => {
      setSaveState('saving');
      const p = put<{ text: string; at: string }>(`entries/${entryId}/readback`, { text })
        .then((rb) => {
          setSaveState('saved');
          setCache((d) => {
            const entries = d.entries.map((e) =>
              e.id === entryId ? { ...e, read_back: { text: rb.text, at: rb.at, by: d.me.name } } : e,
            );
            const missing = entries
              .filter((e) => needsReadBack(e.severity) && (!e.read_back || e.read_back.text.trim().length < 20))
              .map((e) => e.code);
            return { ...d, entries, progress: { ...d.progress, missing_read_back: missing } };
          });
        })
        .catch((err: Error) => {
          setSaveState('error');
          toast.error(err.message);
        });
      pending.current[entryId] = p;
      return p;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hId],
  );

  const onDraft = (text: string) => {
    if (!entry) return;
    const entryId = entry.id;
    setDrafts((d) => ({ ...d, [entryId]: text }));
    setSaveState('idle');
    window.clearTimeout(timers.current[entryId]);
    timers.current[entryId] = window.setTimeout(() => void saveReadBack(entryId, text), 600);
  };

  const flushDrafts = async () => {
    const waits: Promise<void>[] = [];
    for (const [k, t] of Object.entries(timers.current)) {
      window.clearTimeout(t);
      const entryId = Number(k);
      const text = drafts[entryId];
      if (text !== undefined) waits.push(saveReadBack(entryId, text));
      delete timers.current[entryId];
    }
    await Promise.all([...waits, ...Object.values(pending.current)]);
  };

  // ---- acknowledge
  const ack = useMutation({
    mutationFn: async () => {
      await flushDrafts();
      return post(`handovers/${hId}/acknowledge`);
    },
    onSuccess: async () => {
      toast.ok('Handover sealed. It can only be corrected now.');
      await qc.invalidateQueries({ queryKey });
      void qc.invalidateQueries({ queryKey: ['history'] });
    },
    onError: (err) => {
      toast.error((err as Error).message);
      if (err instanceof ApiError && err.code === 'readback_missing') {
        const code = /([A-Z]-\d{2})/.exec(err.message)?.[1];
        const target = data.entries.find((e) => e.code === code);
        if (target) select(target.id);
      }
      void qc.invalidateQueries({ queryKey });
    },
  });
  const progressReady = data.progress.unread.length === 0 && data.progress.missing_read_back.length === 0;
  const acknowledge = () => {
    if (!canTake || ack.isPending) return;
    if (!progressReady) {
      toast.error(
        data.progress.unread.length
          ? `${data.progress.unread.length} stations still to read.`
          : `${data.progress.missing_read_back[0]} needs a read-back before you can acknowledge.`,
      );
      return;
    }
    ack.mutate();
  };

  const onCorrection = async (text: string) => {
    if (!entry) return false;
    try {
      await post(`entries/${entry.id}/corrections`, { text });
      toast.ok(`Correction added to ${entry.code}.`);
      void qc.invalidateQueries({ queryKey });
      return true;
    } catch (err) {
      toast.error((err as Error).message);
      return false;
    }
  };

  // ---- keyboard
  const keyRef = useRef({ ordered, entry, select, markRead, acknowledge, setSearchOpen, searchOpen });
  keyRef.current = { ordered, entry, select, markRead, acknowledge, setSearchOpen, searchOpen };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = keyRef.current;
      if (k.searchOpen || document.querySelector('[role="dialog"]')) return;
      const intent = intentFor({ key: e.key, metaKey: e.metaKey, ctrlKey: e.ctrlKey, altKey: e.altKey, typing: isTyping(e.target) });
      if (!intent || intent === 'search') return;
      e.preventDefault();
      const idx = k.ordered.findIndex((x) => x.id === k.entry?.id);
      if (intent === 'next' && idx < k.ordered.length - 1) k.select(k.ordered[idx + 1]!.id);
      if (intent === 'prev' && idx > 0) k.select(k.ordered[idx - 1]!.id);
      if (intent === 'read') k.markRead();
      if (intent === 'acknowledge') k.acknowledge();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const draft = entry ? (drafts[entry.id] ?? entry.read_back?.text ?? '') : '';

  return (
    <>
      <ShiftBar data={data} now={now} />
      <LineMap data={data} selectedId={entry?.id ?? null} onSelect={select} />
      <div className="console" data-tab={tab}>
        <IssueList ordered={ordered} selectedId={entry?.id ?? null} onSelect={select} />
        {entry ? <StationPanel key={entry.id} entry={entry} data={data} /> : <div className="pane pane-detail" />}
        <SignPane
          data={data}
          entry={entry}
          draft={draft}
          saveState={saveState}
          onDraft={onDraft}
          onSelect={select}
          onMarkRead={markRead}
          onAcknowledge={acknowledge}
          acknowledging={ack.isPending}
          onCorrection={onCorrection}
          readOnly={readOnly}
        />
      </div>
      <div className="mobile-tabs" role="group" aria-label="Console sections">
        {(['stations', 'issue', 'sign'] as Tab[]).map((t) => (
          <button key={t} type="button" aria-pressed={tab === t} onClick={() => setTab(t)}>
            {t === 'stations' ? 'Stations' : t === 'issue' ? (entry?.code ?? 'Station') : data.handover.status === 'acknowledged' ? 'Seal' : 'Sign'}
          </button>
        ))}
      </div>
      <CommandBar open={searchOpen} onOpenChange={setSearchOpen} entries={ordered} onPick={select} />
    </>
  );
}
