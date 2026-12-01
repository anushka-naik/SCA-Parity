import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { addBusinessDays, businessDaysBetween, isBusinessDay } from '../shared/calendar.ts';
import { askRate, floorRate, MEDICARE, medicareRate, gadBand, phqBand } from '../shared/catalog.ts';
import { estimate } from '../shared/estimate.ts';
import { completeDraft, sampleCase, sandboxBenefits, seedCases } from '../shared/factory.ts';
import { analyzeNetwork } from '../shared/network.ts';
import { isValidNpi } from '../shared/npi.ts';
import { buildPacket, caseDeadline, packetText } from '../shared/packet.ts';
import { bestRoute, buildRoutes } from '../shared/routes.ts';
import { NSA, RULES } from '../shared/rules.ts';
import { applyAction, fileCase, filingBlocker, WorkflowError } from '../shared/workflow.ts';
import type { Case } from '../shared/types.ts';

describe('NPI', () => {
  it('accepts the CMS test NPI and rejects a bad check digit', () => {
    assert.equal(isValidNpi('1234567893'), true);
    assert.equal(isValidNpi('1234567890'), false);
    assert.equal(isValidNpi('12345'), false);
  });
});

describe('business days', () => {
  it('skips weekends and federal holidays', () => {
    assert.equal(isBusinessDay(new Date(2026, 11, 25)), false); // Christmas
    assert.equal(addBusinessDays(new Date(2026, 11, 24), 1).getDate(), 28);
    assert.equal(businessDaysBetween(new Date(2026, 11, 1), new Date(2026, 11, 4)), 3);
    assert.equal(businessDaysBetween(new Date(2026, 11, 4), new Date(2026, 11, 1)), -3);
    assert.equal(isBusinessDay(new Date(2027, 11, 31)), false); // New Year's Day 2028, observed
  });
});

describe('rates', () => {
  it('pays non-doctoral therapists 75% of the Medicare fee schedule amount', () => {
    for (const r of Object.values(MEDICARE)) assert.equal(r.ther, Math.round(r.doc * 75) / 100);
    const c = sampleCase();
    assert.equal(medicareRate(c), 125.25);
    c.therapist.cred = 'PsyD';
    assert.equal(medicareRate(c), 167.0);
  });
  it('asks above the floor but never above the fee', () => {
    const c = sampleCase();
    assert.ok(askRate(c) >= floorRate(c));
    c.therapist.fee = 100;
    assert.equal(askRate(c), Math.round(floorRate(c)));
  });
  it('bands PHQ-9 and GAD-7 scores', () => {
    assert.equal(phqBand(17), 'Moderately severe');
    assert.equal(gadBand(14), 'Moderate');
    assert.equal(phqBand(null), '');
  });
});

describe('estimate', () => {
  it('applies the deductible before reimbursement', () => {
    const c = sampleCase();
    c.benefits = sandboxBenefits('Aetna', false);
    const e = estimate(c, 26)!;
    assert.ok(e.oonTotal > e.innTotal);
    assert.equal(e.innTotal, 30 * 26);
    assert.ok(Math.abs(e.after - (200 - 125.25 * 0.7)) < 0.01);
    assert.equal(e.before, 200);
    // $1,100 of deductible left at $125.25 allowed: sessions 1-8 pay the full fee, session 9 crosses it.
    assert.equal(e.dedMetAt, 9);
  });
  it('projects the requested number of sessions everywhere', () => {
    const c = sampleCase();
    c.benefits = sandboxBenefits('Aetna', false);
    assert.equal(estimate(c)!.n, 24);
    c.request.sessions = 12;
    const e = estimate(c)!;
    assert.equal(e.n, 12);
    assert.equal(e.series.length, 12);
    assert.equal(e.series[11].oonTotal, e.oonTotal);
    assert.equal(e.saved, e.oonTotal - e.innTotal);
  });
  it('stops cost sharing at the out-of-pocket max but keeps the balance bill', () => {
    const c = sampleCase();
    c.benefits = { ...sandboxBenefits('Aetna', false), ded: 0, met: 0, oop: 300 };
    const e = estimate(c, 20)!;
    assert.ok(e.oopMetAt);
    const last = e.series[19].oon;
    assert.ok(Math.abs(last - (200 - 125.25)) < 0.01); // only the balance bill is left
  });
  it('charges the full fee when there are no OON benefits', () => {
    const c = sampleCase();
    c.benefits = sandboxBenefits('Aetna', true);
    assert.equal(estimate(c, 10)!.oonTotal, 2000);
  });
});

describe('network analysis', () => {
  it('flags an inadequate network when nothing fits within the standard', () => {
    const c = completeDraft(sampleCase());
    const a = analyzeNetwork(c);
    assert.equal(a.complete, true);
    assert.ok(a.listed >= a.match && a.match >= a.contacted);
    c.directory = c.directory!.map((x) => (x.match ? { ...x, outcome: 'full' as const, appt: '' } : x));
    assert.equal(analyzeNetwork(c).inadequate, true);
  });
  it('finds an adequate network when one fit can be seen in time', () => {
    const c = completeDraft(sampleCase());
    const soon = addBusinessDays(Date.now(), 3);
    const iso = `${soon.getFullYear()}-${String(soon.getMonth() + 1).padStart(2, '0')}-${String(soon.getDate()).padStart(2, '0')}`;
    let first = true;
    c.directory = c.directory!.map((x) => {
      if (!x.match) return x;
      const r = first ? { ...x, outcome: 'offered' as const, appt: iso } : { ...x, outcome: 'full' as const, appt: '' };
      first = false;
      return r;
    });
    const a = analyzeNetwork(c);
    assert.equal(a.inadequate, false);
    assert.equal(a.within, 1);
  });
  it('excludes telehealth-only offers when in-person care is needed', () => {
    const c = completeDraft(sampleCase());
    c.directory = c.directory!.map((x) => (x.match ? { ...x, outcome: 'teleonly' as const, appt: '2026-12-02' } : x));
    assert.equal(analyzeNetwork(c, new Date(2026, 11, 1)).fmtOk, 0);
  });
});

