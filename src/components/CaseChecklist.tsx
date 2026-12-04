import { AlertCircle, ArrowRight, Check, ClipboardList, FileHeart, Gavel, HeartPulse, PenLine, Radar, RotateCcw, ShieldCheck, UserRound, Wallet } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { askRate, gadBand, MEDICARE_SOURCE, payerRate, phqBand } from '../../shared/catalog.ts';
import { estimate } from '../../shared/estimate.ts';
import { isValidNpi } from '../../shared/npi.ts';
import { analyzeNetwork } from '../../shared/network.ts';
import { fmtStamp } from '../../shared/packet.ts';
import { buildRoutes } from '../../shared/routes.ts';
import { ruleFor } from '../../shared/rules.ts';
import type { Case } from '../../shared/types.ts';
import { money, money2 } from '../ui.tsx';

type Status = 'ok' | 'warn' | 'optional';
interface Item {
  key: string;
  icon: typeof Check;
  title: string;
  detail: ReactNode;
  status: Status;
  /** Short label shown when an item isn't a plain check. */
  note?: string;
}

/** Everything the request rests on, read from the case as it stands right now. */
function itemsFor(c: Case): Item[] {
  const b = c.benefits;
  const e = estimate(c);
  const a = analyzeNetwork(c);
  const rule = ruleFor(c.patient.state);
  const route = buildRoutes(c).find((r) => r.key === c.routeKey);
  const attempts = (c.directory ?? []).reduce((n, x) => n + (x.match ? (x.attempts?.length ?? (x.at ? 1 : 0)) : 0), 0);
  const scores = [
    c.needs.phq != null ? `PHQ-9 ${c.needs.phq} (${phqBand(c.needs.phq).toLowerCase()})` : '',
    c.needs.gad != null ? `GAD-7 ${c.needs.gad} (${gadBand(c.needs.gad).toLowerCase()})` : '',
  ].filter(Boolean);
  const therapistOk = !!c.therapist.name.trim() && isValidNpi(c.therapist.npi);
  const rate = c.request.rate ?? askRate(c);

  return [
    {
      key: 'coverage',
      icon: ShieldCheck,
      title: 'Insurance coverage',
      detail: b ? <>{c.patient.payer} · in-network copay {money(b.copay)} · checked {fmtStamp(b.checkedAt)}{b.seal ? ' · sealed' : ''}</> : 'Benefits not checked',
      status: b ? 'ok' : 'warn',
    },
    {
      key: 'case',
      icon: ClipboardList,
      title: 'Case file',
      detail: <>{c.patient.name || 'Patient'} · {rule.name} · ZIP {c.patient.zip} · {c.request.sessions} sessions over {c.request.months} months</>,
      status: 'ok',
    },
    {
      key: 'therapist',
      icon: UserRound,
      title: 'Your therapist',
      detail: therapistOk
        ? <>{c.therapist.name}, {c.therapist.cred} · NPI {c.therapist.npi}{c.therapist.verified ? ' · matched in the NPI registry' : ''}</>
        : 'Add their name and NPI before filing',
      status: therapistOk ? 'ok' : 'warn',
      note: therapistOk ? undefined : 'Needed',
    },
    {
      key: 'needs',
      icon: FileHeart,
      title: 'Clinical needs',
      detail: <>{c.needs.specs.join(', ')}{c.needs.format === 'inperson' ? ' · in person' : ' · telehealth is fine'}{c.needs.maxMiles && c.needs.format === 'inperson' ? ` within ${c.needs.maxMiles} mi` : ''}{c.needs.reason ? ' · reason on file' : ''}</>,
      status: 'ok',
    },
    {
      key: 'scores',
      icon: HeartPulse,
      title: 'Mental health assessments',
      detail: scores.length || c.needs.sessions
        ? <>{scores.join(' · ')}{c.needs.sessions ? `${scores.length ? ' · ' : ''}${c.needs.sessions} sessions completed` : ''}</>
        : 'No symptom scores added. They strengthen the request.',
      status: scores.length ? 'ok' : 'optional',
      note: scores.length ? undefined : 'Optional',
    },
    {
      key: 'evidence',
      icon: Radar,
      title: 'Evidence log',
      detail: <>{a.contacted} in-network providers contacted · {attempts} timestamped attempts · {a.within} could see them in time{c.snapshotAt ? ` · directory saved ${fmtStamp(c.snapshotAt)}` : ''}</>,
      status: a.complete ? 'ok' : 'warn',
    },
    {
      key: 'law',
      icon: Gavel,
      title: 'State law and codes',
      detail: rule.cite
        ? <>{rule.cite}{rule.std ? ` · standard: ${rule.std.label}` : ''}{rule.clock && c.patient.plan !== 'self' ? ` · insurer must answer within ${rule.clock.n} business days` : ''}</>
        : <>No state access rule on file for {rule.name}. Filed under the insurer&rsquo;s own policy.</>,
      status: 'ok',
    },
    {
      key: 'route',
      icon: ArrowRight,
      title: 'Request type',
      detail: <>{route?.title ?? 'Not chosen'}{route?.strength ? ` · ${route.strength.toLowerCase()} case` : ''}</>,
      status: route ? 'ok' : 'warn',
    },
    {
      key: 'cost',
      icon: Wallet,
      title: 'Cost and rate',
      detail: e
        ? <>Proposed {money2(rate)} per session ({payerRate(c) ? `${c.patient.payer} average` : <a href={MEDICARE_SOURCE} target="_blank" rel="noreferrer">Medicare 2026</a>} based) · saves the patient {money(e.saved)}</>
        : `Proposed ${money2(rate)} per session`,
      status: 'ok',
    },
    {
      key: 'sign',
      icon: PenLine,
      title: 'Signatures',
      detail: <>
        Patient authorization {c.signatures.patient ? 'signed' : 'needed'} · therapist attestation {c.signatures.therapist ? 'signed' : 'not added (optional)'}
      </>,
      status: c.signatures.patient ? 'ok' : 'warn',
      note: c.signatures.patient ? undefined : 'Needed',
    },
  ];
}

