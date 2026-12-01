import { addBusinessDays, businessDaysBetween, calendarDaysBetween, fromIso, toIso } from './calendar.ts';
import { CREDENTIALS, SPECIALTIES } from './catalog.ts';
import { BENCHMARK_STD, ruleFor } from './rules.ts';
import type { Case, DirectoryEntry, ListingFormat, Outcome } from './types.ts';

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
export function sandboxDirectory(c: Pick<Case, 'id' | 'patient' | 'needs'>): DirectoryEntry[] {
  const r = rng(hash(c.patient.zip + c.patient.payer + c.needs.specs.join() + c.id));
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
    rows.push({
      id: 'p' + i, name, cred: pick(CREDENTIALS), specs: [...specs], dist: +(0.4 + r() * 12).toFixed(1), format,
      match: c.needs.specs.some((s) => specs.has(s)), outcome: null, appt: '', at: null, source: 'sandbox',
    });
  }
  while (rows.filter((x) => x.match).length < 7 && c.needs.specs.length) {
    const x = rows.find((y) => !y.match);
    if (!x) break;
    x.specs.push(c.needs.specs[0]);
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
export function simulateNetworkCheck(c: Pick<Case, 'id' | 'needs'>, rows: DirectoryEntry[], snapshotAt: number): DirectoryEntry[] {
  const r = rng(hash(c.id + snapshotAt));
  let k = 0;
  const done = rows.map((x) => (x.match ? simulateOutreach(c, x, r, snapshotAt + ++k * 4e4) : x));
  return ensureLateOffer(done, r, snapshotAt);
}

export interface NetworkAnalysis {
  listed: number;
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
