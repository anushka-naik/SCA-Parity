import { useEffect, useRef, useState } from 'react';
import { fromIso } from '../../shared/calendar.ts';
import { askRate, gadBand, payerRate, MEDICARE_SOURCE, phqBand, RATE_SOURCE } from '../../shared/catalog.ts';
import { estimate } from '../../shared/estimate.ts';
import { DEMO_NPI } from '../../shared/factory.ts';
import { analyzeNetwork, DEFAULT_PREFS } from '../../shared/network.ts';
import { isValidNpi } from '../../shared/npi.ts';
import { defaultSummary, fmtDate, fmtStamp, packetText } from '../../shared/packet.ts';
import { bestRoute, buildRoutes, type Strength } from '../../shared/routes.ts';
import { ruleFor } from '../../shared/rules.ts';
import { filingBlocker } from '../../shared/workflow.ts';
import type { Case, Cpt, Credential, Format, PlanType, Prefs, StateCode, TimeSlot } from '../../shared/types.ts';
import { api } from '../api.ts';
import { Packet } from '../components/Packet.tsx';
import { CaseChecklist } from '../components/CaseChecklist.tsx';
import { ArrowRight, Check, ChevronDown, Clock, Languages, Radar, RefreshCw, ScrollText, ShieldCheck } from 'lucide-react';
import { navigate } from '../App.tsx';
import { NetworkMap } from '../components/NetworkMap.tsx';
import { InsuranceCard } from '../components/InsuranceCard.tsx';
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

  const rule = meta.rules[d.patient.state];
  return (
    <div className="stack">
      <div className="card">
        <div className="coverage-grid">
          <InsuranceCard d={d} stateName={rule?.name ?? 'state'} />
          <div className="stack" style={{ gap: 12 }}>
            <div className="grid2">
              <Field label="Patient name"><input type="text" value={d.patient.name} placeholder="Full name" onChange={(ev) => patient('name', ev.target.value)} /></Field>
              <Field label="ZIP code"><input type="text" inputMode="numeric" maxLength={5} value={d.patient.zip} placeholder="10025" onChange={(ev) => patient('zip', ev.target.value.replace(/\D/g, ''))} /></Field>
              <Field label="Insurer">
                <select value={d.patient.payer} onChange={(ev) => patient('payer', ev.target.value, true)}>
                  {meta.payers.map((p) => <option key={p}>{p}</option>)}
                </select>
              </Field>
              <Field label="State">
                <select value={d.patient.state} onChange={(ev) => patient('state', ev.target.value as StateCode)}>
                  {Object.entries(meta.rules).map(([k, r]) => <option key={k} value={k}>{r.name}</option>)}
                </select>
              </Field>
              <Field label={meta.integrations.stedi ? 'Member ID (for a live check)' : 'Member ID'}><input type="text" value={d.patient.memberId} placeholder="Optional in sandbox" onChange={(ev) => patient('memberId', ev.target.value)} /></Field>
              {meta.integrations.stedi && <Field label="Date of birth"><input type="date" value={d.patient.dob} onChange={(ev) => patient('dob', ev.target.value)} /></Field>}
            </div>
            <div className="field">
              <span>Plan type</span>
              <Seg<PlanType> label="Plan type" value={d.patient.plan} onChange={(v) => patient('plan', v)} options={[['fully', 'Employer, fully insured'], ['indiv', 'Individual'], ['self', 'Self-funded'], ['unsure', 'Not sure']]} />
            </div>
            {d.patient.plan === 'self' && <p className="small" style={{ color: 'var(--orange)', margin: 0 }}>State access laws usually don&rsquo;t reach self-funded plans. We&rsquo;ll lean on the plan&rsquo;s own exception policy and federal directory rules.</p>}
            {d.patient.plan === 'unsure' && <p className="small muted" style={{ margin: 0 }}>We&rsquo;ll treat it as fully insured for now and flag it for review.</p>}
          </div>
        </div>
      </div>

      <div className="card">
        <h2>Your therapist <span className="muted" style={{ fontWeight: 400 }}>(optional for now)</span></h2>
        <p className="muted small" style={{ margin: '4px 0 12px' }}>No therapist yet? Leave these as they are. The fee is used to estimate what out-of-network care costs.</p>
        <div className="grid4">
          <Field label="Distance from patient (mi)"><input type="number" min={0} step={0.1} value={d.therapist.miles ?? ''} placeholder="Optional" onChange={(ev) => set((x) => void (x.therapist.miles = numOrNull(ev.target.value)))} /></Field>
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
          </div>
          <div className="row">
            <label className="small muted row" style={{ gap: 6, cursor: 'pointer' }}>
              <input type="checkbox" checked={d.noOON} onChange={(ev) => set((x) => { x.noOON = ev.target.checked; x.benefits = null; })} /> Plan has no out-of-network benefits
            </label>
            <button className={d.benefits ? 'btn ghost' : 'btn'} disabled={checking} onClick={check}>{checking ? <><Spinner /> Checking</> : d.benefits ? <><RefreshCw size={15} /> Check again</> : <><ShieldCheck size={16} /> Check benefits</>}</button>
          </div>
        </div>
        {e && d.benefits && (
          <div className="fade">
            <div className="hero" style={{ marginTop: 18 }}>
              <div className="a">
                <div className="small muted">Out of network today</div>
                <div className="big num" style={{ margin: '6px 0 4px' }}>{money(e.after)}</div>
                <div className="small muted">per session after the deductible</div>
                <div className="small" style={{ marginTop: 10 }}><b className="num">{money(e.oonTotal)}</b> for {e.n} sessions</div>
              </div>
              <div className="b">
                <div className="small lead" style={{ fontWeight: 650 }}>If in-network pricing is approved</div>
                <div className="big num" style={{ margin: '6px 0 4px' }}>{money(e.copay)}</div>
                <div className="small muted">copay per session</div>
                <div className="small" style={{ marginTop: 10 }}>Saves <b className="num">{money(e.saved)}</b> over {e.n} sessions</div>
              </div>
            </div>
            <details className="disclosure" style={{ marginTop: 18 }}>
              <summary>Plan details and sources<span className="meta">{d.benefits.source === 'stedi' ? 'Live 271' : 'Sandbox'}</span><ChevronDown size={16} className="chev" /></summary>
              <div className="body">
                <div className="grid2">
                  <dl className="elig">
                    <div><dt>Out-of-network benefits</dt><dd>{d.benefits.hasOON ? 'Yes' : 'None'}</dd></div>
                    <div><dt>OON deductible</dt><dd className="num">{money(d.benefits.ded)} ({money(d.benefits.met)} met)</dd></div>
                    <div><dt>OON coinsurance</dt><dd>{Math.round(d.benefits.coins * 100)}%</dd></div>
                    <div><dt>OON out-of-pocket max</dt><dd className="num">{money(d.benefits.oop)}</dd></div>
                  </dl>
                  <dl className="elig">
                    <div><dt>Expected allowed amount</dt><dd className="num">{money2(e.allowed)}</dd></div>
                    <div><dt>Based on</dt><dd>{payerRate(d) ? `${d.patient.payer} national avg` : 'Medicare 2026'}</dd></div>
                    <div><dt>In-network copay</dt><dd className="num">{money(d.benefits.copay)}</dd></div>
                    <div><dt>Source</dt><dd><Pill tone={d.benefits.source === 'stedi' ? 'green' : ''}>{d.benefits.source === 'stedi' ? 'Live 271' : 'Sandbox'}</Pill></dd></div>
                  </dl>
                </div>
                <p className="tiny" style={{ margin: '12px 0 0' }}>
                  {d.benefits.notes?.join(' ')} Trace {d.benefits.trace}. Allowed amounts use the <a href={MEDICARE_SOURCE} target="_blank" rel="noreferrer">Medicare 2026 fee schedule</a> or a <a href={RATE_SOURCE} target="_blank" rel="noreferrer">payer national average</a> where one is published. Projections use the {e.n} sessions in the request and include the out-of-network out-of-pocket max.
                </p>
              </div>
            </details>
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------------- Step 2: clinical needs and therapist ---------------- */

const TIME_SLOTS: TimeSlot[] = ['Daytime', 'Evenings', 'Weekends'];
const prefsOf = (c: Case): Prefs => c.needs.prefs ?? DEFAULT_PREFS;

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

  const prefs = prefsOf(d);
  /** Requirement changes redraw the evidence, so the old scan and route are cleared. */
  const need = (fn: (n: Case['needs']) => void) =>
    set((x) => {
      fn(x.needs);
      x.directory = null;
      x.routeKey = null;
    });

  const nameMismatch = v && d.therapist.name && !v.name.toLowerCase().split(' ').some((p) => d.therapist.name.toLowerCase().includes(p));

  return (
    <div className="stack">
      <div className="card fgroup">
        <div className="fgroup-head">
          <span className="tag req">Required</span>
          <div>
            <h2>Requirements</h2>
            <p>The insurer must find an in-network therapist who meets all of these.</p>
          </div>
        </div>
        <div>
          <div className="frow">
            <span>Treatment</span>
            <div className="chips">
              {meta.specialties.map((s) => {
                const on = d.needs.specs.includes(s);
                return (
                  <button key={s} type="button" className={`chip ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => need((x) => (x.specs = on ? x.specs.filter((y) => y !== s) : [...x.specs, s]))}>
                    {on && <Check size={13} strokeWidth={3} />}{s}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="frow">
            <span>Session format</span>
            <Seg<Format> label="Session format" value={d.needs.format} onChange={(f) => need((x) => (x.format = f))} options={[['inperson', 'In person is needed'], ['either', 'Telehealth is fine']]} />
          </div>
          {d.needs.format === 'inperson' && (
            <>
              <div className="frow">
                <span>Travel distance</span>
                <Seg<string> label="Travel distance" value={String(d.needs.maxMiles ?? 'any')} onChange={(v) => need((x) => (x.maxMiles = v === 'any' ? null : Number(v)))} options={[['3', '3 mi'], ['5', '5 mi'], ['10', '10 mi'], ['15', '15 mi'], ['any', 'Any']]} />
              </div>
              <div className="frow" style={{ alignItems: 'start' }}>
                <span>Why in person<small>From your health records or therapist</small></span>
                <textarea value={d.needs.reason} placeholder="Clinical reason in-person care is needed" onChange={(ev) => set((x) => void (x.needs.reason = ev.target.value))} />
              </div>
            </>
          )}
          <div className="frow">
            <span>Language</span>
            <div className="chips">
              {meta.languages.map((l) => (
                <button key={l} type="button" className={`chip ${d.needs.language === l ? 'on' : ''}`} aria-pressed={d.needs.language === l} onClick={() => need((x) => (x.language = l))}>
                  <Languages size={13} />{l}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="card fgroup">
        <div className="fgroup-head">
          <span className="tag pref">Preference</span>
          <div>
            <h2>Preferences</h2>
            <p>Highlighted on the map. Not used as evidence.</p>
          </div>
        </div>
        <div>
          <div className="frow">
            <span>Therapist gender</span>
            <Seg<Prefs['gender']> label="Therapist gender" value={prefs.gender} onChange={(g) => set((x) => void (x.needs.prefs = { ...prefsOf(x), gender: g }))} options={[['Any', 'No preference'], ['Woman', 'Woman'], ['Man', 'Man'], ['Nonbinary', 'Nonbinary']]} />
          </div>
          <div className="frow">
            <span>Availability</span>
            <div className="chips">
              {TIME_SLOTS.map((t) => {
                const on = prefs.times.includes(t);
                return (
                  <button key={t} type="button" className={`chip ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => set((x) => {
                    const p = prefsOf(x);
                    x.needs.prefs = { ...p, times: on ? p.times.filter((y) => y !== t) : [...p.times, t] };
                  })}>
                    <Clock size={13} />{t}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <div className="card">
        <h2>Clinical picture</h2>
        <div style={{ height: 12 }} />
        <div className="grid3">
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
        <h2>Therapist details <span className="muted" style={{ fontWeight: 400 }}>(optional for now)</span></h2>
        <p className="muted small" style={{ margin: '0 0 16px' }}>Needed before you file, since the request names who it covers. Verified against the national NPI registry.</p>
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
        await new Promise((res) => setTimeout(res, 180));
        if (cancelled.current) return;
        set((x) => void (x.directory = x.directory!.map((r) => (r.id === row.id ? row : r))));
      }
    } catch (err) {
      toast('Network check failed: ' + (err as Error).message);
    } finally {
      if (!cancelled.current) setRunning(false);
    }
  };

  const lang = d.needs.language && d.needs.language !== 'English' ? d.needs.language : null;
  const miles = d.needs.format === 'inperson' && d.needs.maxMiles ? d.needs.maxMiles : null;
  return (
    <div className="stack">
      <div className="xhead">
        <div className="ring" style={{ ['--p' as string]: a && a.match ? a.contacted / a.match : 0 }} aria-hidden="true">
          <span>{a && ran ? a.match : '–'}</span>
        </div>
        <div style={{ flex: 1 }}>
          <h2 style={{ margin: 0 }}>{a && ran ? `${a.match} in-network therapists fit ${first}’s requirements` : `Check ${d.patient.payer}’s network near ${d.patient.zip || 'the patient'}`}</h2>
          {a && ran ? (
            <div className="row" style={{ gap: 6, marginTop: 6 }}>
              <span className="pill">{a.contacted} of {a.match} contacted</span>
              {a.complete && <span className="pill blue">{a.fmtOk} can see {first} {d.needs.format === 'inperson' ? 'in person' : ''}</span>}
              {a.complete && <span className={`pill ${a.within ? 'green' : 'orange'}`}>{a.within} within {a.std.n} {a.std.unit} days</span>}
            </div>
          ) : (
            <p className="muted small" style={{ margin: '4px 0 0' }}>We pull every in-network listing, keep the ones that meet {first}&rsquo;s requirements, and contact each one.</p>
          )}
        </div>
        <button className={ran && !running ? 'btn ghost' : 'btn'} disabled={running} onClick={run}>{running ? <><Spinner /> Contacting</> : ran ? <><RefreshCw size={15} /> Run again</> : <><Radar size={16} /> Run network check</>}</button>
      </div>

      {ran && (
        <div className="reqbar">
          <div className="chips">
            {d.needs.specs.map((s) => <span key={s} className="rchip">{s}<small>Treatment plan</small></span>)}
            {d.needs.format === 'inperson' && <span className="rchip">In person<small className={d.needs.reason ? 'ok' : ''}>{d.needs.reason ? 'Reason on file' : 'Needs a clinical reason'}</small></span>}
            {miles && <span className="rchip">Within {miles} mi<small>Travel limit</small></span>}
            {lang && <span className="rchip">{lang}<small>Language of care</small></span>}
            {d.needs.prefs?.gender && d.needs.prefs.gender !== 'Any' && <span className="rchip pref">{d.needs.prefs.gender}<small>Preference</small></span>}
            {d.needs.prefs?.times.map((t) => <span key={t} className="rchip pref">{t}<small>Preference</small></span>)}
          </div>
        </div>
      )}

      {a && ran && <NetworkMap d={d} running={running} std={a.std} />}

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

      {a?.complete && !running && (
        <p className="tiny" style={{ margin: 0 }}>
          Directory snapshot saved {d.snapshotAt ? fmtStamp(d.snapshotAt) : ''}. {note || 'Sandbox directory with fictional providers. Outreach is simulated in this demo.'}
        </p>
      )}

      {a?.complete && !running && (
        <button className="ledger-card" onClick={() => navigate({ name: 'evidence' })}>
          <span className="tile"><ScrollText size={18} /></span>
          <span>
            <strong>Contact record</strong>
            <small>{a.contacted} providers · {d.directory!.reduce((n, x) => n + (x.match ? (x.attempts?.length ?? (x.at ? 1 : 0)) : 0), 0)} timestamped attempts</small>
          </span>
          <span className="btn ghost sm">View <ArrowRight size={14} /></span>
        </button>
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
  const main = routes.filter((r) => r.key === best || r.key === d.routeKey);
  const rest = routes.filter((r) => !main.includes(r));
  const card = (r: (typeof routes)[number]) => {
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
  };
  return (
    <div className="stack">
      <p className="muted small" style={{ margin: 0 }}>{ruleFor(d.patient.state).name} rules · {PLAN_LABEL[d.patient.plan]} plan · your network evidence</p>
      {main.map(card)}
      {rest.length > 0 && (
        <details className="disclosure">
          <summary>Other routes<span className="meta">{rest.length}</span><ChevronDown size={16} className="chev" /></summary>
          <div className="body stack">{rest.map(card)}</div>
        </details>
      )}
    </div>
  );
}

/* ---------------- Step 5: request packet ---------------- */

export function RequestStep({ d, set, meta, onFile, filing }: StepProps & { onFile: () => void; filing: boolean }) {
  const [drafting, setDrafting] = useState(false);
  const [tab, setTab] = useState<'case' | 'packet'>('case');
  const toast = useToast();
  const blocker = filingBlocker(d, 5);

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
          <Seg<'case' | 'packet'> label="Request view" value={tab} onChange={setTab} options={[['case', 'Case checklist'], ['packet', 'Request packet']]} />
          {tab === 'packet' && <button className="btn ghost sm" onClick={copy}>Copy text</button>}
        </div>
        <div className="fade" key={tab}>
          {tab === 'case' ? <CaseChecklist c={d} onOpenPacket={() => { setTab('packet'); window.scrollTo({ top: 0, behavior: 'smooth' }); }} /> : <Packet c={d} />}
        </div>
      </div>
      <div className="stack sticky">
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
        </div>

        <div className="card">
          <h3>Therapist on the request</h3>
          <p className="muted small" style={{ margin: '4px 0 12px' }}>The insurer agrees to cover one named therapist.</p>
          <div className="grid2">
            <Field label="Therapist name"><input type="text" value={d.therapist.name} placeholder="Full name" onChange={(ev) => set((x) => void (x.therapist.name = ev.target.value))} /></Field>
            <Field label="NPI" hint={d.therapist.npi && !isValidNpi(d.therapist.npi) ? <small className="err">Check digit doesn’t match</small> : undefined}>
              <input type="text" inputMode="numeric" maxLength={10} value={d.therapist.npi} placeholder="10 digits" onChange={(ev) => set((x) => { x.therapist.npi = ev.target.value.replace(/\D/g, ''); x.therapist.verified = null; })} />
            </Field>
          </div>
        </div>

        <div className="card">
          <h3>Signatures</h3>
          <label className="row small check">
            <input type="checkbox" checked={d.signatures.therapist} onChange={(ev) => set((x) => void (x.signatures.therapist = ev.target.checked))} />
            <span>{d.therapist.name || 'The therapist'} attests the clinical information is accurate <span className="muted">(optional)</span></span>
          </label>
          {!d.signatures.therapist && <p className="tiny" style={{ margin: '2px 0 8px' }}>Without this, the request says the clinical information comes from your own health records.</p>}
          <label className="row small check">
            <input type="checkbox" checked={d.signatures.patient} onChange={(ev) => set((x) => void (x.signatures.patient = ev.target.checked))} />
            {d.patient.name || 'The patient'} authorizes Parity to act on their behalf
          </label>
          {blocker && <p className="err small" style={{ margin: '12px 0 0' }}>{blocker}</p>}
          <button className="btn" style={{ width: '100%', marginTop: 16 }} disabled={!!blocker || filing} onClick={onFile}>
            {filing ? <><Spinner /> Filing</> : `File with ${d.patient.payer}`}
          </button>
        </div>
      </div>
    </div>
  );
}
