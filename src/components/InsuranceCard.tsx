import { CheckCircle2 } from 'lucide-react';
import type { Case, PlanType } from '../../shared/types.ts';

const SKIN: Record<string, string> = { Aetna: 'aetna', Cigna: 'cigna', 'Anthem Blue Cross': 'anthem', UnitedHealthcare: 'uhc' };
const PLAN: Record<PlanType, string> = { fully: 'Fully insured', indiv: 'Individual', self: 'Self-funded', unsure: 'Plan type unknown' };

/** The member's card, drawn from what has been entered. Re-mounts on payer change so it animates in. */
export function InsuranceCard({ d, stateName }: { d: Case; stateName: string }) {
  const p = d.patient;
  const verified = !!d.benefits;
  const id = p.memberId.trim();
  return (
    <div className="icard-wrap">
      <div key={p.payer} className={`icard ${SKIN[p.payer] ?? ''} ${verified ? 'verified' : ''}`} aria-label={`${p.payer} insurance card`}>
        <div className="icard-top">
          <span style={{ background: 'none', padding: 0, fontSize: 15 }}>{p.payer}</span>
          <span>{d.noOON ? 'HMO' : 'PPO'}</span>
        </div>
        <div className="row between" style={{ alignItems: 'flex-end' }}>
          <div className="icard-id">
            <small>Member ID</small>
            {id ? `•••• ${id.slice(-4)}` : '•••• ••••'}
          </div>
          <div className="icard-chip" aria-hidden="true" />
        </div>
        <div className="icard-bottom">
          <span className="icard-name"><small>Member</small>{p.name.trim() || 'Patient name'}</span>
          <span style={{ textAlign: 'right' }}><small>Plan</small>{PLAN[p.plan]} · {p.state === 'OT' ? 'US' : p.state}</span>
        </div>
      </div>
      {verified ? (
        <span className="verified-chip" key={d.benefits!.checkedAt}>
          <CheckCircle2 size={14} /> Benefits verified{d.benefits!.source === 'sandbox' ? ' (sandbox)' : ''}
        </span>
      ) : (
        <span className="tiny">Checked against {stateName} rules and the plan&rsquo;s benefits.</span>
      )}
    </div>
  );
}
