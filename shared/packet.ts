import { addBusinessDays, businessDaysBetween, fromIso } from './calendar.ts';
import { askRate, gadBand, phqBand } from './catalog.ts';
import { OUTCOME_LABELS, analyzeNetwork } from './network.ts';
import { buildRoutes } from './routes.ts';
import { ruleFor } from './rules.ts';
import type { Case } from './types.ts';

export const fmtDate = (d: Date | number) => new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
export const fmtLong = (d: Date | number) =>
  new Date(d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
export const fmtStamp = (d: Date | number) =>
  new Date(d).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/** The therapist's name, or a placeholder while the patient hasn't named one. */
export const therapistName = (c: Pick<Case, 'therapist'>) => c.therapist.name.trim() || 'the treating therapist';

/** Shown when the clinician hasn't attested: the clinical facts come from the member. */
export const SELF_REPORTED = 'Clinical information was provided by the member from their own health records and has not been attested by the treating clinician.';

/** Clinical summary built only from case facts (used when none is written). */
const needsLanguage = (c: Case) => !!c.needs.language && c.needs.language !== 'English';
const needsDistance = (c: Case) => c.needs.format === 'inperson' && !!c.needs.maxMiles;

export function defaultSummary(c: Case): string {
  const n = c.needs;
  const bits: string[] = [];
  if (n.phq != null) bits.push(`PHQ-9 of ${n.phq} (${phqBand(n.phq).toLowerCase()})`);
  if (n.gad != null) bits.push(`GAD-7 of ${n.gad} (${gadBand(n.gad).toLowerCase()})`);
  const parts = [
    `${c.patient.name} needs ${n.specs.join(' and ')} treatment${bits.length ? ', with a ' + bits.join(' and a ') : ''}.`,
    n.sessions ? `${c.therapist.name.trim() || 'Their therapist'} has completed ${n.sessions} sessions with them, and interrupting care would set back progress.` : '',
    n.format === 'inperson' && n.reason ? n.reason : '',
    needsLanguage(c) ? `Treatment needs to be delivered in ${n.language}.` : '',
  ];
  return parts.filter(Boolean).join(' ');
}

export interface Packet {
  title: string;
  ask: string;
  inadequacyLine: string;
  request: [string, string][];
  summary: string;
  /** Set when the clinician hasn't attested the clinical facts. */
  selfReported: string;
  evidenceLine: string;
  evidence: { name: string; result: string; at: string }[];
  basis: string;
  attachments: string[];
}

/** Everything the request letter says, as data. The UI and text export render it. */
export function buildPacket(c: Case): Packet {
  const rule = ruleFor(c.patient.state);
  const a = analyzeNetwork(c);
  const routes = buildRoutes(c);
  const rt = routes.find((r) => r.key === c.routeKey) ?? routes[0];
  const start = new Date(c.filedAt ?? Date.now());
  const end = new Date(start);
  end.setMonth(end.getMonth() + (c.request.months || 6));
  const rate = c.request.rate ?? askRate(c);
  const first = c.patient.name.split(' ')[0];
  const ask =
    rt.key === 'state'
      ? `approve a referral to ${therapistName(c)} at in-network cost sharing under ${rule.cite}${rule.clock ? `, and respond within ${rule.clock.n} business days` : ''}`
      : rt.key === 'gap'
        ? `grant a network gap exception so ${therapistName(c)}’s services are covered at in-network cost sharing`
        : `enter a Single Case Agreement with ${therapistName(c)} so ${first} can continue care at in-network cost sharing`;
  const ev = (c.directory ?? []).filter((x) => x.match && x.outcome);
  return {
    title: `${rt.title} for ${c.patient.name}`,
    ask: `We ask ${c.patient.payer} to ${ask}.`,
    inadequacyLine: a.inadequate ? `Our search shows the network cannot provide a suitable appointment within ${a.std.label}.` : '',
    request: [
      ['Service', `CPT ${c.therapist.cpt}, individual psychotherapy (${c.therapist.cpt === '90837' ? '60' : '45'} min)`],
      ['Sessions', `${c.request.sessions} sessions, ${fmtDate(start)} to ${fmtDate(end)}`],
      ['Proposed rate', `$${rate.toFixed(2)} per session`],
      ['Member cost', 'In-network cost sharing'],
    ],
    summary: c.summary.trim() || defaultSummary(c),
    selfReported: c.signatures.therapist ? '' : SELF_REPORTED,
    evidenceLine: `${a.listed} listings near ${c.patient.zip}; ${a.treat} list ${c.needs.specs.join(' or ')}${needsLanguage(c) ? `; ${a.lang} also speak ${c.needs.language}` : ''}${needsDistance(c) ? `; ${a.near} within ${c.needs.maxMiles} miles` : ''}; ${a.contacted} contacted; ${a.reach} reachable; ${a.acc} taking patients for this need; ${a.within} within the standard.${c.snapshotAt ? ` Directory snapshot ${fmtStamp(c.snapshotAt)}.` : ''}`,
    evidence: ev.map((x) => ({
      name: `${x.name}, ${x.cred}`,
      result: OUTCOME_LABELS[x.outcome!] + (x.appt ? ` (${fmtDate(fromIso(x.appt))})` : '') + (x.manual ? ', entered by hand' : ''),
      at: x.at ? fmtStamp(x.at) : '',
    })),
    basis:
      rt.key === 'state'
        ? `${rule.remedy} (${rule.cite}).`
        : `Network inadequacy for the member’s clinical needs; continuity of an established treatment relationship${c.needs.sessions ? ` (${c.needs.sessions} sessions completed)` : ''}.`,
    attachments: ['Contact record with timestamps', 'Directory snapshot', 'Member authorization', 'Clinician credentials'],
  };
}

export function packetText(c: Case): string {
  const p = buildPacket(c);
  return [
    `${therapistName(c)}, ${c.therapist.cred}  |  NPI ${c.therapist.npi || 'not yet entered'}  |  ${fmtLong(c.filedAt ?? Date.now())}`,
    `${c.patient.payer} Behavioral Health, Utilization Management`,
    `Re: ${p.title}`,
    '',
    [p.ask, p.inadequacyLine].filter(Boolean).join(' '),
    '',
    'REQUEST',
    ...p.request.map(([k, v]) => `${k}: ${v}`),
    '',
    'CLINICAL NEED',
    p.summary,
    ...(p.selfReported ? [p.selfReported] : []),
    '',
    'NETWORK EVIDENCE',
    p.evidenceLine,
    ...p.evidence.map((e) => `- ${e.name}: ${e.result}${e.at ? ` [${e.at}]` : ''}`),
    '',
    'BASIS',
    p.basis,
    '',
    'ATTACHMENTS',
    p.attachments.join('; '),
    '',
    c.signatures.therapist ? `Signed: ${therapistName(c)}, treating clinician (e-signed)` : `Treating clinician: ${therapistName(c)} (not attested)`,
    `Authorized: ${c.patient.name}, member${c.signatures.patient ? ' (e-signed)' : ''}`,
  ].join('\n');
}

export interface Deadline {
  due: Date;
  left: number;
  legal: boolean;
}

/** Legal response clock where the state has one, else our 10-business-day follow-up. */
export function caseDeadline(c: Case, now: Date | number = Date.now()): Deadline | null {
  if (!c.filedAt) return null;
  const rule = ruleFor(c.patient.state);
  const legal = !!rule.clock && c.patient.plan !== 'self';
  const due = addBusinessDays(c.filedAt, legal ? rule.clock!.n : 10);
  return { due, left: businessDaysBetween(now, due), legal };
}