const STEP_MS = 420;

/** Checks the case off one item at a time, then hands over to the packet. */
export function CaseChecklist({ c, onOpenPacket }: { c: Case; onOpenPacket: () => void }) {
  const items = itemsFor(c);
  const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [shown, setShown] = useState(reduce ? items.length : 0);
  useEffect(() => {
    if (shown >= items.length) return;
    const t = setTimeout(() => setShown((n) => n + 1), shown === 0 ? 250 : STEP_MS);
    return () => clearTimeout(t);
  }, [shown, items.length]);

  const done = shown >= items.length;
  const open = items.filter((x) => x.status === 'warn');
  const ready = items.filter((x) => x.status !== 'warn').length;

  return (
    <div className="ck card">
      <div className="ck-head">
        <div>
          <h2>Your case</h2>
          <p>{done ? (open.length ? `${ready} of ${items.length} ready · ${open.length} to finish before filing` : `All ${items.length} parts are in place`) : 'Gathering everything the insurer will see…'}</p>
        </div>
        <div className="ck-meter" style={{ ['--p' as string]: shown / items.length }} aria-hidden="true">
          <span>{Math.round((Math.min(shown, items.length) / items.length) * 100)}%</span>
        </div>
      </div>

      <ol className="ck-list">
        {items.map((x, i) => {
          const state = i < shown ? x.status : i === shown ? 'checking' : 'pending';
          const I = x.icon;
          return (
            <li key={x.key} className={`ck-item ${state}`}>
              <span className="ck-mark" aria-hidden="true">
                {state === 'ok' ? <Check size={14} strokeWidth={3} /> : state === 'warn' ? <AlertCircle size={15} /> : state === 'optional' ? <span className="ck-dash" /> : state === 'checking' ? <span className="spin" /> : null}
              </span>
              <span className="ck-icon"><I size={16} /></span>
              <div className="ck-body">
                <strong>{x.title}{i < shown && x.note && <em className={x.status}>{x.note}</em>}</strong>
                <small>{i < shown ? x.detail : state === 'checking' ? 'Checking…' : ' '}</small>
              </div>
            </li>
          );
        })}
      </ol>

      <div className={`ck-foot ${done ? 'in' : ''}`}>
        <div className={`ck-verdict ${open.length ? 'warn' : 'ok'}`}>
          {open.length ? <AlertCircle size={18} /> : <Check size={18} strokeWidth={3} />}
          <span>{open.length ? `Finish ${open.map((x) => x.title.toLowerCase()).join(' and ')} to file.` : 'Your case is ready to file.'}</span>
        </div>
        <div className="row">
          <button className="btn link sm" onClick={() => setShown(0)}><RotateCcw size={13} /> Replay</button>
          <button className="btn sm" onClick={onOpenPacket}>View request packet <ArrowRight size={14} /></button>
        </div>
      </div>
    </div>
  );
}
