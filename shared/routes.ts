import { estimate } from './estimate.ts';
import { analyzeNetwork } from './network.ts';
import { NSA, ruleFor } from './rules.ts';
import type { Case, RouteKey } from './types.ts';

export type Strength = 'Strong' | 'Good' | 'Possible' | 'Protective' | 'Fallback' | 'Not available';

export interface Route {
  key: RouteKey;
  title: string;
  strength: Strength;
  why: string;
  cite: string;
  url: string;
  clock?: { n: number; label: string } | null;
  /** Shown for information only, not selectable as the filing route. */
  infoOnly?: boolean;
  disabled?: boolean;
}

const money = (n: number) => '$' + Math.round(n).toLocaleString('en-US');

/** Ranks the ways to ask for in-network pricing for this case. */
export function buildRoutes(c: Case): Route[] {
  const rule = ruleFor(c.patient.state);
  const a = analyzeNetwork(c);
  const selfFunded = c.patient.plan === 'self';
  const list: Route[] = [];

  if (rule.route) {
    list.push({
      key: 'state',
      title: rule.route,
      strength: selfFunded ? 'Not available' : a.inadequate ? 'Strong' : 'Possible',
      disabled: selfFunded,
      why: selfFunded
        ? 'Self-funded employer plans are usually outside state insurance law.'
        : (a.inadequate ? `Your evidence shows ${c.patient.payer} cannot meet the ${rule.name} standard. ` : '') + rule.remedy,
      cite: rule.cite,
      url: rule.url,
      clock: rule.clock,
    });
  }

  list.push({
    key: 'sca',
    title: 'Single Case Agreement',
    strength: a.inadequate ? 'Strong' : 'Possible',
    why: 'The therapist and the insurer agree on a rate for this patient only, and the patient pays in-network cost sharing. Works in every state and plan type, at the insurer’s discretion.',
    cite: 'Insurer SCA policy',
    url: '',
  });

  list.push({
    key: 'gap',
    title: 'Network gap exception',
    strength: a.inadequate ? 'Good' : 'Possible',
    why: 'The insurer applies in-network cost sharing to out-of-network claims because its network has a gap. Must be approved before sessions are billed.',
    cite: 'Insurer gap exception policy',
    url: '',
  });

  if (a.ghosts) {
    list.push({
      key: 'nsa',
      title: 'Directory error protection',
      strength: 'Protective',
      infoOnly: true,
      why: `${a.ghosts} listed therapist${a.ghosts > 1 ? 's' : ''} said they are not in network. If a patient books someone the directory lists wrongly, federal law caps their cost at in-network sharing. We saved a dated copy of the directory.`,
      cite: NSA.cite,
      url: NSA.url,
    });
  }

  const e = estimate(c);
  const hasOON = !!c.benefits?.hasOON;
  list.push({
    key: 'oon',
    title: 'Out-of-network reimbursement',
    strength: hasOON ? 'Fallback' : 'Not available',
    infoOnly: true,
    disabled: !hasOON,
    why: hasOON && e ? `If nothing else works: about ${money(e.after)} per session after the deductible, filed as a claim.` : 'This plan has no out-of-network benefits.',
    cite: '',
    url: '',
  });

  return list;
}

export function bestRoute(c: Case): RouteKey {
  const list = buildRoutes(c);
  return (list.find((r) => r.key === 'state' && r.strength === 'Strong') ?? list.find((r) => r.key === 'sca')!).key;
}
