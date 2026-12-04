import { addBusinessDays } from './calendar.ts';
import { PAYERS, askRate } from './catalog.ts';
import { hash, sandboxDirectory, simulateNetworkCheck } from './network.ts';
import { bestRoute } from './routes.ts';
import { applyAction, fileCase } from './workflow.ts';
import type { Case } from './types.ts';

/** CMS's published example NPI: valid check digit, not a real provider. */
export const DEMO_NPI = '1234567893';

export const newId = () => 'c' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);

export function newCase(): Case {
  const now = Date.now();
  return {
    id: newId(),
    createdAt: now,
    updatedAt: now,
    patient: { name: '', state: 'NY', zip: '', payer: 'Aetna', plan: 'fully', memberId: '', dob: '' },
    noOON: false,
    benefits: null,
    needs: { specs: [], format: 'inperson', reason: '', language: 'English', maxMiles: null, prefs: { gender: 'Any', times: [] }, sessions: null, phq: null, gad: null },
    therapist: { name: '', cred: 'LCSW', npi: '', fee: 180, cpt: '90837', verified: null },
    directory: null,
    snapshotAt: null,
    routeKey: null,
    request: { sessions: 24, months: 6, rate: null },
    summary: '',
    signatures: { therapist: false, patient: false },
    status: 'Draft',
    events: [],
  };
}

/** The demo patient used by "Fill with sample patient". */
export function sampleCase(): Case {
  const c = newCase();
  c.id = 'demo-' + c.id; // shares the demo seed, so the walkthrough is the same every time
  c.patient = { ...c.patient, name: 'Maya Rodriguez', state: 'NY', zip: '10025', payer: 'Aetna', plan: 'fully', memberId: 'W284661903' };
  c.needs = {
    specs: ['Trauma and EMDR'],
    format: 'inperson',
    reason: 'Maya dissociates during trauma processing. Her treatment plan calls for in-person EMDR so grounding can be done safely in the room.',
    language: 'English',
    maxMiles: 10,
    prefs: { gender: 'Any', times: ['Evenings'] },
    sessions: 6,
    phq: 17,
    gad: 14,
  };
  c.therapist = { name: 'Elena Chen', cred: 'LCSW', npi: DEMO_NPI, fee: 200, cpt: '90837', miles: 1.4, verified: null };
  return c;
}

export function sandboxBenefits(payer: string, noOON: boolean, now = Date.now()) {
  const p = PAYERS[payer]?.sandbox ?? PAYERS.Aetna.sandbox;
  return { ...p, source: 'sandbox' as const, hasOON: !noOON, checkedAt: now, trace: 'TRN-' + hash(payer + now).toString(36).slice(0, 6).toUpperCase() };
}

/** Runs the whole sandbox pipeline on a draft: benefits, directory, outreach, route, signatures. */
export function completeDraft(c: Case, now = Date.now()): Case {
  const d: Case = structuredClone(c);
  d.benefits = d.benefits ?? sandboxBenefits(d.patient.payer, d.noOON, now);
  d.snapshotAt = now - 5 * 864e5;
  d.directory = simulateNetworkCheck(d, sandboxDirectory(d), d.snapshotAt);
  d.routeKey = bestRoute(d);
  d.request.rate = askRate(d);
  d.signatures = { therapist: true, patient: true };
  return d;
}

/** Two sample cases so the insurer scenarios can be tried immediately. */
export function seedCases(now = Date.now()): Case[] {
  const jordan = newCase();
  jordan.id = 'seed-jordan';
  jordan.patient = { ...jordan.patient, name: 'Jordan Lee', state: 'CA', zip: '94110', payer: 'Cigna', plan: 'fully' };
  jordan.needs = { ...jordan.needs, specs: ['OCD and ERP'], format: 'inperson', reason: 'Exposure work needs in-person sessions.', sessions: 4, phq: 12, gad: 16 };
  jordan.therapist = { name: 'Ruth Alvarez', cred: 'PsyD', npi: DEMO_NPI, fee: 220, cpt: '90837', verified: null };
  jordan.summary = 'Jordan has moderate to severe OCD symptoms. Dr. Alvarez provides ERP, which no reachable in-network clinician offered within 10 business days.';
  const jFiled = addBusinessDays(now, -6).getTime();
  let j = fileCase(completeDraft(jordan, jFiled), jFiled);
  j = applyAction(j, { type: 'insurer_approved' }, addBusinessDays(jFiled, 4).getTime());

  const sam = newCase();
  sam.id = 'seed-sam';
  sam.patient = { ...sam.patient, name: 'Sam Patel', state: 'MD', zip: '21218', payer: 'UnitedHealthcare', plan: 'fully' };
  sam.needs = { ...sam.needs, specs: ['Eating disorders'], format: 'either', sessions: 0, phq: 14, gad: 11 };
  sam.therapist = { name: 'Hannah Brooks', cred: 'LCSW', npi: DEMO_NPI, fee: 175, cpt: '90834', verified: null };
  sam.summary = 'Sam needs a clinician with eating disorder expertise.';
  const sFiled = addBusinessDays(now, -1).getTime();
  const s = fileCase(completeDraft(sam, sFiled), sFiled);

  return [j, s];
}
