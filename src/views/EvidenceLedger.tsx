import { ArrowLeft, Mail, Phone } from 'lucide-react';
import { useEffect, useState } from 'react';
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

function Ledger({ c }: { c: Case }) {
  const rows = (c.directory ?? []).filter((r) => r.match && r.outcome).sort((x, y) => (attemptsOf(x)[0]?.t ?? 0) - (attemptsOf(y)[0]?.t ?? 0));
  const all = rows.flatMap(attemptsOf);
  const first = Math.min(...all.map((x) => x.t));
  const last = Math.max(...rows.map((r) => r.at ?? 0));
  return (
    <>
      <div className="cr-head">
        <h2>Contact record</h2>
        <p>{rows.length} in-network providers · {all.length} attempts · {date(first)}, {clock(first)} to {clock(last)}</p>
      </div>
      <div className="cr">
        <div className="cr-row cr-th">
          <span>Provider</span><span>Result</span><span>Attempts</span>
        </div>
        {rows.map((r) => (
          <div className="cr-row" key={r.id}>
            <div className="cr-prov">
              <Avatar name={r.name} size={34} />
              <div>
                <strong>{r.name}</strong>
                <small>{[r.cred, r.dist ? `${r.dist} mi` : '', r.phone].filter(Boolean).join(' · ')}</small>
              </div>
            </div>
            <div>
              <span className={`pill ${PILL[r.outcome!]}`}>{RESULT[r.outcome!]}</span>
              {r.appt && <small className="cr-sub">Earliest opening {date(fromIso(r.appt))}</small>}
            </div>
            <div className="cr-atts">
              {attemptsOf(r).map((x, i) => (
                <div key={i} className="cr-att">
                  <span className="cr-time">{clock(x.t)}</span>
                  <div>
                    <span className="cr-who">{x.channel === 'Email' ? <Mail size={12} /> : <Phone size={12} />}{x.party}{x.secs != null && <em>{dur(x.secs)}</em>}</span>
                    <span>{x.note}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
