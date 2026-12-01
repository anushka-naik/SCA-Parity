import { PAYERS } from '../../shared/catalog.ts';
import { sandboxBenefits } from '../../shared/factory.ts';
import type { Benefits } from '../../shared/types.ts';

const STEDI_URL = 'https://healthcare.us.stedi.com/2024-04-01/change/medicalnetwork/eligibility/v3';

export interface EligibilityRequest {
  caseId: string;
  payer: string;
  noOON: boolean;
  patientName: string;
  memberId: string;
  dob: string; // YYYY-MM-DD
  providerNpi: string;
}

interface BenefitInfo {
  code?: string;
  serviceTypeCodes?: string[];
  inPlanNetworkIndicatorCode?: string;
  coverageLevelCode?: string;
  timeQualifierCode?: string;
  benefitAmount?: string;
  benefitPercent?: string;
}

/**
 * X12 service type codes for outpatient mental health, most specific first:
 * MH mental health, CF mental health provider (outpatient), A6 psychotherapy,
 * A8 psychiatric (outpatient), A4 psychiatric.
 */
const MH_STCS = ['MH', 'CF', 'A6', 'A8', 'A4'];

/**
 * Real-time eligibility (X12 270/271) through Stedi when STEDI_API_KEY is set
 * and the payer is mapped; otherwise a clearly labeled sandbox response.
 */
export async function checkEligibility(req: EligibilityRequest, apiKey: string, orgName: string, fetchImpl: typeof fetch = fetch): Promise<Benefits> {
  const payerId = PAYERS[req.payer]?.stediId;
  const canGoLive = apiKey && payerId && req.memberId && req.dob;
  if (!canGoLive) {
    const b = sandboxBenefits(req.payer, req.noOON);
    const why = !apiKey
      ? 'No STEDI_API_KEY configured.'
      : !payerId
        ? `${req.payer} has no payer ID mapped yet.`
        : 'Add member ID and date of birth for a live check.';
    return { ...b, notes: [`Sandbox response. ${why}`] };
  }

  const [firstName, ...rest] = req.patientName.trim().split(/\s+/);
  const body = {
    controlNumber: String(Math.floor(1e8 + Math.random() * 9e8)),
    tradingPartnerServiceId: payerId,
    provider: { organizationName: orgName, npi: req.providerNpi },
    subscriber: { memberId: req.memberId, firstName, lastName: rest.join(' ') || firstName, dateOfBirth: req.dob.replaceAll('-', '') },
    encounter: { serviceTypeCodes: ['MH'] },
  };
  const res = await fetchImpl(STEDI_URL, {
    method: 'POST',
    headers: { Authorization: apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  const json = (await res.json()) as { benefitsInformation?: BenefitInfo[]; errors?: { description?: string }[]; controlNumber?: string };
  if (!res.ok || json.errors?.length) {
    throw new Error(json.errors?.map((e) => e.description).join('; ') || `Stedi responded ${res.status}`);
  }
  return parse271(json.benefitsInformation ?? [], json.controlNumber ?? body.controlNumber);
}

/** Reads the mental health in-network and out-of-network benefits from a 271. */
export function parse271(info: BenefitInfo[], trace: string): Benefits {
  const mh = info.filter((b) => b.serviceTypeCodes?.some((s) => MH_STCS.includes(s)));
  const pool = mh.length ? mh : info;
  const pick = (code: string, net: 'Y' | 'N', time?: string) =>
    pool.find((b) => b.code === code && b.inPlanNetworkIndicatorCode === net && (!time || b.timeQualifierCode === time) && (b.coverageLevelCode ?? 'IND') === 'IND') ??
    pool.find((b) => b.code === code && b.inPlanNetworkIndicatorCode === net && (!time || b.timeQualifierCode === time));
  const num = (v?: string) => (v == null || v === '' ? null : Number(v));

  const ded = num(pick('C', 'N', '23')?.benefitAmount);
  const remaining = num(pick('C', 'N', '29')?.benefitAmount);
  const coins = num(pick('A', 'N')?.benefitPercent);
  const oop = num(pick('G', 'N', '23')?.benefitAmount);
  const copay = num(pick('B', 'Y')?.benefitAmount);
  const nonCovered = pool.some((b) => b.code === 'I' && b.inPlanNetworkIndicatorCode === 'N');
  const hasOON = !nonCovered && pool.some((b) => b.inPlanNetworkIndicatorCode === 'N' && b.code !== 'I');

  const notes: string[] = [];
  if (ded == null) notes.push('Payer did not return an OON deductible.');
  if (coins == null) notes.push('Payer did not return OON coinsurance.');
  return {
    source: 'stedi',
    hasOON,
    copay: copay ?? 0,
    ded: ded ?? 0,
    met: ded != null && remaining != null ? Math.max(0, ded - remaining) : 0,
    coins: coins ?? 0,
    oop: oop ?? 0,
    checkedAt: Date.now(),
    trace: 'STEDI-' + trace,
    notes,
  };
}
