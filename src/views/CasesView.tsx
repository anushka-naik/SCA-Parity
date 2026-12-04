import { useEffect, useState } from 'react';
import { estimate } from '../../shared/estimate.ts';
import { caseDeadline } from '../../shared/packet.ts';
import { ruleFor } from '../../shared/rules.ts';
import type { Case } from '../../shared/types.ts';
import { api } from '../api.ts';
import { navigate } from '../App.tsx';
import { ChevronRight, Plus, RotateCcw } from 'lucide-react';
import { Avatar, money, Spinner, StatusPill, useToast } from '../ui.tsx';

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
  const waiting = cases.filter((c) => c.status === 'Filed').length;
  const won = cases.filter((c) => c.status === 'Active');
  const savings = won.reduce((s, c) => {
    const e = estimate(c);
    return s + (e ? e.saved : 0);
  }, 0);

  return (
    <>
      <div className="pagehead">
        <div>
          <div className="kicker">Workspace</div>
          <h1 style={{ margin: '6px 0 6px' }}>Cases</h1>
          <p>Patients getting in-network pricing for an out-of-network therapist.</p>
        </div>
        <button className="btn" onClick={() => navigate({ name: 'new' })}><Plus size={16} /> New case</button>
      </div>

      <div className="metrics">
        {([['Open cases', open.length], ['Waiting on insurer', waiting], ['Approved', won.length], ['Patient savings', money(savings)]] as const).map(([l, v]) => (
          <div key={l}>
            <span>{l}</span>
            <strong className="num">{v}</strong>
          </div>
        ))}
      </div>

      <div className="caselist">
        {cases.length === 0 && <p className="empty">No cases yet. Start one with New case.</p>}
        {cases.map((c) => {
          const d = caseDeadline(c);
          return (
            <button key={c.id} className="caserow" onClick={() => navigate({ name: 'case', id: c.id })}>
              <div className="row" style={{ flexWrap: 'nowrap', gap: 12 }}>
                <Avatar name={c.patient.name} />
                <div>
                  <div style={{ fontWeight: 680 }}>{c.patient.name}</div>
                  <div className="small muted">{c.therapist.name} &middot; {c.patient.payer}</div>
                </div>
              </div>
              <div className="small muted hide-s">{ruleFor(c.patient.state).name} &middot; {c.needs.specs.join(', ')}</div>
              <div className="small hide-s num">
                {d && c.status === 'Filed' &&
                  (d.left >= 0 ? <span className="muted">{d.left} business days left</span> : <span style={{ color: 'var(--red)' }}>Overdue</span>)}
              </div>
              <StatusPill status={c.status} />
              <ChevronRight size={16} className="go hide-s" />
            </button>
          );
        })}
      </div>
      <div className="row" style={{ marginTop: 12, justifyContent: 'flex-end' }}>
        <button className="btn link" onClick={reset}><RotateCcw size={13} /> Reset demo data</button>
      </div>
    </>
  );
}
