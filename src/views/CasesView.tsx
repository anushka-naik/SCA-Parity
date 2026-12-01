import { useEffect, useState } from 'react';
import { estimate } from '../../shared/estimate.ts';
import { caseDeadline } from '../../shared/packet.ts';
import { ruleFor } from '../../shared/rules.ts';
import type { Case } from '../../shared/types.ts';
import { api } from '../api.ts';
import { navigate } from '../App.tsx';
import { Avatar, Icon, money, Spinner, StatusPill, useToast } from '../ui.tsx';

export function CasesView() {
  const [cases, setCases] = useState<Case[] | null>(null);
  const [err, setErr] = useState('');
  const toast = useToast();

  useEffect(() => {
    api.cases().then(setCases).catch((e: Error) => setErr(e.message));
  }, []);

  const reset = async () => {
    setCases(await api.reset());
    toast('Demo data reset');
  };

  if (err) return <p className="err">{err}</p>;
  if (!cases) return <div className="row muted"><Spinner /> Loading cases</div>;

  const open = cases.filter((c) => c.status !== 'Closed');
  const waiting = cases.filter((c) => ['Filed', 'Sent back', 'Names offered'].includes(c.status)).length;
  const won = cases.filter((c) => ['Active', 'Negotiating'].includes(c.status));
  const savings = won.reduce((s, c) => {
    const e = estimate(c);
    return s + (e ? e.saved : 0);
  }, 0);

  return (
    <>
      <div className="row between" style={{ alignItems: 'flex-end', marginBottom: 22 }}>
        <div>
          <h1>Cases</h1>
          <p className="sub" style={{ margin: 0 }}>Every patient you&rsquo;re helping get in-network pricing for an out-of-network therapist.</p>
        </div>
        <button className="btn" onClick={() => navigate({ name: 'new' })}>{Icon.plus} New case</button>
      </div>

      <div className="grid4" style={{ marginBottom: 18 }}>
        {([['Open cases', open.length], ['Waiting on insurer', waiting], ['Approved', won.length], ['Patient savings', money(savings)]] as const).map(([l, v]) => (
          <div className="card" key={l}>
            <div className="small muted">{l}</div>
            <div className="stat num">{v}</div>
          </div>
        ))}
      </div>

      <div className="card" style={{ padding: 8 }}>
        {cases.length === 0 && <p className="muted" style={{ padding: 20 }}>No cases yet. Start one with New case.</p>}
        {cases.map((c) => {
          const d = caseDeadline(c);
          return (
            <button key={c.id} className="caserow" onClick={() => navigate({ name: 'case', id: c.id })}>
              <div className="row" style={{ flexWrap: 'nowrap' }}>
                <Avatar name={c.patient.name} />
                <div>
                  <div style={{ fontWeight: 600 }}>{c.patient.name}</div>
                  <div className="small muted">{c.therapist.name} &middot; {c.patient.payer}</div>
                </div>
              </div>
              <div className="small muted hide-s">{ruleFor(c.patient.state).name} &middot; {c.needs.specs.join(', ')}</div>
              <div className="small hide-s num">
                {d && ['Filed', 'Sent back'].includes(c.status) &&
                  (d.left >= 0 ? `${d.left} business days left` : <span style={{ color: 'var(--red)' }}>Overdue</span>)}
              </div>
              <StatusPill status={c.status} />
            </button>
          );
        })}
      </div>
      <p className="tiny" style={{ marginTop: 12 }}>
        Jordan Lee and Sam Patel are sample cases so you can try the insurer scenarios right away.{' '}
        <button className="btn ghost sm" onClick={reset} style={{ marginLeft: 6 }}>Reset demo data</button>
      </p>
    </>
  );
}
