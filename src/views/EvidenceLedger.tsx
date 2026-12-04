import { ArrowLeft, Mail, Phone, RotateCcw, SkipForward } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Attempt } from '../../shared/types.ts';
import { fromIso } from '../../shared/calendar.ts';
import type { Case, DirectoryEntry, Outcome } from '../../shared/types.ts';
import { api } from '../api.ts';
import { navigate } from '../App.tsx';
import { Avatar, Spinner } from '../ui.tsx';

const DRAFT_KEY = 'parity:draft';

/** Loads the ledger for the wizard draft (editable) or a filed case (read-only). */
export function EvidencePage({ caseId }: { caseId?: string }) {
  const [c, setC] = useState<Case | null>(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (caseId) {
      api.getCase(caseId).then(setC).catch((e: Error) => setErr(e.message));
      return;
    }
    try {
      const s = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null');
      if (s?.draft) setC(s.draft);
      else setErr('No case in progress.');
    } catch {
      setErr('No case in progress.');
    }
  }, [caseId]);

  const back = () => (caseId ? navigate({ name: 'case', id: caseId }) : navigate({ name: 'new' }));
  if (err) return <div className="card"><h2>Ledger unavailable</h2><p className="muted">{err}</p><button className="btn" onClick={back}>Go back</button></div>;
  if (!c) return <div className="row muted"><Spinner /> Loading ledger</div>;
  if (!c.directory?.some((x) => x.outcome)) return <div className="card"><h2>No outreach yet</h2><p className="muted">Run the network check first.</p><button className="btn" onClick={back}>Go back</button></div>;

  return (
    <>
      <button className="btn link no-print" style={{ paddingLeft: 0, marginBottom: 12 }} onClick={back}>
        <ArrowLeft size={14} /> {caseId ? 'Back to case' : 'Back to network check'}
      </button>
      <Ledger c={c} />
    </>
  );
}

/* ---------- Helpers ---------- */

