import { useEffect, useRef, useState } from 'react';
import { addBusinessDays, fromIso, toIso } from '../../shared/calendar.ts';
import { askRate, floorRate, gadBand, isDoctoral, medicareRate, payerRate, MEDICARE_SOURCE, phqBand, RATE_SOURCE } from '../../shared/catalog.ts';
import { estimate } from '../../shared/estimate.ts';
import { DEMO_NPI } from '../../shared/factory.ts';
import { analyzeNetwork, OUTCOME_LABELS } from '../../shared/network.ts';
import { isValidNpi } from '../../shared/npi.ts';
import { defaultSummary, fmtDate, fmtStamp, packetText } from '../../shared/packet.ts';
import { bestRoute, buildRoutes, type Strength } from '../../shared/routes.ts';
import { ruleFor } from '../../shared/rules.ts';
import type { Cpt, Credential, Format, Outcome, PlanType, StateCode } from '../../shared/types.ts';
import { api } from '../api.ts';
import { Packet } from '../components/Packet.tsx';
import { PerSessionBars, SavingsChart } from '../components/SavingsChart.tsx';
import { Field, money, money2, numOrNull, Pill, Seg, Spinner, useToast } from '../ui.tsx';
import type { StepProps } from './NewCase.tsx';

/* ---------------- Step 1: coverage and benefits ---------------- */

