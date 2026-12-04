import { hash, rng } from './network.ts';
import type { RouteKey } from './types.ts';

/**
 * Outcome analytics: which tactics go with approvals. Shown on an illustrative
 * dataset until real decisions accumulate.
 * It compares approval with and without each factor. That is association, not
 * cause: strong cases tend to use several tactics at once.
 */

export type FactorKey = 'log' | 'note' | 'cited' | 'ghost' | 'scores' | 'continuity';

export const FACTORS: { key: FactorKey; label: string; detail: string; phrase: string }[] = [
  { key: 'log', label: '10+ contact attempts', detail: 'Every fitting listing contacted and timestamped' , phrase: 'a contact log of 10+ attempts' },
  { key: 'cited', label: 'Cited state rule', detail: 'Filed on the statutory route, with the clock' , phrase: 'a cited state access rule' },
  { key: 'note', label: 'Therapist’s written reason', detail: 'Why in-person or specialized care is needed' , phrase: 'the therapist’s written clinical reason' },
  { key: 'continuity', label: 'Ongoing care', detail: 'Six or more sessions already completed' , phrase: 'ongoing care with the therapist' },
  { key: 'ghost', label: 'Directory errors logged', detail: 'Listings that said they were not in network' , phrase: 'documented directory errors' },
  { key: 'scores', label: 'Symptom scores', detail: 'Standard symptom scores in the summary' , phrase: 'PHQ-9 or GAD-7 scores' },
];

export const ROUTE_NAMES: Record<RouteKey, string> = {
  state: 'State access referral',
  sca: 'Single Case Agreement',
  gap: 'Network gap exception',
  nsa: 'Directory error protection',
  oon: 'Out-of-network claim',
};

export interface Outcome {
  payer: string;
  route: RouteKey;
  /** true approved, false denied, null still pending or closed another way */
  approved: boolean | null;
  days: number | null;
  savings: number;
  factors: Record<FactorKey, boolean>;
}

/* ---------- Illustrative dataset ---------- */

const PAYERS = ['Aetna', 'Cigna', 'UnitedHealthcare', 'Anthem Blue Cross'];
const ROUTE_MIX: [RouteKey, number][] = [['state', 0.36], ['sca', 0.42], ['gap', 0.14], ['nsa', 0.08]];
const BASE: Record<RouteKey, number> = { state: 0.36, sca: 0.22, gap: 0.16, nsa: 0.28, oon: 0.1 };
const LIFT: Record<FactorKey, number> = { log: 0.26, cited: 0.1, note: 0.15, continuity: 0.11, ghost: 0.07, scores: 0.03 };
const SHARE: Record<FactorKey, number> = { log: 0.58, cited: 0, note: 0.62, continuity: 0.55, ghost: 0.3, scores: 0.7 };
const PAYER_SHIFT: Record<string, number> = { Aetna: 0.04, Cigna: 0.02, UnitedHealthcare: -0.06, 'Anthem Blue Cross': -0.01 };

/** 240 fictional decided and pending requests, generated from a fixed seed. */
export const INSIGHTS_SEED = 'parity-insights-81';

export function sampleOutcomes(n = 240, seed = INSIGHTS_SEED): Outcome[] {
  const r = rng(hash(seed));
  const pick = <T,>(mix: [T, number][]) => {
    let x = r();
    for (const [k, p] of mix) if ((x -= p) < 0) return k;
    return mix[0][0];
  };
  return Array.from({ length: n }, () => {
    const route = pick(ROUTE_MIX);
    const payer = PAYERS[Math.floor(r() * PAYERS.length)];
    const factors = Object.fromEntries(
      FACTORS.map(({ key }) => [key, key === 'cited' ? route === 'state' : r() < SHARE[key]]),
    ) as Record<FactorKey, boolean>;
    const p = Math.min(0.95, BASE[route] + (PAYER_SHIFT[payer] ?? 0) + FACTORS.reduce((s, { key }) => s + (factors[key] ? LIFT[key] : 0), 0));
    const pending = r() < 0.12;
    const approved = pending ? null : r() < p;
    const days = pending ? null : Math.round((route === 'state' ? 5 : 9) + r() * (route === 'state' ? 9 : 22));
    const savings = Math.round(1800 + r() * 1700);
    if (approved) r(); // reserved draw: keeps the published sample numbers stable
    return {
      payer, route, approved, days,
      savings,
      factors,
    };
  });
}

/* ---------- Analysis ---------- */

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const rate = (rows: Outcome[]) => {
  const d = rows.filter((x) => x.approved !== null);
  return { n: d.length, approved: d.filter((x) => x.approved).length, pct: d.length ? Math.round((d.filter((x) => x.approved).length / d.length) * 100) : null };
};

export function analyze(rows: Outcome[]) {
  const decided = rows.filter((x) => x.approved !== null);
  const won = decided.filter((x) => x.approved);
  const factors = FACTORS.map((f) => {
    const w = rate(rows.filter((x) => x.factors[f.key]));
    const wo = rate(rows.filter((x) => !x.factors[f.key]));
    return { ...f, with: w, without: wo, lift: w.pct != null && wo.pct != null ? w.pct - wo.pct : null };
  }).sort((a, b) => (b.lift ?? -99) - (a.lift ?? -99));
  const byRoute = (Object.keys(ROUTE_NAMES) as RouteKey[])
    .map((k) => ({ key: k, name: ROUTE_NAMES[k], ...rate(rows.filter((x) => x.route === k)) }))
    .filter((x) => x.n > 0)
    .sort((a, b) => (b.pct ?? 0) - (a.pct ?? 0));
  const byPayer = [...new Set(rows.map((x) => x.payer))]
    .map((p) => {
      const rs = rows.filter((x) => x.payer === p);
      return {
        payer: p, ...rate(rs), total: rs.length,
        days: median(rs.flatMap((x) => (x.days != null && x.approved ? [x.days] : []))),
      };
    })
    .sort((a, b) => (b.pct ?? 0) - (a.pct ?? 0));
  // Approval by how many tactics a request used.
  const used = (x: Outcome) => FACTORS.filter((f) => x.factors[f.key]).length;
  const byCount = [
    ['0–1', (k: number) => k <= 1], ['2', (k: number) => k === 2], ['3', (k: number) => k === 3], ['4', (k: number) => k === 4], ['5+', (k: number) => k >= 5],
  ].map(([label, test]) => ({ label: label as string, ...rate(rows.filter((x) => (test as (k: number) => boolean)(used(x)))) }));
  // Decided requests by week to decision.
  const byWeek = [
    ['Week 1', 1, 7], ['Week 2', 8, 14], ['Week 3', 15, 21], ['Week 4', 22, 28], ['Week 5+', 29, 999],
  ].map(([label, lo, hi]) => {
    const rs = decided.filter((x) => x.days != null && x.days >= (lo as number) && x.days <= (hi as number));
    return { label: label as string, n: rs.length, approved: rs.filter((x) => x.approved).length };
  });
  return {
    total: rows.length,
    pending: rows.length - decided.length,
    byCount,
    byWeek,
    decided: decided.length,
    approvalPct: decided.length ? Math.round((won.length / decided.length) * 100) : null,
    medianDays: median(won.flatMap((x) => (x.days != null ? [x.days] : []))),
    avgSavings: won.length ? Math.round(won.reduce((s, x) => s + x.savings, 0) / won.length) : null,
    factors,
    byRoute,
    byPayer,
  };
}

