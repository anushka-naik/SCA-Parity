import { ArrowLeft } from 'lucide-react';
import { useEffect, useState } from 'react';
import { estimate } from '../../shared/estimate.ts';
import { analyzeNetwork } from '../../shared/network.ts';
import { caseDeadline, fmtDate, fmtLong, fmtStamp, packetText } from '../../shared/packet.ts';
import { buildRoutes } from '../../shared/routes.ts';
import { ruleFor } from '../../shared/rules.ts';
import type { Case } from '../../shared/types.ts';
import type { CaseAction } from '../../shared/workflow.ts';
import { api, type Meta } from '../api.ts';
import { navigate } from '../App.tsx';
import { Packet } from '../components/Packet.tsx';
import { Avatar, money, money2, Pill, Spinner, StatusPill, useToast } from '../ui.tsx';

export function CaseView({ id }: { id: string; meta: Meta }) {
  const [c, setC] = useState<Case | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPacket, setShowPacket] = useState(false);
  const toast = useToast();

  useEffect(() => {
    api.getCase(id).then(setC).catch((e: Error) => setErr(e.message));
  }, [id]);

  const act = async (action: CaseAction, msg?: string) => {
    setBusy(true);
    try {
      setC(await api.act(id, action));
      if (msg) toast(msg);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (err) return <div className="card"><h2>Case not found</h2><p className="muted">{err}</p><button className="btn" onClick={() => navigate({ name: 'cases' })}>Back to cases</button></div>;
  if (!c) return <div className="row muted"><Spinner /> Loading case</div>;

  const rule = ruleFor(c.patient.state);
  const d = caseDeadline(c);
  const e = estimate(c);
  const route = buildRoutes(c).find((r) => r.key === c.routeKey);
  const a = analyzeNetwork(c);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(packetText(c));
      toast('Packet copied');
    } catch {
      toast('Copy was blocked by the browser');
    }
  };

  return (
    <>
      <button className="btn link" onClick={() => navigate({ name: 'cases' })} style={{ marginBottom: 12, paddingLeft: 0 }}><ArrowLeft size={14} /> All cases</button>
      <div className="row between" style={{ marginBottom: 22 }}>
        <div className="row" style={{ flexWrap: 'nowrap', gap: 14 }}>
          <Avatar name={c.patient.name} size={52} />
          <div>
            <h1 style={{ margin: 0 }}>{c.patient.name}</h1>
            <div className="muted">{c.therapist.name}, {c.therapist.cred} &middot; {c.patient.payer} &middot; {rule.name}</div>
          </div>
        </div>
        <StatusPill status={c.status} big />
      </div>

      <div className="side2">
        <div className="stack">
          <ActionPanel c={c} act={act} busy={busy} />
          <div className="card">
            <h2 style={{ marginBottom: 16 }}>Timeline</h2>
            <div className="tl">
              {[...c.events].reverse().map((ev, i) => (
                <div className={ev.kind} key={ev.t + '-' + i}>
                  <div className="row between"><b>{ev.label}</b><span className="tiny">{fmtStamp(ev.t)}</span></div>
                  {ev.detail && <div className="small muted">{ev.detail}</div>}
                </div>
              ))}
            </div>
          </div>
          {showPacket && <Packet c={c} />}
        </div>

        <div className="stack">
          {d && c.status === 'Filed' && (
            <div className="card">
              <div className="small muted">{d.legal ? `Legal deadline for ${c.patient.payer}` : 'Our follow-up date'}</div>
              <div className="big num" style={{ margin: '6px 0', color: d.left < 0 ? 'var(--red)' : d.left <= 1 ? 'var(--orange)' : 'var(--ink)' }}>
                {d.left < 0 ? 'Overdue' : `${d.left} days`}
              </div>
              <div className="small muted">{d.left < 0 ? 'Passed ' : 'Business days, due '}{fmtLong(d.due)}</div>
              {d.legal && <div className="tiny" style={{ marginTop: 8 }}><a href={rule.url} target="_blank" rel="noreferrer">{rule.cite}</a></div>}
            </div>
          )}
          {e && (
            <div className="card">
              <div className="small muted">Patient savings {c.status === 'Active' ? 'with this agreement' : 'if approved'}</div>
              <div className="big num" style={{ color: 'var(--green)', margin: '6px 0' }}>{money(e.saved)}</div>
              <div className="small muted">{e.n} sessions: {money(e.innTotal)} in network vs {money(e.oonTotal)} out of network</div>
            </div>
          )}
          <div className="card">
            <h3 style={{ marginBottom: 10 }}>Case facts</h3>
            <dl className="kv">
              <dt>Route</dt><dd>{route?.title}</dd>
              <dt>Needs</dt><dd>{c.needs.specs.join(', ')}</dd>
              <dt>Rate</dt><dd className="num">{money2(c.agreement?.rate ?? c.request.rate ?? 0)}</dd>
              <dt>Network</dt><dd>{a.within} of {a.match} fit in time</dd>
            </dl>
            <div className="row" style={{ marginTop: 14 }}>
              <button className="btn sm" onClick={() => navigate({ name: 'evidence', id: c.id })}>Contact record</button>
              <button className="btn ghost sm" onClick={() => setShowPacket((v) => !v)}>{showPacket ? 'Hide packet' : 'View packet'}</button>
              <button className="btn ghost sm" onClick={copy}>Copy packet</button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

function ActionPanel({ c, act, busy }: { c: Case; act: (a: CaseAction, msg?: string) => void; busy: boolean }) {
  const rule = ruleFor(c.patient.state);

  if (c.status === 'Filed') {
    const options: [CaseAction, string, string, string?][] = [
      [{ type: 'insurer_approved' }, 'Approved', `In-network cost at ${money(c.request.rate ?? 0)} a session`, 'Agreement signed'],
      [{ type: 'insurer_denied' }, 'Denied', 'They say the network is adequate'],
      [{ type: 'deadline_passed' }, 'No answer', 'The deadline passes'],
    ];
    return (
      <div className="card">
        <h2>What did {c.patient.payer} say?</h2>
        <p className="muted small" style={{ margin: '0 0 14px' }}>Pick a response to see what happens next.</p>
        <div className="grid3">
          {options.map(([a, t, s, msg]) => (
            <button key={t} className="route choice" disabled={busy} onClick={() => act(a, msg)}>
              <div><h3>{t}</h3><div className="small muted">{s}</div></div>
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (c.status === 'Active' && c.agreement) {
    const a = c.agreement;
    const left = a.total - a.used;
    return (
      <div className="card">
        <div className="row between"><h2>Agreement active</h2><Pill tone="green">Auth {a.auth}</Pill></div>
        <dl className="kv" style={{ margin: '14px 0' }}>
          <dt>Rate</dt><dd className="num">{money2(a.rate)} per session</dd>
          <dt>Patient pays</dt><dd className="num">{money(c.benefits?.copay ?? 0)} copay</dd>
          <dt>Valid</dt><dd>{fmtDate(a.start)} to {fmtDate(a.end)}</dd>
        </dl>
        <div className="row between small">
          <span>{a.used} of {a.total} sessions used</span>
          <span style={left <= 4 ? { color: 'var(--orange)' } : undefined} className={left <= 4 ? '' : 'muted'}>{left <= 4 ? 'Renewal request ready' : `${left} left`}</span>
        </div>
        <div className="bar" style={{ marginTop: 6 }}><b className={left <= 4 ? 'o' : 'g'} style={{ width: `${(a.used / a.total) * 100}%` }} /></div>
        <div className="row" style={{ marginTop: 14 }}>
          <button className="btn ghost sm" disabled={busy || left === 0} onClick={() => act({ type: 'log_session' })}>Log a session and file claim</button>
          {left <= 4 && <button className="btn sm" disabled={busy} onClick={() => act({ type: 'renew' }, 'Renewal approved')}>Request renewal</button>}
        </div>
      </div>
    );
  }

  if ((c.status === 'Denied' || c.status === 'Appeal' || c.status === 'Escalated') && c.ladder) {
    const L = c.ladder;
    return (
      <div className="card">
        <h2>{c.status === 'Escalated' ? 'Escalate the missed deadline' : 'Appeal the denial'}</h2>
        <p className="muted small" style={{ margin: '0 0 14px' }}>Each step is pre-filled from the case file.</p>
        {L.map((x, i) => (
          <div className="row between ladder" key={x.title}>
            <div><b>{i + 1}. {x.title}</b><div className="small muted">{x.detail}</div></div>
            {x.done ? <Pill tone="green">{x.done}</Pill>
              : i === 0 || L[i - 1].done ? <button className="btn sm" disabled={busy} onClick={() => act({ type: 'ladder_step', index: i })}>{x.action}</button>
              : <Pill>Next</Pill>}
          </div>
        ))}
        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn green sm" disabled={busy} onClick={() => act({ type: 'insurer_approved' }, 'Insurer reversed and approved')}>Insurer reversed: approved</button>
        </div>
        <p className="tiny" style={{ margin: '10px 0 0' }}>Regulator: <a href={rule.regulator.url} target="_blank" rel="noreferrer">{rule.regulator.name}</a></p>
      </div>
    );
  }

  if (c.status === 'Closed') return <div className="verdict ok"><h2>Closed</h2><div>{c.closeNote}</div></div>;
  return null;
}
