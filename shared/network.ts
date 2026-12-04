import { addBusinessDays, businessDaysBetween, calendarDaysBetween, fromIso, toIso } from './calendar.ts';
import { CREDENTIALS, LANGUAGES, SPECIALTIES } from './catalog.ts';
import { BENCHMARK_STD, ruleFor } from './rules.ts';
import type { Attempt, Case, DirectoryEntry, Gender, ListingFormat, Outcome, Prefs, TimeSlot } from './types.ts';

export const OUTCOME_LABELS: Record<Outcome, string> = {
  disconnected: 'Number not in service',
  noanswer: 'No callback after 2 tries',
  full: 'Not taking new patients',
  notinnet: 'Says not in network for this plan',
  nospec: 'Does not offer this treatment',
  teleonly: 'Telehealth only',
  offered: 'Appointment offered',
};

const FIRST = ['Avery', 'Jordan', 'Priya', 'Marcus', 'Lena', 'Tomas', 'Grace', 'Omar', 'Hannah', 'Diego', 'Naomi', 'Samuel', 'Iris', 'Theo', 'Rosa', 'Malik', 'Clara', 'Ethan', 'Yuki', 'Nadia', 'Felix', 'Amara', 'Leo', 'Sofia'];
const WOMEN = new Set(['Priya', 'Lena', 'Grace', 'Hannah', 'Naomi', 'Iris', 'Rosa', 'Clara', 'Yuki', 'Nadia', 'Amara', 'Sofia']);
const NONBINARY = new Set(['Avery', 'Jordan']);
/** Share of sandbox clinicians who list each extra language (English is universal). */
const LANG_SHARE: Record<string, number> = { Spanish: 0.28, Mandarin: 0.1, Hindi: 0.08, Korean: 0.06, Arabic: 0.05 };

/* ---------- Requirements: these narrow the evidence the insurer must answer ---------- */

type Needs = Pick<Case['needs'], 'specs' | 'language' | 'maxMiles' | 'format'>;
export const treats = (x: Pick<DirectoryEntry, 'specs'>, n: Pick<Needs, 'specs'>) => n.specs.some((s) => x.specs.includes(s));
/** Unknown languages (some live directories) count as a pass rather than hiding the listing. */
export const speaks = (x: Pick<DirectoryEntry, 'languages'>, n: Pick<Needs, 'language'>) =>
  !n.language || n.language === 'English' || !x.languages || x.languages.includes(n.language);
/** Distance only binds when care has to be in person. */
export const reachable = (x: Pick<DirectoryEntry, 'dist'>, n: Pick<Needs, 'maxMiles' | 'format'>) =>
  n.format !== 'inperson' || !n.maxMiles || !x.dist || x.dist <= n.maxMiles;
export const fitsNeeds = (x: DirectoryEntry, n: Needs) => treats(x, n) && speaks(x, n) && reachable(x, n);

/* ---------- Preferences: these only highlight listings ---------- */

export const DEFAULT_PREFS: Prefs = { gender: 'Any', times: [] };
export function fitsPrefs(x: Pick<DirectoryEntry, 'gender' | 'times'>, p: Prefs = DEFAULT_PREFS): boolean {
  if (p.gender !== 'Any' && x.gender && x.gender !== p.gender) return false;
  if (p.times.length && x.times && !p.times.some((t) => x.times!.includes(t))) return false;
  return true;
}
export const hasPrefs = (p?: Prefs) => !!p && (p.gender !== 'Any' || p.times.length > 0);
const LAST = ['Whitfield', 'Okafor', 'Lindqvist', 'Barros', 'Hale', 'Moreau', 'Castellano', 'Abernathy', 'Nakamura', 'Sorensen', 'Delgado', 'Pryce', 'Kowalski', 'Ashworth', 'Ferrante', 'Iyer', 'Bellamy', 'Quist', 'Mendel', 'Varga'];