describe('state rules', () => {
  it('cites a primary source over HTTPS for every state route', () => {
    for (const [code, r] of Object.entries(RULES)) {
      if (!r.route) continue;
      assert.ok(r.cite && r.remedy && r.scope, `${code} is missing citation details`);
      assert.match(r.url, /^https:\/\//, `${code} needs a source link`);
      assert.match(r.regulator.url, /^https:\/\//);
    }
    assert.match(NSA.url, /^https:\/\//);
  });
  it('only states with a numeric standard have one', () => {
    assert.deepEqual(Object.entries(RULES).filter(([, r]) => r.std).map(([k]) => k), ['NY', 'CA', 'MD']);
    assert.equal(RULES.MD.std!.unit, 'calendar');
  });
});

describe('routes', () => {
  it('recommends the NY statutory route when the network fails', () => {
    const c = completeDraft(sampleCase());
    c.directory = c.directory!.map((x) => (x.match ? { ...x, outcome: 'full' as const, appt: '' } : x));
    assert.equal(bestRoute(c), 'state');
  });
  it('disables the state route for self-funded plans', () => {
    const c = completeDraft(sampleCase());
    c.patient.plan = 'self';
    assert.equal(buildRoutes(c).find((r) => r.key === 'state')!.disabled, true);
    assert.equal(bestRoute(c), 'sca');
  });
  it('falls back to SCA in states without a statutory route', () => {
    const c = completeDraft(sampleCase());
    c.patient.state = 'OT';
    assert.equal(buildRoutes(c).some((r) => r.key === 'state'), false);
    assert.equal(bestRoute(c), 'sca');
  });
});

describe('filing and workflow', () => {
  const filed = (): Case => fileCase(completeDraft(sampleCase()));

  it('blocks filing until the draft is complete', () => {
    assert.match(filingBlocker(sampleCase(), 5), /Check benefits/);
    const d = completeDraft(sampleCase());
    d.signatures.patient = false;
    assert.throws(() => fileCase(d), WorkflowError);
  });

  it('files with a NY 3-business-day legal clock', () => {
    const c = filed();
    assert.equal(c.status, 'Filed');
    const d = caseDeadline(c)!;
    assert.equal(d.legal, true);
    assert.equal(d.left, 3);
    assert.match(packetText(c), /11 NYCRR 38/);
    assert.ok(buildPacket(c).evidence.length > 0);
  });

  it('offered names: send back only after every name is checked', () => {
    let c = applyAction(filed(), { type: 'insurer_offered_names' });
    assert.equal(c.offered!.length, 3);
    assert.throws(() => applyAction(c, { type: 'send_back' }), WorkflowError);
    for (let i = 0; i < 3; i++) c = applyAction(c, { type: 'check_offered', index: i, check: 'full' });
    c = applyAction(c, { type: 'send_back' });
    assert.equal(c.status, 'Sent back');
  });

  it('offered names: patient can switch to a verified fit', () => {
    let c = applyAction(filed(), { type: 'insurer_offered_names' });
    c = applyAction(c, { type: 'check_offered', index: 1, check: 'fits' });
    c = applyAction(c, { type: 'patient_switches' });
    assert.equal(c.status, 'Closed');
  });

  it('approval: counter, accept, sessions, renewal', () => {
    let c = applyAction(filed(), { type: 'insurer_approved' });
    assert.equal(c.status, 'Negotiating');
    assert.throws(() => applyAction(c, { type: 'accept_rate', which: 'counter' }), WorkflowError);
    c = applyAction(c, { type: 'send_counter' });
    c = applyAction(c, { type: 'accept_rate', which: 'counter' });
    assert.equal(c.status, 'Active');
    for (let i = 0; i < 24; i++) c = applyAction(c, { type: 'log_session' });
    assert.throws(() => applyAction(c, { type: 'log_session' }), WorkflowError);
    c = applyAction(c, { type: 'renew' });
    assert.equal(c.agreement!.total, 48);
  });

  it('denial: ladder runs in order and a reversal reopens negotiation', () => {
    let c = applyAction(filed(), { type: 'insurer_denied' });
    assert.throws(() => applyAction(c, { type: 'ladder_step', index: 1 }), WorkflowError);
    c = applyAction(c, { type: 'ladder_step', index: 0 });
    assert.equal(c.status, 'Appeal');
    c = applyAction(c, { type: 'insurer_approved' });
    assert.equal(c.status, 'Negotiating');
  });

  it('missed deadline escalates', () => {
    const c = applyAction(filed(), { type: 'deadline_passed' });
    assert.equal(c.status, 'Escalated');
  });

  it('does not mutate the input case', () => {
    const c = filed();
    const before = JSON.stringify(c);
    applyAction(c, { type: 'insurer_denied' });
    assert.equal(JSON.stringify(c), before);
  });
});

describe('seed data', () => {
  it('creates a negotiating CA case and a filed MD case', () => {
    const [j, s] = seedCases();
    assert.equal(j.status, 'Negotiating');
    assert.equal(s.status, 'Filed');
    assert.equal(caseDeadline(s)!.legal, false);
  });
});
