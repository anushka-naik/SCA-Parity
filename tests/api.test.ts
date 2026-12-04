import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { sampleCase } from '../shared/factory.ts';
import { bestRoute } from '../shared/routes.ts';
import { parse271 } from '../server/adapters/stedi.ts';
import { lookupNpi } from '../server/adapters/nppes.ts';
import { createApp } from '../server/app.ts';
import { Sealer } from '../server/seal.ts';
import { CaseStore } from '../server/store.ts';
import type { Case } from '../shared/types.ts';

let server: Server;
let base = '';

before(async () => {
  const store = new CaseStore(join(mkdtempSync(join(tmpdir(), 'parity-')), 'cases.json'));
  server = createServer(createApp(store, new Sealer('test-secret')));
  await new Promise<void>((r) => server.listen(0, r));
  const addr = server.address();
  base = `http://localhost:${typeof addr === 'object' && addr ? addr.port : 0}`;
});
after(() => server.close());

const api = async (path: string, init?: RequestInit) => {
  const res = await fetch(base + path, { ...init, headers: { 'Content-Type': 'application/json' } });
  return { status: res.status, body: await res.json() };
};
const post = (path: string, body: unknown) => api(path, { method: 'POST', body: JSON.stringify(body) });

/** Builds a complete draft the way the browser does: every piece of evidence comes from the API. */
async function readyDraft(): Promise<Case> {
  const d = sampleCase();
  d.benefits = (await post('/api/eligibility', { caseId: d.id, payer: 'Aetna', noOON: false, patientName: d.patient.name, memberId: '', dob: '', providerNpi: d.therapist.npi })).body;
  const scan = (await post('/api/directory/scan', d)).body;
  d.directory = scan.entries;
  d.snapshotAt = scan.snapshotAt;
  d.routeKey = bestRoute(d);
  d.signatures = { therapist: true, patient: true };
  return d;
}

describe('API', () => {
  it('serves meta and seeded cases', async () => {
    const meta = await api('/api/meta');
    assert.equal(meta.status, 200);
    assert.ok(meta.body.payers.includes('Aetna'));
    const cases = await api('/api/cases');
    assert.equal(cases.body.length, 2);
  });

  it('returns a sealed sandbox benefit check without a Stedi key', async () => {
    const r = await post('/api/eligibility', { caseId: 'c1', payer: 'Aetna', noOON: false, patientName: 'Maya Rodriguez', memberId: '', dob: '', providerNpi: '1234567893' });
    assert.equal(r.status, 200);
    // Without member ID and DOB the check always runs in sandbox, even with a Stedi key.
    assert.equal(r.body.source, 'sandbox');
    assert.equal(r.body.hasOON, true);
    assert.ok(r.body.seal);
  });

  it('files a case and runs an insurer action', async () => {
    const draft = await readyDraft();
    const filed = await post('/api/cases', draft);
    assert.equal(filed.status, 200);
    assert.equal((filed.body as Case).status, 'Filed');
    assert.ok((filed.body as Case).directory!.every((x) => !x.manual));
    assert.equal((await post('/api/cases', draft)).status, 409);
    const denied = await post(`/api/cases/${draft.id}/actions`, { type: 'insurer_denied' });
    assert.equal(denied.body.status, 'Denied');
    assert.equal((await post(`/api/cases/${draft.id}/actions`, { type: 'deadline_passed' })).status, 422);
  });

  it('rejects benefits that did not come from the eligibility check', async () => {
    const draft = await readyDraft();
    draft.benefits!.copay = 0;
    const r = await post('/api/cases', draft);
    assert.equal(r.status, 422);
    assert.match(r.body.error, /eligibility check/);
    const other = await readyDraft();
    draft.benefits = other.benefits; // sealed for a different case
    assert.equal((await post('/api/cases', draft)).status, 422);
  });

  it('marks edited or unsigned contact results as entered by hand', async () => {
    const draft = await readyDraft();
    const i = draft.directory!.findIndex((x) => x.match);
    const row = draft.directory![i];
    draft.directory![i] = { ...row, outcome: row.outcome === 'full' ? 'disconnected' : 'full', appt: '' }; // always a real change
    const r = await post('/api/cases', draft);
    assert.equal(r.status, 200);
    const c = r.body as Case;
    assert.equal(c.directory!.filter((x) => x.manual).length, 1);
    assert.match(c.events.find((e) => e.label === 'Network evidence collected')!.detail!, /1 result entered by hand/);
  });

  it('rejects an incomplete draft with a reason', async () => {
    const r = await api('/api/cases', { method: 'POST', body: JSON.stringify(sampleCase()) });
    assert.equal(r.status, 422);
    assert.match(r.body.error, /benefits/i);
  });

  it('scans a sandbox directory', async () => {
    const r = await post('/api/directory/scan', sampleCase());
    assert.equal(r.body.source, 'sandbox');
    assert.ok(r.body.entries.length > 10);
    assert.ok(r.body.entries.filter((x: { match: boolean; outcome: string | null }) => x.match).every((x: { outcome: string | null }) => x.outcome));
  });

  it('drafts a template summary without an Anthropic key', async () => {
    const r = await api('/api/draft-summary', { method: 'POST', body: JSON.stringify(sampleCase()) });
    if (r.body.source === 'template') assert.match(r.body.text, /Maya Rodriguez/);
    else assert.ok(r.body.text.length > 40);
  });

  it('404s unknown endpoints and cases', async () => {
    assert.equal((await api('/api/nope')).status, 404);
    assert.equal((await api('/api/cases/missing')).status, 404);
  });
});