/** FNV-1a string hash. */
export function hash(s: string): number {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

/** Seeded PRNG (mulberry32), so sandbox data is reproducible per case. */
export function rng(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function fictionalName(r: () => number): string {
  return FIRST[Math.floor(r() * FIRST.length)] + ' ' + LAST[Math.floor(r() * LAST.length)];
}

/**
 * Sandbox directory: fictional providers listed near the patient's ZIP.
 * Shaped like what we would read from a payer directory; never real people.
 */
/** Demo cases (ids starting "demo-") share one seed, so the walkthrough tells the same story every time. */
export const DEMO_SEED = 'demo-305';
export const seedOf = (id: string) => (id.startsWith('demo-') ? DEMO_SEED : id);

export function sandboxDirectory(c: Pick<Case, 'id' | 'patient' | 'needs'>, seed = seedOf(c.id)): DirectoryEntry[] {
  const r = rng(hash(c.patient.zip + c.patient.payer + c.needs.specs.join() + seed));
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  const n = 22 + Math.floor(r() * 10);
  const rows: DirectoryEntry[] = [];
  const used = new Set<string>();
  for (let i = 0; i < n; i++) {
    let name: string;
    do name = fictionalName(r);
    while (used.has(name));
    used.add(name);
    const specs = new Set<string>();
    while (specs.size < 2) specs.add(pick(SPECIALTIES));
    if (r() < 0.42 && c.needs.specs.length) specs.add(pick(c.needs.specs));
    const format: ListingFormat = r() < 0.25 ? 'Telehealth only' : r() < 0.5 ? 'In person' : 'In person and telehealth';
    const first = name.split(' ')[0];
    const gender: Gender = NONBINARY.has(first) ? 'Nonbinary' : WOMEN.has(first) ? 'Woman' : 'Man';
    const languages = ['English', ...LANGUAGES.filter((l) => l !== 'English' && r() < (LANG_SHARE[l] ?? 0))];
    const times: TimeSlot[] = ['Daytime', ...(r() < 0.45 ? (['Evenings'] as const) : []), ...(r() < 0.22 ? (['Weekends'] as const) : [])];
    const row: DirectoryEntry = {
      id: 'p' + i, name, cred: pick(CREDENTIALS), specs: [...specs], dist: +(0.4 + r() * 12).toFixed(1), format,
      languages, gender, times, match: false, outcome: null, appt: '', at: null, source: 'sandbox',
    };
    row.match = fitsNeeds(row, c.needs);
    rows.push(row);
  }
  // A sandbox needs enough fitting listings to show real outreach. Adjust the closest misses.
  while (rows.filter((x) => x.match).length < 7 && c.needs.specs.length) {
    const x = rows.find((y) => !y.match);
    if (!x) break;
    if (!treats(x, c.needs)) x.specs.push(c.needs.specs[0]);
    if (!speaks(x, c.needs)) x.languages = [...(x.languages ?? ['English']), c.needs.language];
    if (!reachable(x, c.needs)) x.dist = +(0.4 + r() * Math.max(0.5, (c.needs.maxMiles ?? 12) - 0.6)).toFixed(1);
    x.match = true;
  }
  return rows;
}

const WEIGHTS: [Outcome, number][] = [
  ['disconnected', 0.17], ['noanswer', 0.24], ['full', 0.21], ['notinnet', 0.12],
  ['nospec', 0.08], ['teleonly', 0.06], ['offered', 0.12],
];

/** Sandbox outreach result for one listing (production: a call/email job). */
export function simulateOutreach(c: Pick<Case, 'needs'>, row: DirectoryEntry, r: () => number, now = Date.now()): DirectoryEntry {
  let x = r();
  let outcome: Outcome = 'offered';
  for (const [k, p] of WEIGHTS) {
    if (x < p) { outcome = k; break; }
    x -= p;
  }
  if (row.format === 'Telehealth only' && outcome === 'offered' && c.needs.format === 'inperson') outcome = 'teleonly';
  const appt = outcome === 'offered' || outcome === 'teleonly' ? toIso(addBusinessDays(now, 13 + Math.floor(r() * 22))) : '';
  return { ...row, outcome, appt, at: now };
}

/** Guarantees at least one late offer so the evidence shows the real wait. */
export function ensureLateOffer(rows: DirectoryEntry[], r: () => number, now = Date.now()): DirectoryEntry[] {
  const matched = rows.filter((x) => x.match);
  if (!matched.length || matched.some((x) => x.outcome === 'offered')) return rows;
  const target = matched.find((x) => x.outcome === 'full') ?? matched[matched.length - 1];
  return rows.map((x) => (x.id === target.id ? { ...x, outcome: 'offered', appt: toIso(addBusinessDays(now, 18 + Math.floor(r() * 10))) } : x));
}

/**
 * Runs outreach on every listing that fits the patient's needs (simulated in
 * this demo; production writes back real call and email results).
 * Seeded per case so the same case always gets the same results.
 */
export function simulateNetworkCheck(c: Pick<Case, 'id' | 'needs' | 'patient'>, rows: DirectoryEntry[], snapshotAt: number, seed = c.id.startsWith('demo-') ? DEMO_SEED : c.id + snapshotAt): DirectoryEntry[] {
  const r = rng(hash(seed));
  let k = 0;
  const done = rows.map((x) => (x.match ? simulateOutreach(c, x, r, snapshotAt + ++k * 4e4) : x));
  return logAttempts(c, ensureLateOffer(done, r, snapshotAt), snapshotAt, seed);
}

/** Outreach runs in this window after the directory snapshot. */
export const OUTREACH_WINDOW = 65 * 60e3;
const AREA: Record<string, string> = { NY: '212', CA: '415', MD: '410', IL: '312', MS: '601' };

/** A fictional number in the reserved 555-0100 to 555-0199 range. */
export const sandboxPhone = (state: string, key: string) => `(${AREA[state] ?? '202'}) 555-01${String(hash(key) % 100).padStart(2, '0')}`;

/**
 * Writes the attempt-by-attempt record for each contacted listing, in order,
 * through the outreach window. Uses its own seed so outcomes never change.
 */
function logAttempts(c: Pick<Case, 'needs' | 'patient'>, rows: DirectoryEntry[], snapshotAt: number, seed: string): DirectoryEntry[] {
  const r = rng(hash(seed + ':attempts'));
  const contacted = rows.filter((x) => x.match && x.outcome);
  const gap = Math.min(5 * 60e3, (OUTREACH_WINDOW - 3 * 60e3) / Math.max(1, contacted.length));
  const spec = c.needs.specs[0] ?? 'the requested treatment';
  const ref = () => 'OR-' + Math.floor(r() * 0xffffff).toString(16).toUpperCase().padStart(6, '0');
  const secs = (lo: number, hi: number) => Math.round(lo + r() * (hi - lo));
  let i = 0;
  return rows.map((x) => {
    if (!x.match || !x.outcome) return x;
    const t0 = snapshotAt + 3 * 60e3 + i++ * gap + Math.floor(r() * 40e3);
    const call = (t: number, party: string, note: string, s?: number) => ({ t, channel: 'Phone' as const, party, note, secs: s, ref: ref() });
    const date = x.appt ? fromIso(x.appt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '';
    let attempts: Attempt[];
    switch (x.outcome) {
      case 'disconnected':
        attempts = [call(t0, 'Carrier intercept', 'Number not in service', secs(8, 14)), { t: t0 + 90e3, channel: 'Email' as const, party: 'Directory email', note: 'No alternate contact listed; message undeliverable', ref: ref() }];
        break;
      case 'noanswer':
        attempts = [call(t0, 'Voicemail', 'No answer; voicemail left with callback number', secs(40, 75)), call(t0 + 150e3, 'Voicemail', 'Second call, no answer; follow-up email sent', secs(30, 60))];
        break;
      case 'full':
        attempts = [call(t0, 'Front desk', 'Not accepting new patients; no waitlist offered', secs(70, 160))];
        break;
      case 'notinnet':
        attempts = [call(t0, 'Billing office', `States the practice does not participate with ${c.patient.payer} for this plan`, secs(90, 200))];
        break;
      case 'nospec':
        attempts = [call(t0, 'Clinician', `Does not provide ${spec}`, secs(60, 140))];
        break;
      case 'teleonly':
        attempts = [call(t0, 'Scheduler', `Telehealth only; earliest new-patient video visit ${date}`, secs(120, 240))];
        break;
      default:
        attempts = [call(t0, 'Scheduler', `Earliest new-patient appointment ${date}`, secs(120, 260))];
    }
    const last = attempts[attempts.length - 1];
    return { ...x, phone: x.phone ?? sandboxPhone(c.patient.state, x.id + x.name), attempts, at: last.t + (last.secs ?? 0) * 1000 };
  });
}

export interface NetworkAnalysis {
  listed: number;
  /** Listings that offer the treatment, then also speak the language, then are close enough. */
  treat: number;
  lang: number;
  near: number;
  match: number;
  contacted: number;
  reach: number;
  inn: number;
  acc: number;
  fmtOk: number;
  within: number;
  earliest: (DirectoryEntry & { wait: number }) | null;
  std: { n: number; unit: 'business' | 'calendar'; label: string; bench?: boolean };
  inadequate: boolean;
  ghosts: number;
  complete: boolean;
}

/** Turns the contact log into the evidence funnel and a verdict. */
export function analyzeNetwork(c: Pick<Case, 'directory' | 'needs' | 'patient'>, now: Date | number = Date.now()): NetworkAnalysis {
  const rule = ruleFor(c.patient.state);
  const rows = c.directory ?? [];
  const matched = rows.filter((x) => x.match);
  const treat = rows.filter((x) => treats(x, c.needs));
  const lang = treat.filter((x) => speaks(x, c.needs));
  const near = lang.filter((x) => reachable(x, c.needs));
  const done = matched.filter((x) => x.outcome);
  const reach = done.filter((x) => x.outcome !== 'disconnected' && x.outcome !== 'noanswer');
  const inn = reach.filter((x) => x.outcome !== 'notinnet');
  const acc = inn.filter((x) => x.outcome !== 'full' && x.outcome !== 'nospec');
  const fmtOk = acc.filter((x) => !(x.outcome === 'teleonly' && c.needs.format === 'inperson'));
  const std = rule.std ?? BENCHMARK_STD;
  const wait = (x: DirectoryEntry) =>
    std.unit === 'business' ? businessDaysBetween(now, fromIso(x.appt)) : calendarDaysBetween(now, fromIso(x.appt));
  const timed = fmtOk.filter((x) => x.appt).map((x) => ({ ...x, wait: wait(x) })).sort((a, b) => a.wait - b.wait);
  const within = timed.filter((x) => x.wait <= std.n);
  return {
    listed: rows.length,
    treat: treat.length,
    lang: lang.length,
    near: near.length,
    match: matched.length,
    contacted: done.length,
    reach: reach.length,
    inn: inn.length,
    acc: acc.length,
    fmtOk: fmtOk.length,
    within: within.length,
    earliest: timed[0] ?? null,
    std,
    inadequate: done.length > 0 && within.length === 0,
    ghosts: done.filter((x) => x.outcome === 'notinnet').length,
    complete: matched.length > 0 && done.length === matched.length,
  };
}
