import { allowedAmount } from './catalog.ts';
import type { Case } from './types.ts';

/** Sessions used for every projection: the number in the request (24 by default). */
export const projectedSessions = (c: Pick<Case, 'request'>): number => c.request.sessions || 24;

export interface SessionPoint {
  /** Session number, 1-based. */
  n: number;
  /** What the patient pays for this session out of network. */
  oon: number;
  /** Running totals for the patient. */
  oonTotal: number;
  innTotal: number;
}

export interface Estimate {
  /** Patient total for n sessions paying out of network. */
  oonTotal: number;
  /** Patient total for n sessions at in-network copay. */
  innTotal: number;
  saved: number;
  /** Patient cost per session before the out-of-network deductible is met. */
  before: number;
  /** Patient cost per session once the deductible is met. */
  after: number;
  copay: number;
  n: number;
  allowed: number;
  /** First session fully past the deductible, or null if it is never met. */
  dedMetAt: number | null;
  /** First session where the out-of-pocket maximum is reached, or null. */
  oopMetAt: number | null;
  series: SessionPoint[];
}

/**
 * Patient cost of n sessions out of network vs at in-network cost sharing.
 * Out of network the patient pays the therapist's fee; the plan pays the
 * allowed amount minus the patient's cost sharing (deductible, then
 * coinsurance) until the out-of-pocket maximum is reached. The gap between
 * the fee and the allowed amount (the balance bill) never counts toward it.
 * Deductible already met is assumed to count toward the out-of-pocket max.
 */
export function estimate(c: Pick<Case, 'benefits' | 'therapist' | 'patient' | 'request'>, n = projectedSessions(c)): Estimate | null {
  const b = c.benefits;
  if (!b) return null;
  const fee = Number(c.therapist.fee) || 0;
  const allowed = Math.min(allowedAmount(c), fee || allowedAmount(c));
  let dedLeft = Math.max(0, b.ded - b.met);
  let oopLeft = b.oop > 0 ? Math.max(0, b.oop - b.met) : Infinity;
  let oonTotal = 0;
  let dedMetAt: number | null = dedLeft === 0 ? 1 : null;
  let oopMetAt: number | null = null;
  const series: SessionPoint[] = [];

  for (let i = 1; i <= n; i++) {
    let cost = fee;
    if (b.hasOON) {
      const toDed = Math.min(allowed, dedLeft);
      dedLeft -= toDed;
      const share = Math.min(oopLeft, toDed + (allowed - toDed) * b.coins);
      oopLeft -= share;
      cost = fee - (allowed - share);
      if (dedMetAt == null && dedLeft === 0 && toDed < allowed) dedMetAt = i;
      if (oopMetAt == null && oopLeft === 0) oopMetAt = i;
    }
    oonTotal += cost;
    series.push({ n: i, oon: cost, oonTotal, innTotal: b.copay * i });
  }

  const innTotal = b.copay * n;
  return {
    oonTotal,
    innTotal,
    saved: oonTotal - innTotal,
    before: series[0]?.oon ?? fee,
    after: b.hasOON ? fee - allowed * (1 - b.coins) : fee,
    copay: b.copay,
    n,
    allowed,
    dedMetAt: b.hasOON ? dedMetAt : null,
    oopMetAt,
    series,
  };
}
