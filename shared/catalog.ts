import type { Case, Cpt, Credential } from './types.ts';

/**
 * Reference rates, each from a cited public source.
 * - Medicare CY2026 national non-facility amounts (CMS PFS, conversion factor
 *   33.4009). Clinical social workers, marriage and family therapists and
 *   mental health counselors are paid 75% of the fee schedule amount.
 * - Commercial national averages for 90837 (PayerPrice, Aug 2026). Only the
 *   figures the source states are listed; others fall back to Medicare.
 */
export const MEDICARE_SOURCE = 'https://www.cms.gov/medicare/physician-fee-schedule/search';
export const RATE_SOURCE = 'https://jotpsych.com/blog/what-your-90837-actually-pays';

export const MEDICARE: Record<Cpt, { doc: number; ther: number }> = {
  '90837': { doc: 167.0, ther: 125.25 },
  '90834': { doc: 113.9, ther: 85.43 },
};

export const PAYER_RATES: Record<string, Partial<Record<Cpt, number>>> = {
  Cigna: { '90837': 180.84 },
  UnitedHealthcare: { '90837': 138.6 },
};

/**
 * Payers. `stediId` is the payer ID used for real-time eligibility through
 * Stedi. Anthem has state-specific IDs, so it runs in sandbox until mapped.
 * `sandbox` is the benefit profile returned when no Stedi key is configured.
 */
export const PAYERS: Record<string, { stediId: string | null; sandbox: { copay: number; ded: number; met: number; coins: number; oop: number } }> = {
  Aetna: { stediId: '60054', sandbox: { copay: 30, ded: 1500, met: 400, coins: 0.3, oop: 6000 } },
  'Anthem Blue Cross': { stediId: null, sandbox: { copay: 25, ded: 2000, met: 0, coins: 0.4, oop: 7000 } },
  Cigna: { stediId: '62308', sandbox: { copay: 35, ded: 1000, met: 250, coins: 0.3, oop: 5000 } },
  UnitedHealthcare: { stediId: '87726', sandbox: { copay: 30, ded: 2500, met: 800, coins: 0.4, oop: 8000 } },
};
export const PAYER_NAMES = Object.keys(PAYERS);

export const CREDENTIALS: Credential[] = ['LCSW', 'LMHC', 'LMFT', 'PhD', 'PsyD'];

export const SPECIALTIES = [
  'Trauma and EMDR', 'DBT', 'OCD and ERP', 'Eating disorders', 'Perinatal',
  'Child and teen', 'LGBTQ+ affirming', 'Couples', 'Grief', 'Substance use',
];

export const LANGUAGES = ['English', 'Spanish', 'Mandarin', 'Hindi', 'Arabic', 'Korean'];

export const isDoctoral = (cred: Credential) => cred === 'PhD' || cred === 'PsyD';

export const medicareRate = (c: Pick<Case, 'therapist'>) =>
  MEDICARE[c.therapist.cpt][isDoctoral(c.therapist.cred) ? 'doc' : 'ther'];

export const payerRate = (c: Pick<Case, 'therapist' | 'patient'>): number | null =>
  PAYER_RATES[c.patient.payer]?.[c.therapist.cpt] ?? null;

/** Expected allowed amount for an out-of-network claim (estimate). */
export const allowedAmount = (c: Pick<Case, 'therapist' | 'patient'>) => payerRate(c) ?? medicareRate(c);

/** Lowest rate worth accepting: the higher of Medicare and the payer's average. */
export const floorRate = (c: Pick<Case, 'therapist' | 'patient'>) => Math.max(medicareRate(c), payerRate(c) ?? 0);

/** Opening ask: 30% above the floor, rounded to $5, never above the therapist's fee. */
export function askRate(c: Pick<Case, 'therapist' | 'patient'>): number {
  const f = floorRate(c);
  const fee = Number(c.therapist.fee) || 0;
  return Math.max(Math.round(f), Math.min(fee, Math.round((f * 1.3) / 5) * 5));
}

export function phqBand(v: number | null): string {
  if (v == null || Number.isNaN(v)) return '';
  if (v <= 4) return 'Minimal';
  if (v <= 9) return 'Mild';
  if (v <= 14) return 'Moderate';
  if (v <= 19) return 'Moderately severe';
  return 'Severe';
}

export function gadBand(v: number | null): string {
  if (v == null || Number.isNaN(v)) return '';
  if (v <= 4) return 'Minimal';
  if (v <= 9) return 'Mild';
  if (v <= 14) return 'Moderate';
  return 'Severe';
}