describe('adapters', () => {
  it('parses OON mental health benefits from a 271', () => {
    const b = parse271([
      { code: '1', serviceTypeCodes: ['MH'], inPlanNetworkIndicatorCode: 'Y' },
      { code: 'B', serviceTypeCodes: ['MH'], inPlanNetworkIndicatorCode: 'Y', benefitAmount: '30' },
      { code: 'C', serviceTypeCodes: ['MH'], inPlanNetworkIndicatorCode: 'N', timeQualifierCode: '23', coverageLevelCode: 'IND', benefitAmount: '1500' },
      { code: 'C', serviceTypeCodes: ['MH'], inPlanNetworkIndicatorCode: 'N', timeQualifierCode: '29', coverageLevelCode: 'IND', benefitAmount: '1100' },
      { code: 'A', serviceTypeCodes: ['MH'], inPlanNetworkIndicatorCode: 'N', benefitPercent: '0.3' },
      { code: 'G', serviceTypeCodes: ['MH'], inPlanNetworkIndicatorCode: 'N', timeQualifierCode: '23', benefitAmount: '6000' },
    ], '123');
    assert.deepEqual([b.hasOON, b.copay, b.ded, b.met, b.coins, b.oop], [true, 30, 1500, 400, 0.3, 6000]);
  });

  it('maps an NPPES registry response', async () => {
    const fake = (async () =>
      new Response(JSON.stringify({
        result_count: 1,
        results: [{
          number: '1234567893', enumeration_type: 'NPI-1',
          basic: { first_name: 'ELENA', last_name: 'CHEN', credential: 'LCSW', status: 'A' },
          taxonomies: [{ desc: 'Social Worker, Clinical', primary: true, state: 'NY', license: 'R012345' }],
          addresses: [{ address_purpose: 'LOCATION', city: 'NEW YORK', state: 'NY' }],
        }],
      }))) as typeof fetch;
    const r = await lookupNpi('1234567893', fake);
    assert.equal(r!.name, 'Elena Chen');
    assert.equal(r!.status, 'Active');
    assert.equal(r!.license, 'NY R012345');
    await assert.rejects(lookupNpi('1234567890', fake));
  });
});
