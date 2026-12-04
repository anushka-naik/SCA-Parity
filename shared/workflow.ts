import { askRate } from './catalog.ts';
import { fmtDate } from './packet.ts';
import { hash, analyzeNetwork } from './network.ts';
import { isValidNpi } from './npi.ts';
import { buildRoutes } from './routes.ts';
import { ruleFor } from './rules.ts';
import type { Case, CaseEvent, EventKind } from './types.ts';

const money = (n: number) => '$' + Math.round(n).toLocaleString('en-US');

export type CaseAction =
  | { type: 'insurer_approved' }
  | { type: 'insurer_denied' }
  | { type: 'deadline_passed' }
  | { type: 'log_session' }
  | { type: 'renew' }
  | { type: 'ladder_step'; index: number };

export class WorkflowError extends Error {}

const event = (kind: EventKind, label: string, detail?: string, t = Date.now()): CaseEvent => ({ t, kind, label, detail });

/** Steps a wizard draft must complete before filing. Returns '' when ready. */
export function filingBlocker(c: Case, step: number): string {
  if (step >= 1) {
    if (!c.patient.name.trim()) return 'Add the patient’s name';
    if (!/^\d{5}$/.test(c.patient.zip)) return 'Add a 5-digit ZIP code';
    if (!(c.therapist.fee > 0)) return 'Add the session fee';
    if (!c.benefits) return 'Check benefits to continue';
  }
  if (step >= 2) {
    if (!c.needs.specs.length) return 'Pick at least one clinical need';
    if (c.needs.format === 'inperson' && !c.needs.reason.trim()) return 'Say why in-person care is needed';
  }
  if (step >= 3 && !analyzeNetwork(c).complete) return 'Run the network check to continue';
  if (step >= 4 && !c.routeKey) return 'Choose a route';
  // The therapist is only needed to file: the request has to name who it covers.
  // Their attestation is optional; without it the packet says the clinical facts are self-reported.
  if (step >= 5) {
    if (!c.therapist.name.trim()) return 'Add the therapist’s name';
    if (!isValidNpi(c.therapist.npi)) return 'Enter the therapist’s 10-digit NPI';
    if (!c.signatures.patient) return 'Authorize the request to file it';
  }
  return '';
}

/** Files a completed draft: validates, stamps, and writes the opening timeline. */
export function fileCase(draft: Case, now = Date.now()): Case {
  const block = filingBlocker(draft, 5);
  if (block) throw new WorkflowError(block);
  const rule = ruleFor(draft.patient.state);
  const route = buildRoutes(draft).find((r) => r.key === draft.routeKey)!;
  const a = analyzeNetwork(draft, now);
  const b = draft.benefits!;
  const byHand = (draft.directory ?? []).filter((x) => x.match && x.outcome && x.manual).length;
  return {
    ...draft,
    status: 'Filed',
    filedAt: now,
    updatedAt: now,
    request: { ...draft.request, rate: draft.request.rate ?? askRate(draft) },
    events: [
      event('b', 'Benefits checked', `${draft.patient.payer}: OON deductible ${money(b.ded)}, coinsurance ${Math.round(b.coins * 100)}% (${b.source})`, now - 2),
      event('b', 'Network evidence collected', `${a.contacted} contacted, ${a.within} could meet the standard${byHand ? `. ${byHand} result${byHand > 1 ? 's' : ''} entered by hand` : ''}`, now - 1),
      event('b', `Request filed with ${draft.patient.payer}`, `${route.title}${route.key === 'state' ? ' under ' + rule.cite : ''}. Sent to behavioral health utilization management.`, now),
    ],
  };
}

/** Applies an insurer outcome or a follow-up step. Pure: returns a new case. */
export function applyAction(input: Case, action: CaseAction, now = Date.now()): Case {
  const c: Case = structuredClone(input);
  const rule = ruleFor(c.patient.state);
  const push = (kind: EventKind, label: string, detail?: string) => c.events.push(event(kind, label, detail, now));
  const need = (ok: boolean, msg: string) => {
    if (!ok) throw new WorkflowError(msg);
  };

  switch (action.type) {
    case 'insurer_approved': {
      need(['Filed', 'Denied', 'Appeal', 'Escalated'].includes(c.status), 'Nothing to approve');
      // Approval signs the agreement at the rate proposed in the request.
      const rate = c.request.rate ?? askRate(c);
      const end = new Date(now);
      end.setMonth(end.getMonth() + (c.request.months || 6));
      c.agreement = { rate, auth: 'SCA-' + String(hash(c.id)).slice(0, 7), total: c.request.sessions || 24, used: 0, start: now, end: end.getTime() };
      c.request.rate = rate;
      c.status = 'Active';
      push('g', `${c.patient.payer} approved at ${money(rate)} per session`, `Authorization ${c.agreement.auth}, ${c.agreement.total} sessions, ${fmtDate(now)} to ${fmtDate(end)}.`);
      break;
    }
    case 'insurer_denied': {
      need(c.status === 'Filed', 'Only a filed case can be denied');
      c.status = 'Denied';
      c.ladder = [
        { title: 'Internal appeal', detail: `Appeal to ${c.patient.payer} with the contact log and the denial reason rebutted.`, action: 'File appeal' },
        { title: 'External review', detail: 'An independent reviewer decides. The insurer must follow the result.', action: 'Request review' },
        { title: 'State complaint', detail: `File with ${rule.regulator.name} citing ${rule.cite || 'network adequacy rules'}.`, action: 'File complaint' },
      ];
      push('r', `${c.patient.payer} denied the request`, 'They say the network is adequate. Our evidence says otherwise.');
      break;
    }
    case 'deadline_passed': {
      need(c.status === 'Filed', 'Only a filed case can pass its deadline');
      c.status = 'Escalated';
      c.ladder = [
        { title: 'Formal grievance to insurer', detail: 'Notes the missed deadline and asks for a decision within 2 business days.', action: 'Send grievance' },
        { title: 'State complaint', detail: `File with ${rule.regulator.name}. A missed legal deadline is strong grounds.`, action: 'File complaint' },
      ];
      push('r', 'Deadline passed with no answer', rule.clock ? `${c.patient.payer} missed the ${rule.clock.n}-business-day deadline.` : 'No answer by our follow-up date.');
      break;
    }
    case 'log_session': {
      const a = c.agreement;
      need(c.status === 'Active' && !!a && a.used < a.total, 'No sessions left on the agreement');
      a!.used++;
      push('b', `Session ${a!.used} claim filed`, `CPT ${c.therapist.cpt} at $${a!.rate.toFixed(2)}. Patient pays ${money(c.benefits?.copay ?? 0)}.`);
      break;
    }
    case 'renew': {
      need(c.status === 'Active' && !!c.agreement, 'No active agreement');
      const add = c.request.sessions || 24;
      c.agreement!.total += add;
      push('g', 'Renewal approved', `${add} more sessions added.`);
      break;
    }
    case 'ladder_step': {
      const step = c.ladder?.[action.index];
      need(!!step && !step.done && (action.index === 0 || !!c.ladder![action.index - 1].done), 'Finish the previous step first');
      step!.done = 'Filed ' + fmtDate(now);
      if (c.status === 'Denied') c.status = 'Appeal';
      push('o', `${step!.title} filed`, step!.detail);
      break;
    }
  }
  c.updatedAt = now;
  return c;
}