const date = (t: number | Date) => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const dur = (s?: number) => (s == null ? '' : s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`);

const PILL: Record<Outcome, string> = { offered: 'orange', teleonly: 'orange', full: '', nospec: '', noanswer: '', disconnected: '', notinnet: 'red' };
const clock = (t: number) => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
const RESULT: Record<Outcome, string> = {
  offered: 'Appointment offered',
  teleonly: 'Telehealth only',
  full: 'Not taking new patients',
  nospec: 'Doesn’t offer this treatment',
  notinnet: 'Says not in network',
  noanswer: 'No response after 2 tries',
  disconnected: 'Number not in service',
};
const attemptsOf = (r: DirectoryEntry) => r.attempts ?? (r.at ? [{ t: r.at, channel: 'Phone' as const, party: 'Office', note: RESULT[r.outcome!], ref: '' }] : []);

/* ---------- Outreach replay: the agent works down the list, one attempt at a time ---------- */

const DIAL_MS = 650;
const NOTE_MS = 320;

function useReplay(total: number) {
  const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [k, setK] = useState(reduce ? total : 0);
  const [phase, setPhase] = useState<'dial' | 'note'>('dial');
  useEffect(() => {
    if (k >= total) return;
    const t = setTimeout(() => {
      if (phase === 'dial') setPhase('note');
      else {
        setPhase('dial');
        setK(k + 1);
      }
    }, phase === 'dial' ? DIAL_MS : NOTE_MS);
    return () => clearTimeout(t);
  }, [k, phase, total]);
  return { k, phase, done: k >= total, skip: () => setK(total), replay: () => { setPhase('dial'); setK(0); } };
}

/** Counts a call's length up from 0:00 while the line is open. */
function LiveTimer({ secs }: { secs: number }) {
  const [v, setV] = useState(0);
  useEffect(() => {
    const t0 = performance.now();
    let id = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / DIAL_MS);
      setV(Math.round(secs * p));
      if (p < 1) id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [secs]);
  return <em className="num">{`${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`}</em>;
}

function LiveAttempt({ x, phone }: { x: Attempt; phone?: string }) {
  const email = x.channel === 'Email';
  return (
    <div className="cr-att live">
      <span className="cr-time">{clock(x.t)}</span>
      <div>
        <span className="cr-who">
          <span className="cr-ring">{email ? <Mail size={12} /> : <Phone size={12} />}</span>
          {email ? 'Sending email' : `Calling ${phone ?? ''}`.trim()}
          {!email && x.secs != null ? <LiveTimer secs={x.secs} /> : <i className="cr-dots"><b /><b /><b /></i>}
        </span>
        <span className="cr-wave" aria-hidden="true">{Array.from({ length: 14 }, (_, i) => <b key={i} style={{ animationDelay: `${(i % 7) * 70}ms` }} />)}</span>
      </div>
    </div>
  );
}

function Ledger({ c }: { c: Case }) {
  const rows = (c.directory ?? []).filter((r) => r.match && r.outcome).sort((x, y) => (attemptsOf(x)[0]?.t ?? 0) - (attemptsOf(y)[0]?.t ?? 0));
  const all = rows.flatMap(attemptsOf);
  const first = Math.min(...all.map((x) => x.t));
  const last = Math.max(...rows.map((r) => r.at ?? 0));
  // Where each row's attempts start in the agent's single queue.
  const starts = rows.map((_, i) => rows.slice(0, i).reduce((n, r) => n + attemptsOf(r).length, 0));
  const { k, phase, done, skip, replay } = useReplay(all.length);
  const activeRow = done ? -1 : starts.findIndex((s0, i) => k >= s0 && k < s0 + attemptsOf(rows[i]).length);
  const active = activeRow >= 0 ? rows[activeRow] : null;
  const finished = done ? rows.length : Math.max(0, activeRow);

  const rowRefs = useRef(new Map<string, HTMLDivElement>());
  useEffect(() => {
    if (active) rowRefs.current.get(active.id)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [active?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <div className="cr-head">
        <h2>Contact record</h2>
        <p>{rows.length} in-network providers · {all.length} attempts · {date(first)}, {clock(first)} to {clock(last)}</p>
      </div>
      <div className={`cr-agent ${done ? 'done' : ''}`} role="status" aria-live="polite">
        <span className="cr-agent-dot" aria-hidden="true" />
        <div className="cr-agent-text">
          {done ? (
            <><strong>Outreach complete</strong><small>{rows.length} providers contacted, {all.length} attempts logged with timestamps</small></>
          ) : (
            <>
              <strong>Parity agent {attemptsOf(active!)[k - starts[activeRow]]?.channel === 'Email' ? 'is emailing' : 'is calling'} {active!.name}</strong>
              <small>Provider {activeRow + 1} of {rows.length} · Attempt {k + 1} of {all.length}</small>
            </>
          )}
          <div className="cr-agent-bar"><b style={{ width: `${(finished / rows.length) * 100}%` }} /></div>
        </div>
        {done
          ? <button className="btn ghost sm no-print" onClick={replay}><RotateCcw size={14} /> Replay</button>
          : <button className="btn ghost sm no-print" onClick={skip}><SkipForward size={14} /> Skip</button>}
      </div>
      <div className="cr">
        <div className="cr-row cr-th">
          <span>Provider</span><span>Result</span><span>Attempts</span>
        </div>
        {rows.map((r, i) => {
          const s0 = starts[i];
          const n = attemptsOf(r).length;
          const state = done || k >= s0 + n ? 'done' : k >= s0 ? 'active' : 'queued';
          return (
          <div className={`cr-row ${state}`} key={r.id} ref={(el) => void (el ? rowRefs.current.set(r.id, el) : rowRefs.current.delete(r.id))}>
            <div className="cr-prov">
              <Avatar name={r.name} size={34} />
              <div>
                <strong>{r.name}</strong>
                <small>{[r.cred, r.dist ? `${r.dist} mi` : '', r.phone].filter(Boolean).join(' · ')}</small>
              </div>
            </div>
            <div>
              {state === 'done' ? (
                <>
                  <span className={`pill ${PILL[r.outcome!]} cr-pop`}>{RESULT[r.outcome!]}</span>
                  {r.appt && <small className="cr-sub">Earliest opening {date(fromIso(r.appt))}</small>}
                </>
              ) : (
                <span className={`pill ${state === 'active' ? 'cr-inprog' : ''}`}>{state === 'active' ? 'In progress' : 'Queued'}</span>
              )}
            </div>
            <div className="cr-atts">
              {attemptsOf(r).map((x, j) => {
                const idx = s0 + j;
                if (!done && idx > k) return null;
                if (!done && idx === k && phase === 'dial') return <LiveAttempt key={j} x={x} phone={r.phone} />;
                return (
                <div key={j} className={`cr-att ${!done && idx === k ? 'cr-arrive' : ''}`}>
                  <span className="cr-time">{clock(x.t)}</span>
                  <div>
                    <span className="cr-who">{x.channel === 'Email' ? <Mail size={12} /> : <Phone size={12} />}{x.party}{x.secs != null && <em>{dur(x.secs)}</em>}</span>
                    <span>{x.note}</span>
                  </div>
                </div>
                );
              })}
            </div>
          </div>
          );
        })}
      </div>
    </>
  );
}