export function CoverageStep({ d, set, meta }: StepProps) {
  const [checking, setChecking] = useState(false);
  const toast = useToast();
  const e = estimate(d);

  const check = async () => {
    setChecking(true);
    try {
      const b = await api.eligibility({ caseId: d.id, payer: d.patient.payer, noOON: d.noOON, patientName: d.patient.name, memberId: d.patient.memberId, dob: d.patient.dob, providerNpi: isValidNpi(d.therapist.npi) ? d.therapist.npi : DEMO_NPI });
      set((x) => void (x.benefits = b));
    } catch (err) {
      toast('Eligibility check failed: ' + (err as Error).message);
    } finally {
      setChecking(false);
    }
  };
  const patient = <K extends keyof typeof d.patient>(k: K, v: (typeof d.patient)[K], resetBenefits = false) =>
    set((x) => {
      x.patient[k] = v;
      if (resetBenefits) x.benefits = null;
      if (k === 'zip' || k === 'payer') x.directory = null;
    });

  return (
    <div className="stack">
      <div className="card">
        <h2>Who is this for?</h2>
        <p className="muted small" style={{ margin: '0 0 16px' }}>We use this to read the plan&rsquo;s benefits and the rules in the patient&rsquo;s state.</p>
        <div className="grid2">
          <Field label="Patient name"><input type="text" value={d.patient.name} placeholder="Full name" onChange={(ev) => patient('name', ev.target.value)} /></Field>
          <Field label="ZIP code"><input type="text" inputMode="numeric" maxLength={5} value={d.patient.zip} placeholder="10025" onChange={(ev) => patient('zip', ev.target.value.replace(/\D/g, ''))} /></Field>
          <Field label="State">
            <select value={d.patient.state} onChange={(ev) => patient('state', ev.target.value as StateCode)}>
              {Object.entries(meta.rules).map(([k, r]) => <option key={k} value={k}>{r.name}</option>)}
            </select>
          </Field>
          <Field label="Insurer">
            <select value={d.patient.payer} onChange={(ev) => patient('payer', ev.target.value, true)}>
              {meta.payers.map((p) => <option key={p}>{p}</option>)}
            </select>
          </Field>
          {meta.integrations.stedi && (
            <>
              <Field label="Member ID (for a live check)"><input type="text" value={d.patient.memberId} onChange={(ev) => patient('memberId', ev.target.value)} /></Field>
              <Field label="Date of birth"><input type="date" value={d.patient.dob} onChange={(ev) => patient('dob', ev.target.value)} /></Field>
            </>
          )}
        </div>
        <div className="field" style={{ marginTop: 16 }}>
          <span>Plan type</span>
          <Seg<PlanType> label="Plan type" value={d.patient.plan} onChange={(v) => patient('plan', v)} options={[['fully', 'Employer, fully insured'], ['indiv', 'Individual or marketplace'], ['self', 'Employer, self-funded'], ['unsure', 'Not sure']]} />
        </div>
        {d.patient.plan === 'self' && <p className="small" style={{ color: 'var(--orange)', margin: '10px 0 0' }}>State access laws usually don&rsquo;t reach self-funded plans. We&rsquo;ll lean on the plan&rsquo;s own exception policy and federal directory rules.</p>}
        {d.patient.plan === 'unsure' && <p className="small muted" style={{ margin: '10px 0 0' }}>We&rsquo;ll treat it as fully insured for now and flag it for review.</p>}
      </div>

      <div className="card">
        <h2>The therapist they want to see</h2>
        <p className="muted small" style={{ margin: '0 0 16px' }}>Their fee and credential decide the estimate and the rate we&rsquo;ll ask for.</p>
        <div className="grid3">
          <Field label="Session fee ($)"><input type="number" inputMode="numeric" value={d.therapist.fee || ''} onChange={(ev) => set((x) => void (x.therapist.fee = Number(ev.target.value) || 0))} /></Field>
          <Field label="Session length">
            <select value={d.therapist.cpt} onChange={(ev) => set((x) => void (x.therapist.cpt = ev.target.value as Cpt))}>
              <option value="90837">60 min (CPT 90837)</option>
              <option value="90834">45 min (CPT 90834)</option>
            </select>
          </Field>
          <Field label="Credential">
            <select value={d.therapist.cred} onChange={(ev) => set((x) => void (x.therapist.cred = ev.target.value as Credential))}>
              {meta.credentials.map((c) => <option key={c}>{c}</option>)}
            </select>
          </Field>
        </div>
      </div>

      <div className="card">
        <div className="row between">
          <div>
            <h2>Benefits</h2>
            <p className="muted small" style={{ margin: 0 }}>A real-time eligibility check with {d.patient.payer}.</p>
          </div>
          <div className="row">
            <label className="small muted row" style={{ gap: 6, cursor: 'pointer' }}>
              <input type="checkbox" checked={d.noOON} onChange={(ev) => set((x) => { x.noOON = ev.target.checked; x.benefits = null; })} /> Simulate plan with no out-of-network benefits
            </label>
            <button className="btn" disabled={checking} onClick={check}>{checking ? <><Spinner /> Checking</> : d.benefits ? 'Check again' : 'Check benefits'}</button>
          </div>
        </div>
        {e && d.benefits && (
          <>
            <div className="hero fade" style={{ marginTop: 18 }}>
              <div className="a">
                <div className="small muted">Out of network today</div>
                <div className="big num">{money(e.after)}</div>
                <div className="small muted">per session after the deductible</div>
                <div className="small" style={{ marginTop: 10 }}><b className="num">{money(e.oonTotal)}</b> for {e.n} sessions</div>
              </div>
              <div className="b">
                <div className="small" style={{ color: 'var(--green)' }}>If in-network pricing is approved</div>
                <div className="big num" style={{ color: 'var(--green)' }}>{money(e.copay)}</div>
                <div className="small muted">copay per session</div>
                <div className="small" style={{ marginTop: 10 }}>Saves <b className="num">{money(e.saved)}</b> over {e.n} sessions</div>
              </div>
            </div>
            <div className="chartgrid" style={{ marginTop: 22 }}>
              <div>
                <h3>What the patient pays over {e.n} sessions</h3>
                <p className="tiny" style={{ margin: '0 0 12px' }}>Running total. Hover to see any session.</p>
                <SavingsChart e={e} />
              </div>
              <div>
                <h3>Cost of one session</h3>
                <p className="tiny" style={{ margin: '0 0 12px' }}>What the patient pays for each visit.</p>
                <PerSessionBars e={e} />
                {e.dedMetAt && e.dedMetAt > 1 && (
                  <p className="small muted" style={{ margin: '14px 0 0' }}>
                    Out of network, the patient pays the full {money(e.before)} until the deductible is met at session {e.dedMetAt}, then {money(e.after)} a session.
                  </p>
                )}
              </div>
            </div>
            <div className="grid2" style={{ marginTop: 16 }}>
              <dl className="kv">
                <dt>Out-of-network benefits</dt><dd>{d.benefits.hasOON ? 'Yes' : 'None'}</dd>
                <dt>OON deductible</dt><dd className="num">{money(d.benefits.ded)} ({money(d.benefits.met)} met)</dd>
                <dt>OON coinsurance</dt><dd>{Math.round(d.benefits.coins * 100)}%</dd>
                <dt>OON out-of-pocket max</dt><dd className="num">{money(d.benefits.oop)}</dd>
              </dl>
              <dl className="kv">
                <dt>Expected allowed amount</dt><dd className="num">{money2(e.allowed)}</dd>
                <dt>Based on</dt><dd>{payerRate(d) ? `${d.patient.payer} national avg` : 'Medicare 2026'}</dd>
                <dt>In-network copay</dt><dd className="num">{money(d.benefits.copay)}</dd>
                <dt>Source</dt><dd><Pill tone={d.benefits.source === 'stedi' ? 'green' : ''}>{d.benefits.source === 'stedi' ? 'Live 271' : 'Sandbox'}</Pill></dd>
              </dl>
            </div>
            <p className="tiny" style={{ margin: '12px 0 0' }}>
              {d.benefits.notes?.join(' ')} Trace {d.benefits.trace}. Allowed amounts use the <a href={MEDICARE_SOURCE} target="_blank" rel="noreferrer">Medicare 2026 fee schedule</a> or a <a href={RATE_SOURCE} target="_blank" rel="noreferrer">payer national average</a> where one is published. Projections use the {e.n} sessions in the request and include the out-of-network out-of-pocket max.
            </p>
          </>
        )}
      </div>
    </div>
  );
}

/* ---------------- Step 2: clinical needs and therapist ---------------- */

export function NeedsStep({ d, set, meta }: StepProps) {
  const [looking, setLooking] = useState(false);
  const [lookupErr, setLookupErr] = useState('');
  const npiOk = isValidNpi(d.therapist.npi);
  const v = d.therapist.verified;

  const lookup = async () => {
    setLooking(true);
    setLookupErr('');
    try {
      const rec = await api.npi(d.therapist.npi);
      set((x) => {
        x.therapist.verified = rec;
        if (!x.therapist.name.trim()) x.therapist.name = rec.name;
      });
    } catch (err) {
      setLookupErr((err as Error).message);
    } finally {
      setLooking(false);
    }
  };

  const nameMismatch = v && d.therapist.name && !v.name.toLowerCase().split(' ').some((p) => d.therapist.name.toLowerCase().includes(p));

  return (
    <div className="stack">
      <div className="card">
        <h2>What does the patient need?</h2>
        <p className="muted small" style={{ margin: '0 0 16px' }}>Be specific and honest. The insurer only has to find one in-network therapist who meets these needs, so they define the search.</p>
        <div className="field">
          <span>Clinical needs</span>
          <div className="chips">
            {meta.specialties.map((s) => {
              const on = d.needs.specs.includes(s);
              return (
                <button key={s} type="button" className={`chip ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => set((x) => {
                  x.needs.specs = on ? x.needs.specs.filter((y) => y !== s) : [...x.needs.specs, s];
                  x.directory = null;
                  x.routeKey = null;
                })}>{s}</button>
              );
            })}
          </div>
        </div>
        <div className="field" style={{ marginTop: 18 }}>
          <span>Session format</span>
          <Seg<Format> label="Session format" value={d.needs.format} onChange={(f) => set((x) => void (x.needs.format = f))} options={[['inperson', 'In person is needed'], ['either', 'Telehealth is fine']]} />
        </div>
        {d.needs.format === 'inperson' && (
          <div style={{ marginTop: 14 }}>
            <Field label="Why in person (written by the therapist)">
              <textarea value={d.needs.reason} placeholder="Clinical reason in-person care is needed" onChange={(ev) => set((x) => void (x.needs.reason = ev.target.value))} />
            </Field>
          </div>
        )}
        <div className="grid4" style={{ marginTop: 14 }}>
          <Field label="Language">
            <select value={d.needs.language} onChange={(ev) => set((x) => void (x.needs.language = ev.target.value))}>
              {meta.languages.map((l) => <option key={l}>{l}</option>)}
            </select>
          </Field>
          <Field label="Sessions so far"><input type="number" min={0} value={d.needs.sessions ?? ''} onChange={(ev) => set((x) => void (x.needs.sessions = numOrNull(ev.target.value)))} /></Field>
          <Field label="PHQ-9 (0 to 27)" hint={<small className="muted">{phqBand(d.needs.phq)}</small>}>
            <input type="number" min={0} max={27} value={d.needs.phq ?? ''} onChange={(ev) => set((x) => void (x.needs.phq = numOrNull(ev.target.value)))} />
          </Field>
          <Field label="GAD-7 (0 to 21)" hint={<small className="muted">{gadBand(d.needs.gad)}</small>}>
            <input type="number" min={0} max={21} value={d.needs.gad ?? ''} onChange={(ev) => set((x) => void (x.needs.gad = numOrNull(ev.target.value)))} />
          </Field>
        </div>
      </div>

      <div className="card">
        <h2>Therapist details</h2>
        <p className="muted small" style={{ margin: '0 0 16px' }}>Goes on the request. We verify the NPI against the national NPPES registry.</p>
        <div className="grid2">
          <Field label="Therapist name"><input type="text" value={d.therapist.name} placeholder="Full name" onChange={(ev) => set((x) => void (x.therapist.name = ev.target.value))} /></Field>
          <Field label="NPI" hint={d.therapist.npi ? <small className={npiOk ? 'ok' : 'err'}>{npiOk ? '✓ Valid NPI format (check digit verified)' : 'Check digit doesn’t match'}</small> : undefined}>
            <div className="row" style={{ flexWrap: 'nowrap' }}>
              <input type="text" inputMode="numeric" maxLength={10} value={d.therapist.npi} placeholder="10 digits" onChange={(ev) => set((x) => { x.therapist.npi = ev.target.value.replace(/\D/g, ''); x.therapist.verified = null; })} />
              {meta.integrations.nppes && <button type="button" className="btn ghost" disabled={!npiOk || looking} onClick={lookup} style={{ flex: 'none' }}>{looking ? <Spinner /> : 'Look up'}</button>}
            </div>
          </Field>
        </div>
        {lookupErr && (d.therapist.npi === DEMO_NPI
          ? <p className="small muted" style={{ marginTop: 10 }}>The registry has no record for {DEMO_NPI}. It is the CMS example NPI used for this sample patient. Enter a real therapist&rsquo;s NPI to see their live record.</p>
          : <p className="err" style={{ marginTop: 10 }}>{lookupErr}</p>)}
        {v && (
          <div className="verified fade">
            <div className="row between">
              <b>{v.name}{v.credential ? `, ${v.credential}` : ''}</b>
              <Pill tone={v.status === 'Active' ? 'green' : 'orange'}>NPPES {v.status || 'record'}</Pill>
            </div>
            <div className="small muted">{v.taxonomy}{v.license ? ` · License ${v.license}` : ''}{v.city ? ` · ${v.city}, ${v.state}` : ''}</div>
            {nameMismatch && <div className="small" style={{ color: 'var(--orange)', marginTop: 6 }}>The registry name doesn&rsquo;t match the name entered. Check the NPI.</div>}
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------------- Step 3: network evidence ---------------- */

export function NetworkStep({ d, set }: StepProps) {
  const [running, setRunning] = useState(false);
  const [note, setNote] = useState('');
  const toast = useToast();
  const cancelled = useRef(false);
  useEffect(() => {
    cancelled.current = false;
    return () => void (cancelled.current = true);
  }, []);
  const a = d.directory ? analyzeNetwork(d) : null;
  const rule = ruleFor(d.patient.state);
  const first = d.patient.name.split(' ')[0] || 'the patient';
  const ran = !!d.directory?.some((x) => x.outcome) || running;

  const run = async () => {
    setRunning(true);
    try {
      const scan = await api.scan(d);
      setNote(scan.note);
      // The server has already contacted every fitting listing; reveal results one by one.
      const hidden = scan.entries.map((x) => (x.match ? { ...x, outcome: null, appt: '', at: null } : x));
      set((x) => { x.directory = hidden; x.snapshotAt = scan.snapshotAt; x.routeKey = null; });
      for (const row of scan.entries.filter((x) => x.match)) {
        await new Promise((res) => setTimeout(res, 140));
        if (cancelled.current) return;
        set((x) => void (x.directory = x.directory!.map((r) => (r.id === row.id ? row : r))));
      }
    } catch (err) {
      toast('Network check failed: ' + (err as Error).message);
    } finally {
      if (!cancelled.current) setRunning(false);
    }
  };

  const edit = (id: string, patch: { outcome?: Outcome; appt?: string }) =>
    set((x) => {
      x.routeKey = null;
      x.directory = x.directory!.map((row) => {
        if (row.id !== id) return row;
        const next = { ...row, ...patch, manual: true, seal: undefined };
        if (patch.outcome) {
          const dated = patch.outcome === 'offered' || patch.outcome === 'teleonly';
          next.appt = dated ? row.appt || toIso(addBusinessDays(Date.now(), 20)) : '';
        }
        return next;
      });
    });

  const funnel: [string, number, string][] = a
    ? [
        [`Listed near ${d.patient.zip}`, a.listed, ''],
        ['Lists the needed treatment', a.match, ''],
        ['Reachable', a.reach, ''],
        ['Confirms in network', a.inn, ''],
        ['Taking patients for this need', a.acc, ''],
        [d.needs.format === 'inperson' ? 'Can see them in person' : 'Can see them', a.fmtOk, 'o'],
        [`Within ${a.std.n} ${a.std.unit} days`, a.within, a.within ? 'g' : 'o'],
      ]
    : [];

  return (
    <div className="stack">
      <div className="card">
        <div className="row between">
          <div>
            <h2>Does {d.patient.payer}&rsquo;s network actually work for {first}?</h2>
            <p className="muted small" style={{ margin: 0 }}>We pull every in-network listing near {d.patient.zip}, keep the ones that fit, and contact each one.</p>
          </div>
          <button className="btn" disabled={running} onClick={run}>{running ? <><Spinner /> Contacting</> : ran ? 'Run again' : 'Run network check'}</button>
        </div>
        {a && ran && (
          <>
            <div className="funnel" style={{ marginTop: 20 }}>
              {funnel.map(([l, v, k]) => (
                <div className="fr" key={l}>
                  <span>{l}</span>
                  <div className="bar"><b className={k} style={{ width: `${a.listed ? Math.max(v ? 3 : 0, (v / a.listed) * 100) : 0}%` }} /></div>
                  <b className="num" style={{ textAlign: 'right' }}>{v}</b>
                </div>
              ))}
            </div>
            <p className="tiny" style={{ margin: '12px 0 0' }}>
              Directory snapshot saved {d.snapshotAt ? fmtStamp(d.snapshotAt) : ''}. {note || 'Sandbox directory with fictional providers. Outreach is simulated in this demo.'}
            </p>
          </>
        )}
      </div>

      {a?.complete && !running && (
        <div className={`verdict ${a.inadequate ? 'bad' : 'ok'} fade`}>
          <h2>{a.inadequate ? `${d.patient.payer} can’t meet the ${a.std.bench ? 'access' : rule.name} standard` : 'A fitting in-network therapist is available'}</h2>
          <div>
            {a.inadequate
              ? `We contacted ${a.contacted} therapists who list ${d.needs.specs.join(' or ')}. ${a.earliest ? `The earliest suitable appointment is ${a.earliest.wait} ${a.std.unit} days away (${fmtDate(fromIso(a.earliest.appt))}).` : 'None could offer a suitable appointment.'} The standard is ${a.std.label}.`
              : `${a.earliest!.name} can see ${first} in ${a.earliest!.wait} ${a.std.unit} days. Switching would be the cheapest option; we’ll still show every route.`}
          </div>
        </div>
      )}

      {a && ran && (
        <div className="card">
          <div className="row between">
            <h2>Contact log</h2>
            <span className="tiny">Results are editable to test scenarios; edits are marked as entered by hand</span>
          </div>
          <div className="scroll">
            <table className="mt">
              <thead><tr><th>Therapist</th><th>Listed for</th><th>Format</th><th>Result</th><th>Appointment</th></tr></thead>
              <tbody>
                {d.directory!.filter((x) => x.match).map((x) => (
                  <tr key={x.id}>
                    <td><b>{x.name}</b>{x.cred && `, ${x.cred}`}<div className="tiny">{x.dist ? `${x.dist} mi · ` : ''}{x.at ? fmtStamp(x.at) : 'queued'}{x.manual ? ' · entered by hand' : ''}</div></td>
                    <td className="small">{x.specs.filter((s) => d.needs.specs.includes(s)).join(', ')}</td>
                    <td className="small">{x.format}</td>
                    <td>
                      {x.outcome ? (
                        <select aria-label={`Result for ${x.name}`} value={x.outcome} onChange={(ev) => edit(x.id, { outcome: ev.target.value as Outcome })}>
                          {Object.entries(OUTCOME_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                        </select>
                      ) : <Spinner />}
                    </td>
                    <td>
                      {x.outcome === 'offered' || x.outcome === 'teleonly'
                        ? <input type="date" aria-label={`Appointment for ${x.name}`} value={x.appt} onChange={(ev) => edit(x.id, { appt: ev.target.value })} />
                        : <span className="tiny">&ndash;</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- Step 4: route ---------------- */

const STRENGTH_TONE: Record<Strength, string> = { Strong: 'green', Good: 'blue', Possible: '', Protective: 'blue', Fallback: '', 'Not available': '' };
const PLAN_LABEL: Record<PlanType, string> = { fully: 'fully insured', indiv: 'individual', self: 'self-funded', unsure: 'possibly fully insured' };

export function RouteStep({ d, set }: StepProps) {
  const routes = buildRoutes(d);
  const best = bestRoute(d);
  return (
    <div className="stack">
      <div>
        <h2>The strongest way to ask</h2>
        <p className="muted small" style={{ margin: '0 0 6px' }}>Based on {ruleFor(d.patient.state).name} rules, a {PLAN_LABEL[d.patient.plan]} plan, and your evidence.</p>
      </div>
      {routes.map((r) => {
        const selectable = !r.disabled && !r.infoOnly;
        const on = d.routeKey === r.key;
        return (
          <div
            key={r.key}
            className={`route ${on ? 'on' : ''} ${r.disabled ? 'off' : ''}`}
            role={selectable ? 'radio' : undefined}
            aria-checked={selectable ? on : undefined}
            tabIndex={selectable ? 0 : undefined}
            onClick={() => selectable && set((x) => void (x.routeKey = r.key))}
            onKeyDown={(ev) => selectable && (ev.key === 'Enter' || ev.key === ' ') && (ev.preventDefault(), set((x) => void (x.routeKey = r.key)))}
          >
            <div>{selectable && <div className="radio" />}</div>
            <div>
              <div className="row between">
                <h3>{r.title} {r.key === best && <Pill tone="blue">Recommended</Pill>}</h3>
                <Pill tone={STRENGTH_TONE[r.strength]}>{r.strength}</Pill>
              </div>
              <p className="small" style={{ margin: '6px 0 0' }}>{r.why}</p>
              {r.cite && (
                <p className="tiny" style={{ margin: '6px 0 0' }}>
                  {r.url ? <a href={r.url} target="_blank" rel="noreferrer" onClick={(ev) => ev.stopPropagation()}>{r.cite}</a> : r.cite}
                  {r.clock ? ` · ${r.clock.label}` : ''}
                </p>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ---------------- Step 5: request packet ---------------- */

export function RequestStep({ d, set, meta, onFile, filing }: StepProps & { onFile: () => void; filing: boolean }) {
  const [drafting, setDrafting] = useState(false);
  const toast = useToast();
  const rate = d.request.rate ?? askRate(d);
  const mc = medicareRate(d);
  const pr = payerRate(d);
  const fee = d.therapist.fee;
  const hi = Math.max(fee, rate) * 1.08;
  const lo = Math.min(mc, pr ?? mc) * 0.85;
  const pos = (v: number) => `${Math.min(100, Math.max(0, ((v - lo) / (hi - lo)) * 100)).toFixed(1)}%`;

  useEffect(() => {
    if (d.request.rate == null) set((x) => void (x.request.rate = askRate(x)));
  }, [d.request.rate, set]);

  const draft = async () => {
    setDrafting(true);
    try {
      const r = await api.draftSummary(d);
      set((x) => void (x.summary = r.text));
      toast(r.source === 'claude' ? 'Drafted with Claude. Review before signing.' : 'Drafted from case facts. Add ANTHROPIC_API_KEY to draft with Claude.');
    } catch (err) {
      toast('Drafting failed: ' + (err as Error).message);
    } finally {
      setDrafting(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(packetText(d));
      toast('Packet copied');
    } catch {
      toast('Copy was blocked by the browser');
    }
  };

  return (
    <div className="side2">
      <div className="stack">
        <div className="row between">
          <h2>Request packet</h2>
          <button className="btn ghost sm" onClick={copy}>Copy text</button>
        </div>
        <Packet c={d} />
      </div>
      <div className="stack sticky">
        <div className="card">
          <h3>Rate to propose</h3>
          <p className="tiny" style={{ margin: '0 0 6px' }}>The insurer pays this per session under the agreement.</p>
          <div className="anch" aria-hidden="true">
            <div className="t" />
            <div className="m" style={{ left: pos(mc) }} /><div className="lb" style={{ left: pos(mc) }}>Medicare</div>
            {pr && (<><div className="m" style={{ left: pos(pr) }} /><div className="lb" style={{ left: pos(pr), top: Math.abs(pr - mc) < (hi - lo) * 0.12 ? -2 : 40 }}>{d.patient.payer.split(' ')[0]} avg</div></>)}
            <div className="m" style={{ left: pos(fee) }} /><div className="lb" style={{ left: pos(fee) }}>Fee</div>
            <div className="m ask" style={{ left: pos(rate) }} /><div className="lt" style={{ left: pos(rate), color: 'var(--blue)' }}>{money(rate)}</div>
          </div>
          <div style={{ marginTop: 8 }}>
            <Field label="Proposed rate ($)"><input type="number" value={d.request.rate ?? ''} onChange={(ev) => set((x) => void (x.request.rate = numOrNull(ev.target.value)))} /></Field>
          </div>
          <dl className="kv" style={{ marginTop: 12 }}>
            <dt>Medicare 2026 ({isDoctoral(d.therapist.cred) ? 'psychologist' : 'therapist'})</dt><dd className="num">{money2(mc)}</dd>
            <dt>{d.patient.payer} national avg</dt><dd className="num">{pr ? money2(pr) : 'Not published'}</dd>
            <dt>Walk-away floor</dt><dd className="num">{money2(floorRate(d))}</dd>
          </dl>
          <p className="tiny" style={{ margin: '8px 0 0' }}>Sources: <a href={MEDICARE_SOURCE} target="_blank" rel="noreferrer">CMS 2026 fee schedule</a>; <a href={RATE_SOURCE} target="_blank" rel="noreferrer">PayerPrice 90837 averages, Aug 2026</a>.</p>
        </div>

        <div className="card">
          <div className="grid2">
            <Field label="Sessions"><input type="number" min={1} value={d.request.sessions || ''} onChange={(ev) => set((x) => void (x.request.sessions = Number(ev.target.value) || 0))} /></Field>
            <Field label="Months"><input type="number" min={1} value={d.request.months || ''} onChange={(ev) => set((x) => void (x.request.months = Number(ev.target.value) || 0))} /></Field>
          </div>
          <div style={{ marginTop: 12 }}>
            <Field label="Clinical need summary">
              <textarea value={d.summary} placeholder={defaultSummary(d)} onChange={(ev) => set((x) => void (x.summary = ev.target.value))} />
            </Field>
          </div>
          <button className="btn ghost sm" style={{ marginTop: 8 }} disabled={drafting} onClick={draft}>
            {drafting ? <><Spinner /> Drafting</> : meta.integrations.anthropic ? 'Draft with Claude' : 'Draft from case facts'}
          </button>
          <div className="tiny" style={{ marginTop: 4 }}>Uses only the facts in this case. The therapist reviews and signs.</div>
        </div>

        <div className="card">
          <h3>Signatures</h3>
          <label className="row small check">
            <input type="checkbox" checked={d.signatures.therapist} onChange={(ev) => set((x) => void (x.signatures.therapist = ev.target.checked))} />
            {d.therapist.name || 'The therapist'} attests the clinical information is accurate
          </label>
          <label className="row small check">
            <input type="checkbox" checked={d.signatures.patient} onChange={(ev) => set((x) => void (x.signatures.patient = ev.target.checked))} />
            {d.patient.name || 'The patient'} authorizes Parity to act on their behalf
          </label>
          <button className="btn" style={{ width: '100%', marginTop: 16 }} disabled={!(d.signatures.therapist && d.signatures.patient) || filing} onClick={onFile}>
            {filing ? <><Spinner /> Filing</> : `File with ${d.patient.payer}`}
          </button>
        </div>
      </div>
    </div>
  );
}
