// server/app.ts
import { createReadStream, existsSync as existsSync2, statSync } from "node:fs";
import { extname, join, normalize, resolve as resolve2 } from "node:path";

// shared/catalog.ts
var MEDICARE = {
  "90837": { doc: 167, ther: 125.25 },
  "90834": { doc: 113.9, ther: 85.43 }
};
var PAYER_RATES = {
  Cigna: { "90837": 180.84 },
  UnitedHealthcare: { "90837": 138.6 }
};
var PAYERS = {
  Aetna: { stediId: "60054", sandbox: { copay: 30, ded: 1500, met: 400, coins: 0.3, oop: 6e3 } },
  "Anthem Blue Cross": { stediId: null, sandbox: { copay: 25, ded: 2e3, met: 0, coins: 0.4, oop: 7e3 } },
  Cigna: { stediId: "62308", sandbox: { copay: 35, ded: 1e3, met: 250, coins: 0.3, oop: 5e3 } },
  UnitedHealthcare: { stediId: "87726", sandbox: { copay: 30, ded: 2500, met: 800, coins: 0.4, oop: 8e3 } }
};
var PAYER_NAMES = Object.keys(PAYERS);
var CREDENTIALS = ["LCSW", "LMHC", "LMFT", "PhD", "PsyD"];
var SPECIALTIES = [
  "Trauma and EMDR",
  "DBT",
  "OCD and ERP",
  "Eating disorders",
  "Perinatal",
  "Child and teen",
  "LGBTQ+ affirming",
  "Couples",
  "Grief",
  "Substance use"
];
var LANGUAGES = ["English", "Spanish", "Mandarin", "Hindi", "Arabic", "Korean"];
var isDoctoral = (cred) => cred === "PhD" || cred === "PsyD";
var medicareRate = (c) => MEDICARE[c.therapist.cpt][isDoctoral(c.therapist.cred) ? "doc" : "ther"];
var payerRate = (c) => PAYER_RATES[c.patient.payer]?.[c.therapist.cpt] ?? null;
var allowedAmount = (c) => payerRate(c) ?? medicareRate(c);
var floorRate = (c) => Math.max(medicareRate(c), payerRate(c) ?? 0);
function askRate(c) {
  const f = floorRate(c);
  const fee = Number(c.therapist.fee) || 0;
  return Math.max(Math.round(f), Math.min(fee, Math.round(f * 1.3 / 5) * 5));
}
function phqBand(v) {
  if (v == null || Number.isNaN(v)) return "";
  if (v <= 4) return "Minimal";
  if (v <= 9) return "Mild";
  if (v <= 14) return "Moderate";
  if (v <= 19) return "Moderately severe";
  return "Severe";
}
function gadBand(v) {
  if (v == null || Number.isNaN(v)) return "";
  if (v <= 4) return "Minimal";
  if (v <= 9) return "Mild";
  if (v <= 14) return "Moderate";
  return "Severe";
}

// shared/rules.ts
var RULES_VERSION = "2026-12-01";
var RULES = {
  NY: {
    name: "New York",
    std: { n: 10, unit: "business", label: "10 business days for an initial outpatient behavioral health appointment" },
    clock: {
      n: 3,
      label: "3 business days after an access complaint for the insurer to name a participating provider who can meet the standard"
    },
    route: "Access complaint and out-of-network referral",
    remedy: "If no participating provider can treat the condition within the wait standard, the insurer must approve a referral to a non-participating provider at in-network cost sharing, even if the plan has no out-of-network benefits. The provider must be able to meet the standard and charge rates that are not excessive.",
    cite: "11 NYCRR 38.4 and 38.5",
    url: "https://www.dfs.ny.gov/system/files/documents/2025/02/rf-ins-reg230-text.pdf",
    telehealth: "Telehealth can satisfy the standard unless the member specifically asks for an in-person appointment (11 NYCRR 38.4(b)).",
    scope: "Comprehensive policies from DFS-regulated insurers and HMOs, issued, renewed, modified or amended on or after July 1, 2025.",
    regulator: { name: "NY Department of Financial Services", url: "https://www.dfs.ny.gov" }
  },
  CA: {
    name: "California",
    std: { n: 10, unit: "business", label: "10 business days for a non-urgent appointment with a non-physician mental health provider" },
    clock: null,
    route: "Timely access request: plan must arrange out-of-network care",
    remedy: "If medically necessary mental health care is not available in network within the geographic and timely access standards, the plan must arrange out-of-network care, and the enrollee pays no more than in-network cost sharing.",
    cite: "Cal. Health and Safety Code 1367.03(a)(5)(E) and 1374.72(d); Ins. Code 10144.5(d)",
    url: "https://www.dmhc.ca.gov/HealthCareinCalifornia/YourHealthCareRights/TimelyAccesstoCare.aspx",
    telehealth: "",
    scope: "Health plans regulated by DMHC and health insurers regulated by CDI.",
    regulator: { name: "CA Department of Managed Health Care", url: "https://www.dmhc.ca.gov" }
  },
  MD: {
    name: "Maryland",
    std: { n: 10, unit: "calendar", label: "10 calendar days for non-urgent mental health care" },
    clock: null,
    route: "Referral to an out-of-network provider",
    remedy: "When the carrier cannot provide reasonable access to an in-network provider, the member can ask for approval to see an out-of-network provider before services start. Approved mental health care costs no more than in network, with no balance billing. Distance standards for psychology and clinical social work: 10, 25 or 60 miles (urban, suburban, rural).",
    cite: "COMAR 31.10.44.05 and 31.10.44.06",
    url: "https://insurance.maryland.gov/Consumer/Pages/Request-to-See-an-Out-Of-Network-Provider.aspx",
    telehealth: "",
    scope: "Plans regulated by the Maryland Insurance Administration.",
    regulator: { name: "Maryland Insurance Administration", url: "https://insurance.maryland.gov" }
  },
  IL: {
    name: "Illinois",
    std: null,
    clock: null,
    route: "Network exception at in-network cost",
    remedy: "If the member made a good-faith effort to use in-network providers and none are available because of their number, type, or unreasonable distance or delay, the insurer must grant a network exception and cover the care at no greater cost than a preferred provider.",
    cite: "Network Adequacy and Transparency Act, 215 ILCS 124/10",
    url: "https://www.ilga.gov/legislation/ilcs/ilcs3.asp?ActID=3824&ChapterID=22",
    telehealth: "",
    scope: "Network plans regulated by the Illinois Department of Insurance.",
    regulator: { name: "Illinois Department of Insurance", url: "https://idoi.illinois.gov" }
  },
  MS: {
    name: "Mississippi",
    std: null,
    clock: null,
    route: "Care at no greater cost than in network",
    remedy: "If the network cannot provide a covered benefit, the carrier must make sure the member gets it at no greater cost than from a participating provider. If the member must travel more than 100 miles one way (or the distance standard, if greater), the carrier reimburses food, lodging and travel, up to $10,000 a policy year.",
    cite: "19 Miss. Code R. 3-14.05",
    url: "https://www.law.cornell.edu/regulations/mississippi/19-Miss-Code-R-SS-3-14-5",
    telehealth: "",
    scope: "Managed care plans regulated by the Mississippi Insurance Department.",
    regulator: { name: "Mississippi Insurance Department", url: "https://www.mid.ms.gov" }
  },
  OT: {
    name: "Another state",
    std: null,
    clock: null,
    route: null,
    remedy: "",
    cite: "",
    url: "",
    telehealth: "",
    scope: "",
    regulator: { name: "your state insurance department", url: "https://content.naic.org/state-insurance-departments" }
  }
};
var NSA = {
  cite: "No Surprises Act directory protections, 42 U.S.C. 300gg-115(b) and 29 U.S.C. 1185i(b)",
  url: "https://www.law.cornell.edu/uscode/text/42/300gg-115"
};
var BENCHMARK_STD = {
  n: 10,
  unit: "business",
  label: "10 business days (benchmark from NY and CA standards)",
  bench: true
};
var ruleFor = (state) => RULES[state] ?? RULES.OT;

// shared/calendar.ts
var FEDERAL_HOLIDAYS = /* @__PURE__ */ new Set([
  "2026-01-01",
  "2026-01-19",
  "2026-02-16",
  "2026-05-25",
  "2026-06-19",
  "2026-07-03",
  "2026-09-07",
  "2026-10-12",
  "2026-11-11",
  "2026-11-26",
  "2026-12-25",
  "2027-01-01",
  "2027-01-18",
  "2027-02-15",
  "2027-05-31",
  "2027-06-18",
  "2027-07-05",
  "2027-09-06",
  "2027-10-11",
  "2027-11-11",
  "2027-11-25",
  "2027-12-24",
  "2027-12-31",
  // New Year's Day 2028, observed
  "2028-01-17",
  "2028-02-21",
  "2028-05-29",
  "2028-06-19",
  "2028-07-04",
  "2028-09-04",
  "2028-10-09",
  "2028-11-10",
  "2028-11-23",
  "2028-12-25"
]);
var pad = (n) => String(n).padStart(2, "0");
var toIso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
var fromIso = (s) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
var isBusinessDay = (d) => d.getDay() % 6 !== 0 && !FEDERAL_HOLIDAYS.has(toIso(d));
function addBusinessDays(from, n) {
  const d = new Date(from);
  const step = n < 0 ? -1 : 1;
  let count = 0;
  while (count < Math.abs(n)) {
    d.setDate(d.getDate() + step);
    if (isBusinessDay(d)) count++;
  }
  return d;
}
var midnight = (d) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
};
function businessDaysBetween(a, b) {
  const x = midnight(a);
  const end = midnight(b);
  const step = x < end ? 1 : -1;
  let count = 0;
  while (toIso(x) !== toIso(end)) {
    x.setDate(x.getDate() + step);
    if (isBusinessDay(x)) count += step;
  }
  return count;
}
var calendarDaysBetween = (a, b) => Math.round((midnight(b).getTime() - midnight(a).getTime()) / 864e5);

// shared/network.ts
var FIRST = ["Avery", "Jordan", "Priya", "Marcus", "Lena", "Tomas", "Grace", "Omar", "Hannah", "Diego", "Naomi", "Samuel", "Iris", "Theo", "Rosa", "Malik", "Clara", "Ethan", "Yuki", "Nadia", "Felix", "Amara", "Leo", "Sofia"];
var WOMEN = /* @__PURE__ */ new Set(["Priya", "Lena", "Grace", "Hannah", "Naomi", "Iris", "Rosa", "Clara", "Yuki", "Nadia", "Amara", "Sofia"]);
var NONBINARY = /* @__PURE__ */ new Set(["Avery", "Jordan"]);
var LANG_SHARE = { Spanish: 0.28, Mandarin: 0.1, Hindi: 0.08, Korean: 0.06, Arabic: 0.05 };
var treats = (x, n) => n.specs.some((s) => x.specs.includes(s));
var speaks = (x, n) => !n.language || n.language === "English" || !x.languages || x.languages.includes(n.language);
var reachable = (x, n) => n.format !== "inperson" || !n.maxMiles || !x.dist || x.dist <= n.maxMiles;
var fitsNeeds = (x, n) => treats(x, n) && speaks(x, n) && reachable(x, n);
var LAST = ["Whitfield", "Okafor", "Lindqvist", "Barros", "Hale", "Moreau", "Castellano", "Abernathy", "Nakamura", "Sorensen", "Delgado", "Pryce", "Kowalski", "Ashworth", "Ferrante", "Iyer", "Bellamy", "Quist", "Mendel", "Varga"];
function hash(s) {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}
function rng(seed) {
  let s = seed | 0;
  return () => {
    s = s + 1831565813 | 0;
    let t = Math.imul(s ^ s >>> 15, 1 | s);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function fictionalName(r) {
  return FIRST[Math.floor(r() * FIRST.length)] + " " + LAST[Math.floor(r() * LAST.length)];
}
var DEMO_SEED = "demo-305";
var seedOf = (id) => id.startsWith("demo-") ? DEMO_SEED : id;
function sandboxDirectory(c, seed = seedOf(c.id)) {
  const r = rng(hash(c.patient.zip + c.patient.payer + c.needs.specs.join() + seed));
  const pick = (a) => a[Math.floor(r() * a.length)];
  const n = 22 + Math.floor(r() * 10);
  const rows = [];
  const used = /* @__PURE__ */ new Set();
  for (let i = 0; i < n; i++) {
    let name;
    do
      name = fictionalName(r);
    while (used.has(name));
    used.add(name);
    const specs = /* @__PURE__ */ new Set();
    while (specs.size < 2) specs.add(pick(SPECIALTIES));
    if (r() < 0.42 && c.needs.specs.length) specs.add(pick(c.needs.specs));
    const format = r() < 0.25 ? "Telehealth only" : r() < 0.5 ? "In person" : "In person and telehealth";
    const first = name.split(" ")[0];
    const gender = NONBINARY.has(first) ? "Nonbinary" : WOMEN.has(first) ? "Woman" : "Man";
    const languages = ["English", ...LANGUAGES.filter((l) => l !== "English" && r() < (LANG_SHARE[l] ?? 0))];
    const times = ["Daytime", ...r() < 0.45 ? ["Evenings"] : [], ...r() < 0.22 ? ["Weekends"] : []];
    const row = {
      id: "p" + i,
      name,
      cred: pick(CREDENTIALS),
      specs: [...specs],
      dist: +(0.4 + r() * 12).toFixed(1),
      format,
      languages,
      gender,
      times,
      match: false,
      outcome: null,
      appt: "",
      at: null,
      source: "sandbox"
    };
    row.match = fitsNeeds(row, c.needs);
    rows.push(row);
  }
  while (rows.filter((x) => x.match).length < 7 && c.needs.specs.length) {
    const x = rows.find((y) => !y.match);
    if (!x) break;
    if (!treats(x, c.needs)) x.specs.push(c.needs.specs[0]);
    if (!speaks(x, c.needs)) x.languages = [...x.languages ?? ["English"], c.needs.language];
    if (!reachable(x, c.needs)) x.dist = +(0.4 + r() * Math.max(0.5, (c.needs.maxMiles ?? 12) - 0.6)).toFixed(1);
    x.match = true;
  }
  return rows;
}
var WEIGHTS = [
  ["disconnected", 0.17],
  ["noanswer", 0.24],
  ["full", 0.21],
  ["notinnet", 0.12],
  ["nospec", 0.08],
  ["teleonly", 0.06],
  ["offered", 0.12]
];
function simulateOutreach(c, row, r, now = Date.now()) {
  let x = r();
  let outcome = "offered";
  for (const [k, p] of WEIGHTS) {
    if (x < p) {
      outcome = k;
      break;
    }
    x -= p;
  }
  if (row.format === "Telehealth only" && outcome === "offered" && c.needs.format === "inperson") outcome = "teleonly";
  const appt = outcome === "offered" || outcome === "teleonly" ? toIso(addBusinessDays(now, 13 + Math.floor(r() * 22))) : "";
  return { ...row, outcome, appt, at: now };
}
function ensureLateOffer(rows, r, now = Date.now()) {
  const matched = rows.filter((x) => x.match);
  if (!matched.length || matched.some((x) => x.outcome === "offered")) return rows;
  const target = matched.find((x) => x.outcome === "full") ?? matched[matched.length - 1];
  return rows.map((x) => x.id === target.id ? { ...x, outcome: "offered", appt: toIso(addBusinessDays(now, 18 + Math.floor(r() * 10))) } : x);
}
function simulateNetworkCheck(c, rows, snapshotAt, seed = c.id.startsWith("demo-") ? DEMO_SEED : c.id + snapshotAt) {
  const r = rng(hash(seed));
  let k = 0;
  const done = rows.map((x) => x.match ? simulateOutreach(c, x, r, snapshotAt + ++k * 4e4) : x);
  return logAttempts(c, ensureLateOffer(done, r, snapshotAt), snapshotAt, seed);
}
var OUTREACH_WINDOW = 65 * 6e4;
var AREA = { NY: "212", CA: "415", MD: "410", IL: "312", MS: "601" };
var sandboxPhone = (state, key) => `(${AREA[state] ?? "202"}) 555-01${String(hash(key) % 100).padStart(2, "0")}`;
function logAttempts(c, rows, snapshotAt, seed) {
  const r = rng(hash(seed + ":attempts"));
  const contacted = rows.filter((x) => x.match && x.outcome);
  const gap = Math.min(5 * 6e4, (OUTREACH_WINDOW - 3 * 6e4) / Math.max(1, contacted.length));
  const spec = c.needs.specs[0] ?? "the requested treatment";
  const ref = () => "OR-" + Math.floor(r() * 16777215).toString(16).toUpperCase().padStart(6, "0");
  const secs = (lo, hi) => Math.round(lo + r() * (hi - lo));
  let i = 0;
  return rows.map((x) => {
    if (!x.match || !x.outcome) return x;
    const t0 = snapshotAt + 3 * 6e4 + i++ * gap + Math.floor(r() * 4e4);
    const call = (t, party, note, s) => ({ t, channel: "Phone", party, note, secs: s, ref: ref() });
    const date = x.appt ? fromIso(x.appt).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "";
    let attempts;
    switch (x.outcome) {
      case "disconnected":
        attempts = [call(t0, "Carrier intercept", "Number not in service", secs(8, 14)), { t: t0 + 9e4, channel: "Email", party: "Directory email", note: "No alternate contact listed; message undeliverable", ref: ref() }];
        break;
      case "noanswer":
        attempts = [call(t0, "Voicemail", "No answer; voicemail left with callback number", secs(40, 75)), call(t0 + 15e4, "Voicemail", "Second call, no answer; follow-up email sent", secs(30, 60))];
        break;
      case "full":
        attempts = [call(t0, "Front desk", "Not accepting new patients; no waitlist offered", secs(70, 160))];
        break;
      case "notinnet":
        attempts = [call(t0, "Billing office", `States the practice does not participate with ${c.patient.payer} for this plan`, secs(90, 200))];
        break;
      case "nospec":
        attempts = [call(t0, "Clinician", `Does not provide ${spec}`, secs(60, 140))];
        break;
      case "teleonly":
        attempts = [call(t0, "Scheduler", `Telehealth only; earliest new-patient video visit ${date}`, secs(120, 240))];
        break;
      default:
        attempts = [call(t0, "Scheduler", `Earliest new-patient appointment ${date}`, secs(120, 260))];
    }
    const last = attempts[attempts.length - 1];
    return { ...x, phone: x.phone ?? sandboxPhone(c.patient.state, x.id + x.name), attempts, at: last.t + (last.secs ?? 0) * 1e3 };
  });
}
function analyzeNetwork(c, now = Date.now()) {
  const rule = ruleFor(c.patient.state);
  const rows = c.directory ?? [];
  const matched = rows.filter((x) => x.match);
  const treat = rows.filter((x) => treats(x, c.needs));
  const lang = treat.filter((x) => speaks(x, c.needs));
  const near = lang.filter((x) => reachable(x, c.needs));
  const done = matched.filter((x) => x.outcome);
  const reach = done.filter((x) => x.outcome !== "disconnected" && x.outcome !== "noanswer");
  const inn = reach.filter((x) => x.outcome !== "notinnet");
  const acc = inn.filter((x) => x.outcome !== "full" && x.outcome !== "nospec");
  const fmtOk = acc.filter((x) => !(x.outcome === "teleonly" && c.needs.format === "inperson"));
  const std = rule.std ?? BENCHMARK_STD;
  const wait = (x) => std.unit === "business" ? businessDaysBetween(now, fromIso(x.appt)) : calendarDaysBetween(now, fromIso(x.appt));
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
    ghosts: done.filter((x) => x.outcome === "notinnet").length,
    complete: matched.length > 0 && done.length === matched.length
  };
}

// shared/estimate.ts
var projectedSessions = (c) => c.request.sessions || 24;
function estimate(c, n = projectedSessions(c)) {
  const b = c.benefits;
  if (!b) return null;
  const fee = Number(c.therapist.fee) || 0;
  const allowed = Math.min(allowedAmount(c), fee || allowedAmount(c));
  let dedLeft = Math.max(0, b.ded - b.met);
  let oopLeft = b.oop > 0 ? Math.max(0, b.oop - b.met) : Infinity;
  let oonTotal = 0;
  let dedMetAt = dedLeft === 0 ? 1 : null;
  let oopMetAt = null;
  const series = [];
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
    series
  };
}

// shared/routes.ts
var money = (n) => "$" + Math.round(n).toLocaleString("en-US");
function buildRoutes(c) {
  const rule = ruleFor(c.patient.state);
  const a = analyzeNetwork(c);
  const selfFunded = c.patient.plan === "self";
  const list = [];
  if (rule.route) {
    list.push({
      key: "state",
      title: rule.route,
      strength: selfFunded ? "Not available" : a.inadequate ? "Strong" : "Possible",
      disabled: selfFunded,
      why: selfFunded ? "Self-funded employer plans are usually outside state insurance law." : (a.inadequate ? `Your evidence shows ${c.patient.payer} cannot meet the ${rule.name} standard. ` : "") + rule.remedy,
      cite: rule.cite,
      url: rule.url,
      clock: rule.clock
    });
  }
  list.push({
    key: "sca",
    title: "Single Case Agreement",
    strength: a.inadequate ? "Strong" : "Possible",
    why: "The therapist and the insurer agree on a rate for this patient only, and the patient pays in-network cost sharing. Works in every state and plan type, at the insurer\u2019s discretion.",
    cite: "Insurer SCA policy",
    url: ""
  });
  list.push({
    key: "gap",
    title: "Network gap exception",
    strength: a.inadequate ? "Good" : "Possible",
    why: "The insurer applies in-network cost sharing to out-of-network claims because its network has a gap. Must be approved before sessions are billed.",
    cite: "Insurer gap exception policy",
    url: ""
  });
  if (a.ghosts) {
    list.push({
      key: "nsa",
      title: "Directory error protection",
      strength: "Protective",
      infoOnly: true,
      why: `${a.ghosts} listed therapist${a.ghosts > 1 ? "s" : ""} said they are not in network. If a patient books someone the directory lists wrongly, federal law caps their cost at in-network sharing. We saved a dated copy of the directory.`,
      cite: NSA.cite,
      url: NSA.url
    });
  }
  const e = estimate(c);
  const hasOON = !!c.benefits?.hasOON;
  list.push({
    key: "oon",
    title: "Out-of-network reimbursement",
    strength: hasOON ? "Fallback" : "Not available",
    infoOnly: true,
    disabled: !hasOON,
    why: hasOON && e ? `If nothing else works: about ${money(e.after)} per session after the deductible, filed as a claim.` : "This plan has no out-of-network benefits.",
    cite: "",
    url: ""
  });
  return list;
}
function bestRoute(c) {
  const list = buildRoutes(c);
  return (list.find((r) => r.key === "state" && r.strength === "Strong") ?? list.find((r) => r.key === "sca")).key;
}

// shared/packet.ts
var fmtDate = (d) => new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric" });
var needsLanguage = (c) => !!c.needs.language && c.needs.language !== "English";
function defaultSummary(c) {
  const n = c.needs;
  const bits = [];
  if (n.phq != null) bits.push(`PHQ-9 of ${n.phq} (${phqBand(n.phq).toLowerCase()})`);
  if (n.gad != null) bits.push(`GAD-7 of ${n.gad} (${gadBand(n.gad).toLowerCase()})`);
  const parts = [
    `${c.patient.name} needs ${n.specs.join(" and ")} treatment${bits.length ? ", with a " + bits.join(" and a ") : ""}.`,
    n.sessions ? `${c.therapist.name} has completed ${n.sessions} sessions with them, and interrupting care would set back progress.` : "",
    n.format === "inperson" && n.reason ? n.reason : "",
    needsLanguage(c) ? `Treatment needs to be delivered in ${n.language}.` : ""
  ];
  return parts.filter(Boolean).join(" ");
}

// shared/npi.ts
function isValidNpi(npi) {
  if (!/^\d{10}$/.test(npi)) return false;
  const digits = ("80840" + npi.slice(0, 9)).split("").map(Number);
  let sum = 0;
  let double = true;
  for (let i = digits.length - 1; i >= 0; i--) {
    let x = digits[i];
    if (double) {
      x *= 2;
      if (x > 9) x -= 9;
    }
    sum += x;
    double = !double;
  }
  return (10 - sum % 10) % 10 === Number(npi[9]);
}

// shared/workflow.ts
var money2 = (n) => "$" + Math.round(n).toLocaleString("en-US");
var WorkflowError = class extends Error {
};
var event = (kind, label, detail, t = Date.now()) => ({ t, kind, label, detail });
function filingBlocker(c, step) {
  if (step >= 1) {
    if (!c.patient.name.trim()) return "Add the patient\u2019s name";
    if (!/^\d{5}$/.test(c.patient.zip)) return "Add a 5-digit ZIP code";
    if (!(c.therapist.fee > 0)) return "Add the session fee";
    if (!c.benefits) return "Check benefits to continue";
  }
  if (step >= 2) {
    if (!c.needs.specs.length) return "Pick at least one clinical need";
    if (c.needs.format === "inperson" && !c.needs.reason.trim()) return "Say why in-person care is needed";
    if (!c.therapist.name.trim()) return "Add the therapist\u2019s name";
    if (!isValidNpi(c.therapist.npi)) return "Enter a valid 10-digit NPI";
  }
  if (step >= 3 && !analyzeNetwork(c).complete) return "Run the network check to continue";
  if (step >= 4 && !c.routeKey) return "Choose a route";
  if (step >= 5 && !(c.signatures.therapist && c.signatures.patient)) return "Both signatures are needed";
  return "";
}
function fileCase(draft, now = Date.now()) {
  const block = filingBlocker(draft, 5);
  if (block) throw new WorkflowError(block);
  const rule = ruleFor(draft.patient.state);
  const route = buildRoutes(draft).find((r) => r.key === draft.routeKey);
  const a = analyzeNetwork(draft, now);
  const b = draft.benefits;
  const byHand = (draft.directory ?? []).filter((x) => x.match && x.outcome && x.manual).length;
  return {
    ...draft,
    status: "Filed",
    filedAt: now,
    updatedAt: now,
    request: { ...draft.request, rate: draft.request.rate ?? askRate(draft) },
    events: [
      event("b", "Benefits checked", `${draft.patient.payer}: OON deductible ${money2(b.ded)}, coinsurance ${Math.round(b.coins * 100)}% (${b.source})`, now - 2),
      event("b", "Network evidence collected", `${a.contacted} contacted, ${a.within} could meet the standard${byHand ? `. ${byHand} result${byHand > 1 ? "s" : ""} entered by hand` : ""}`, now - 1),
      event("b", `Request filed with ${draft.patient.payer}`, `${route.title}${route.key === "state" ? " under " + rule.cite : ""}. Sent to behavioral health utilization management.`, now)
    ]
  };
}
function applyAction(input, action, now = Date.now()) {
  const c = structuredClone(input);
  const rule = ruleFor(c.patient.state);
  const push = (kind, label, detail) => c.events.push(event(kind, label, detail, now));
  const need = (ok, msg) => {
    if (!ok) throw new WorkflowError(msg);
  };
  switch (action.type) {
    case "insurer_approved": {
      need(["Filed", "Denied", "Appeal", "Escalated"].includes(c.status), "Nothing to approve");
      const rate = c.request.rate ?? askRate(c);
      const end = new Date(now);
      end.setMonth(end.getMonth() + (c.request.months || 6));
      c.agreement = { rate, auth: "SCA-" + String(hash(c.id)).slice(0, 7), total: c.request.sessions || 24, used: 0, start: now, end: end.getTime() };
      c.request.rate = rate;
      c.status = "Active";
      push("g", `${c.patient.payer} approved at ${money2(rate)} per session`, `Authorization ${c.agreement.auth}, ${c.agreement.total} sessions, ${fmtDate(now)} to ${fmtDate(end)}.`);
      break;
    }
    case "insurer_denied": {
      need(c.status === "Filed", "Only a filed case can be denied");
      c.status = "Denied";
      c.ladder = [
        { title: "Internal appeal", detail: `Appeal to ${c.patient.payer} with the contact log and the denial reason rebutted.`, action: "File appeal" },
        { title: "External review", detail: "An independent reviewer decides. The insurer must follow the result.", action: "Request review" },
        { title: "State complaint", detail: `File with ${rule.regulator.name} citing ${rule.cite || "network adequacy rules"}.`, action: "File complaint" }
      ];
      push("r", `${c.patient.payer} denied the request`, "They say the network is adequate. Our evidence says otherwise.");
      break;
    }
    case "deadline_passed": {
      need(c.status === "Filed", "Only a filed case can pass its deadline");
      c.status = "Escalated";
      c.ladder = [
        { title: "Formal grievance to insurer", detail: "Notes the missed deadline and asks for a decision within 2 business days.", action: "Send grievance" },
        { title: "State complaint", detail: `File with ${rule.regulator.name}. A missed legal deadline is strong grounds.`, action: "File complaint" }
      ];
      push("r", "Deadline passed with no answer", rule.clock ? `${c.patient.payer} missed the ${rule.clock.n}-business-day deadline.` : "No answer by our follow-up date.");
      break;
    }
    case "log_session": {
      const a = c.agreement;
      need(c.status === "Active" && !!a && a.used < a.total, "No sessions left on the agreement");
      a.used++;
      push("b", `Session ${a.used} claim filed`, `CPT ${c.therapist.cpt} at $${a.rate.toFixed(2)}. Patient pays ${money2(c.benefits?.copay ?? 0)}.`);
      break;
    }
    case "renew": {
      need(c.status === "Active" && !!c.agreement, "No active agreement");
      const add = c.request.sessions || 24;
      c.agreement.total += add;
      push("g", "Renewal approved", `${add} more sessions added.`);
      break;
    }
    case "ladder_step": {
      const step = c.ladder?.[action.index];
      need(!!step && !step.done && (action.index === 0 || !!c.ladder[action.index - 1].done), "Finish the previous step first");
      step.done = "Filed " + fmtDate(now);
      if (c.status === "Denied") c.status = "Appeal";
      push("o", `${step.title} filed`, step.detail);
      break;
    }
  }
  c.updatedAt = now;
  return c;
}

// server/adapters/claude.ts
function summaryFacts(c) {
  const a = analyzeNetwork(c);
  return {
    patient_first_name: c.patient.name.split(" ")[0],
    clinical_needs: c.needs.specs,
    format: c.needs.format === "inperson" ? "in person required" : "telehealth acceptable",
    in_person_reason: c.needs.reason,
    sessions_completed: c.needs.sessions,
    phq9: c.needs.phq,
    phq9_band: phqBand(c.needs.phq),
    gad7: c.needs.gad,
    gad7_band: gadBand(c.needs.gad),
    therapist: `${c.therapist.name}, ${c.therapist.cred}`,
    network_findings: { contacted: a.contacted, taking_patients_for_need: a.acc, within_standard: a.within, standard: a.std.label }
  };
}
async function draftSummary(c, apiKey, model, fetchImpl = fetch) {
  if (!apiKey) return { text: defaultSummary(c), source: "template" };
  const prompt = 'Write the "clinical need" paragraph for an insurance request asking for in-network coverage of an out-of-network therapist. Use ONLY these facts; do not invent diagnoses, history or numbers. 90 to 140 words, plain professional language, third person, no headings, no em dashes.\n\nFacts: ' + JSON.stringify(summaryFacts(c));
  const res = await fetchImpl("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model, max_tokens: 400, messages: [{ role: "user", content: prompt }] }),
    signal: AbortSignal.timeout(3e4)
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error?.message || `Anthropic API responded ${res.status}`);
  const text = json.content?.filter((b) => b.type === "text").map((b) => b.text).join("").trim();
  return text ? { text, source: "claude" } : { text: defaultSummary(c), source: "template" };
}

// server/adapters/directory.ts
async function scanDirectory(c, fhirBase, now = Date.now(), fetchImpl = fetch) {
  const { entries, source, note } = await readDirectory(c, fhirBase, fetchImpl);
  const snapshotAt = now - OUTREACH_WINDOW;
  return { entries: simulateNetworkCheck(c, entries, snapshotAt), snapshotAt, source, note: note + " Outreach is simulated in this demo." };
}
async function readDirectory(c, fhirBase, fetchImpl) {
  if (!fhirBase) {
    return { entries: sandboxDirectory(c), source: "sandbox", note: "Sandbox directory with fictional providers." };
  }
  const url = `${fhirBase.replace(/\/$/, "")}/Practitioner?address-postalcode=${encodeURIComponent(c.patient.zip)}&_count=40`;
  const res = await fetchImpl(url, { headers: { Accept: "application/fhir+json" }, signal: AbortSignal.timeout(12e3) });
  if (!res.ok) throw new Error(`Directory API responded ${res.status}`);
  const bundle = await res.json();
  const entries = (bundle.entry ?? []).filter((e) => e.resource.resourceType === "Practitioner").map((e, i) => {
    const n = e.resource.name?.[0];
    const name = n?.text || [...n?.given ?? [], n?.family].filter(Boolean).join(" ") || "Unnamed listing";
    const npi = e.resource.identifier?.find((x) => x.system?.includes("us-npi"))?.value;
    return {
      id: "f" + i,
      name,
      cred: n?.suffix?.join(" ") ?? "",
      specs: c.needs.specs,
      dist: 0,
      format: "In person and telehealth",
      match: true,
      outcome: null,
      appt: "",
      at: null,
      source: "fhir",
      npi
    };
  });
  return { entries, source: "fhir", note: `${entries.length} listings from ${new URL(fhirBase).host}. Specialty not filtered.` };
}

// server/adapters/nppes.ts
var NPPES_URL = "https://npiregistry.cms.hhs.gov/api/";
async function lookupNpi(npi, fetchImpl = fetch) {
  if (!isValidNpi(npi)) throw new Error("Invalid NPI check digit");
  const res = await fetchImpl(`${NPPES_URL}?version=2.1&number=${npi}`, { signal: AbortSignal.timeout(8e3) });
  if (!res.ok) throw new Error(`NPPES responded ${res.status}`);
  const body = await res.json();
  const r = body.results?.[0];
  if (!r) return null;
  const tax = r.taxonomies?.find((t) => t.primary) ?? r.taxonomies?.[0];
  const loc = r.addresses?.find((a) => a.address_purpose === "LOCATION") ?? r.addresses?.[0];
  const name = r.basic.organization_name || [r.basic.first_name, r.basic.last_name].filter(Boolean).join(" ");
  return {
    npi: r.number,
    name: titleCase(name),
    credential: r.basic.credential ?? "",
    taxonomy: tax?.desc ?? "",
    license: tax?.license ? `${tax.state ?? ""} ${tax.license}`.trim() : void 0,
    city: titleCase(loc?.city ?? ""),
    state: loc?.state ?? "",
    status: r.basic.status === "A" ? "Active" : r.basic.status ?? ""
  };
}
var titleCase = (s) => s.toLowerCase().replace(/\b\w/g, (m) => m.toUpperCase());

// shared/factory.ts
var DEMO_NPI = "1234567893";
var newId = () => "c" + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
function newCase() {
  const now = Date.now();
  return {
    id: newId(),
    createdAt: now,
    updatedAt: now,
    patient: { name: "", state: "NY", zip: "", payer: "Aetna", plan: "fully", memberId: "", dob: "" },
    noOON: false,
    benefits: null,
    needs: { specs: [], format: "inperson", reason: "", language: "English", maxMiles: null, prefs: { gender: "Any", times: [] }, sessions: null, phq: null, gad: null },
    therapist: { name: "", cred: "LCSW", npi: "", fee: 180, cpt: "90837", verified: null },
    directory: null,
    snapshotAt: null,
    routeKey: null,
    request: { sessions: 24, months: 6, rate: null },
    summary: "",
    signatures: { therapist: false, patient: false },
    status: "Draft",
    events: []
  };
}
function sandboxBenefits(payer, noOON, now = Date.now()) {
  const p = PAYERS[payer]?.sandbox ?? PAYERS.Aetna.sandbox;
  return { ...p, source: "sandbox", hasOON: !noOON, checkedAt: now, trace: "TRN-" + hash(payer + now).toString(36).slice(0, 6).toUpperCase() };
}
function completeDraft(c, now = Date.now()) {
  const d = structuredClone(c);
  d.benefits = d.benefits ?? sandboxBenefits(d.patient.payer, d.noOON, now);
  d.snapshotAt = now - 5 * 864e5;
  d.directory = simulateNetworkCheck(d, sandboxDirectory(d), d.snapshotAt);
  d.routeKey = bestRoute(d);
  d.request.rate = askRate(d);
  d.signatures = { therapist: true, patient: true };
  return d;
}
function seedCases(now = Date.now()) {
  const jordan = newCase();
  jordan.id = "seed-jordan";
  jordan.patient = { ...jordan.patient, name: "Jordan Lee", state: "CA", zip: "94110", payer: "Cigna", plan: "fully" };
  jordan.needs = { ...jordan.needs, specs: ["OCD and ERP"], format: "inperson", reason: "Exposure work needs in-person sessions.", sessions: 4, phq: 12, gad: 16 };
  jordan.therapist = { name: "Ruth Alvarez", cred: "PsyD", npi: DEMO_NPI, fee: 220, cpt: "90837", verified: null };
  jordan.summary = "Jordan has moderate to severe OCD symptoms. Dr. Alvarez provides ERP, which no reachable in-network clinician offered within 10 business days.";
  const jFiled = addBusinessDays(now, -6).getTime();
  let j = fileCase(completeDraft(jordan, jFiled), jFiled);
  j = applyAction(j, { type: "insurer_approved" }, addBusinessDays(jFiled, 4).getTime());
  const sam = newCase();
  sam.id = "seed-sam";
  sam.patient = { ...sam.patient, name: "Sam Patel", state: "MD", zip: "21218", payer: "UnitedHealthcare", plan: "fully" };
  sam.needs = { ...sam.needs, specs: ["Eating disorders"], format: "either", sessions: 0, phq: 14, gad: 11 };
  sam.therapist = { name: "Hannah Brooks", cred: "LCSW", npi: DEMO_NPI, fee: 175, cpt: "90834", verified: null };
  sam.summary = "Sam needs a clinician with eating disorder expertise.";
  const sFiled = addBusinessDays(now, -1).getTime();
  const s = fileCase(completeDraft(sam, sFiled), sFiled);
  return [j, s];
}

// server/adapters/stedi.ts
var STEDI_URL = "https://healthcare.us.stedi.com/2024-04-01/change/medicalnetwork/eligibility/v3";
var MH_STCS = ["MH", "CF", "A6", "A8", "A4"];
async function checkEligibility(req, apiKey, orgName, fetchImpl = fetch) {
  const payerId = PAYERS[req.payer]?.stediId;
  const canGoLive = apiKey && payerId && req.memberId && req.dob;
  if (!canGoLive) {
    const b = sandboxBenefits(req.payer, req.noOON);
    const why = !apiKey ? "No STEDI_API_KEY configured." : !payerId ? `${req.payer} has no payer ID mapped yet.` : "Add member ID and date of birth for a live check.";
    return { ...b, notes: [`Sandbox response. ${why}`] };
  }
  const [firstName, ...rest] = req.patientName.trim().split(/\s+/);
  const body = {
    controlNumber: String(Math.floor(1e8 + Math.random() * 9e8)),
    tradingPartnerServiceId: payerId,
    provider: { organizationName: orgName, npi: req.providerNpi },
    subscriber: { memberId: req.memberId, firstName, lastName: rest.join(" ") || firstName, dateOfBirth: req.dob.replaceAll("-", "") },
    encounter: { serviceTypeCodes: ["MH"] }
  };
  const res = await fetchImpl(STEDI_URL, {
    method: "POST",
    headers: { Authorization: apiKey, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15e3)
  });
  const json = await res.json();
  if (!res.ok || json.errors?.length) {
    throw new Error(json.errors?.map((e) => e.description).join("; ") || `Stedi responded ${res.status}`);
  }
  return parse271(json.benefitsInformation ?? [], json.controlNumber ?? body.controlNumber);
}
function parse271(info, trace) {
  const mh = info.filter((b) => b.serviceTypeCodes?.some((s) => MH_STCS.includes(s)));
  const pool = mh.length ? mh : info;
  const pick = (code, net, time) => pool.find((b) => b.code === code && b.inPlanNetworkIndicatorCode === net && (!time || b.timeQualifierCode === time) && (b.coverageLevelCode ?? "IND") === "IND") ?? pool.find((b) => b.code === code && b.inPlanNetworkIndicatorCode === net && (!time || b.timeQualifierCode === time));
  const num = (v) => v == null || v === "" ? null : Number(v);
  const ded = num(pick("C", "N", "23")?.benefitAmount);
  const remaining = num(pick("C", "N", "29")?.benefitAmount);
  const coins = num(pick("A", "N")?.benefitPercent);
  const oop = num(pick("G", "N", "23")?.benefitAmount);
  const copay = num(pick("B", "Y")?.benefitAmount);
  const nonCovered = pool.some((b) => b.code === "I" && b.inPlanNetworkIndicatorCode === "N");
  const hasOON = !nonCovered && pool.some((b) => b.inPlanNetworkIndicatorCode === "N" && b.code !== "I");
  const notes = [];
  if (ded == null) notes.push("Payer did not return an OON deductible.");
  if (coins == null) notes.push("Payer did not return OON coinsurance.");
  return {
    source: "stedi",
    hasOON,
    copay: copay ?? 0,
    ded: ded ?? 0,
    met: ded != null && remaining != null ? Math.max(0, ded - remaining) : 0,
    coins: coins ?? 0,
    oop: oop ?? 0,
    checkedAt: Date.now(),
    trace: "STEDI-" + trace,
    notes
  };
}

// server/env.ts
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
function loadEnv(file = resolve(process.cwd(), ".env")) {
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
    if (!m || line.trim().startsWith("#")) continue;
    const value = m[2].replace(/^(['"])(.*)\1$/, "$2");
    if (process.env[m[1]] === void 0) process.env[m[1]] = value;
  }
}
loadEnv();
var env = {
  port: Number(process.env.PORT || 8787),
  production: process.env.NODE_ENV === "production",
  // Vercel's filesystem is read-only except /tmp, which lasts only as long as a warm instance.
  dataFile: process.env.DATA_FILE || (process.env.VERCEL ? "/tmp/parity/cases.json" : resolve(process.cwd(), "data/cases.json")),
  stediKey: process.env.STEDI_API_KEY || "",
  providerOrgName: process.env.PROVIDER_ORG_NAME || "Parity Demo Practice",
  anthropicKey: process.env.ANTHROPIC_API_KEY || "",
  anthropicModel: process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5",
  fhirDirectoryUrl: process.env.FHIR_DIRECTORY_URL || "",
  nppesEnabled: process.env.NPPES_ENABLED !== "false"
};
var integrations = () => ({
  stedi: !!env.stediKey,
  anthropic: !!env.anthropicKey,
  fhirDirectory: !!env.fhirDirectoryUrl,
  nppes: env.nppesEnabled
});

// server/app.ts
var HttpError = class extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
  status;
};
var send = (res, status, body) => {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
};
async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 2e6) throw new HttpError(413, "Request body too large");
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "Body must be JSON");
  }
}
var isCase = (x) => !!x && typeof x === "object" && typeof x.id === "string" && !!x.patient && !!x.therapist && !!x.needs;
function createApp(store, sealer) {
  const routes = [
    ["GET", /^\/api\/health$/, async () => ({ ok: true })],
    ["GET", /^\/api\/meta$/, async () => ({
      rulesVersion: RULES_VERSION,
      rules: RULES,
      payers: PAYER_NAMES,
      specialties: SPECIALTIES,
      credentials: CREDENTIALS,
      languages: LANGUAGES,
      integrations: integrations()
    })],
    ["GET", /^\/api\/cases$/, async () => store.list()],
    ["POST", /^\/api\/cases$/, async (req) => {
      const draft = await readJson(req);
      if (!isCase(draft)) throw new HttpError(400, "Expected a case");
      if (store.get(draft.id)) throw new HttpError(409, "Case already filed");
      if (draft.benefits && !sealer.benefitsOk(draft)) {
        throw new HttpError(422, "These benefits didn\u2019t come from Parity\u2019s eligibility check. Check benefits again.");
      }
      return store.put(fileCase({ ...draft, directory: sealer.verifyDirectory(draft) }));
    }],
    ["POST", /^\/api\/cases\/reset$/, async () => store.reset()],
    ["GET", /^\/api\/cases\/([\w-]+)$/, async (_req, [id]) => {
      const c = store.get(id);
      if (!c) throw new HttpError(404, "Case not found");
      return c;
    }],
    ["POST", /^\/api\/cases\/([\w-]+)\/actions$/, async (req, [id]) => {
      const c = store.get(id);
      if (!c) throw new HttpError(404, "Case not found");
      const action = await readJson(req);
      return store.put(applyAction(c, action));
    }],
    ["POST", /^\/api\/eligibility$/, async (req) => {
      const body = await readJson(req);
      if (!PAYER_NAMES.includes(body.payer)) throw new HttpError(400, "Unknown payer");
      if (typeof body.caseId !== "string" || !body.caseId) throw new HttpError(400, "caseId is required");
      return sealer.sealBenefits(body.caseId, await checkEligibility(body, env.stediKey, env.providerOrgName));
    }],
    ["GET", /^\/api\/npi\/(\d{10})$/, async (_req, [npi]) => {
      if (!env.nppesEnabled) throw new HttpError(503, "NPPES lookups are turned off");
      const record = await lookupNpi(npi).catch((e) => {
        throw new HttpError(502, e.name === "TimeoutError" || /fetch failed/i.test(e.message) ? "Couldn\u2019t reach the NPI registry. Check your internet connection." : e.message);
      });
      if (!record) throw new HttpError(404, "No provider with that NPI in the NPPES registry");
      return record;
    }],
    ["POST", /^\/api\/directory\/scan$/, async (req) => {
      const c = await readJson(req);
      if (!isCase(c)) throw new HttpError(400, "Expected a case");
      const scan = await scanDirectory(c, env.fhirDirectoryUrl);
      return { ...scan, entries: scan.entries.map((row) => sealer.sealRow(c.id, scan.snapshotAt, row)) };
    }],
    ["POST", /^\/api\/draft-summary$/, async (req) => {
      const c = await readJson(req);
      if (!isCase(c)) throw new HttpError(400, "Expected a case");
      return draftSummary(c, env.anthropicKey, env.anthropicModel);
    }]
  ];
  const distDir = resolve2(process.cwd(), "dist");
  const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".json": "application/json" };
  function serveStatic(pathname, res) {
    let file = normalize(join(distDir, pathname));
    if (!file.startsWith(distDir) || !existsSync2(file) || statSync(file).isDirectory()) file = join(distDir, "index.html");
    if (!existsSync2(file)) return send(res, 404, { error: "Run `npm run build` first, or use `npm run dev`." });
    res.writeHead(200, { "Content-Type": MIME[extname(file)] ?? "application/octet-stream" });
    createReadStream(file).pipe(res);
  }
  return async function handle2(req, res) {
    const url = new URL(req.url ?? "/", "http://localhost");
    const started = Date.now();
    try {
      if (url.pathname.startsWith("/api/")) {
        for (const [method, pattern, handler2] of routes) {
          const m = url.pathname.match(pattern);
          if (m && req.method === method) {
            const result = await handler2(req, m.slice(1));
            send(res, 200, result);
            return;
          }
        }
        throw new HttpError(404, "No such endpoint");
      }
      if (env.production) return serveStatic(url.pathname, res);
      send(res, 404, { error: "The API runs here. Open the web app on the Vite port (npm run dev)." });
    } catch (err) {
      const status = err instanceof HttpError ? err.status : err instanceof WorkflowError ? 422 : 502;
      const message = err instanceof Error ? err.message : "Unexpected error";
      if (status >= 500) console.error(`[api] ${req.method} ${url.pathname}:`, message);
      send(res, status, { error: message });
    } finally {
      if (url.pathname.startsWith("/api/") && !env.production) console.log(`[api] ${req.method} ${url.pathname} ${Date.now() - started}ms`);
    }
  };
}

// server/seal.ts
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync as existsSync3, mkdirSync, readFileSync as readFileSync2, writeFileSync } from "node:fs";
import { dirname } from "node:path";
function loadSecret(dataFile, fromEnv = process.env.PARITY_SECRET) {
  if (fromEnv) return fromEnv;
  const file = `${dirname(dataFile)}/.parity-secret`;
  if (existsSync3(file)) return readFileSync2(file, "utf8").trim();
  const secret = randomBytes(32).toString("hex");
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, secret, { mode: 384 });
  return secret;
}
function canonical(x) {
  if (Array.isArray(x)) return `[${x.map(canonical).join(",")}]`;
  if (x && typeof x === "object") {
    const entries = Object.entries(x).filter(([, v]) => v !== void 0).sort(([a], [b]) => a < b ? -1 : 1);
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(",")}}`;
  }
  return JSON.stringify(x);
}
var Sealer = class {
  constructor(secret) {
    this.secret = secret;
  }
  secret;
  mac(kind, payload) {
    return createHmac("sha256", this.secret).update(kind + "\n" + canonical(payload)).digest("base64url");
  }
  ok(kind, payload, seal) {
    if (!seal) return false;
    const a = Buffer.from(seal);
    const b = Buffer.from(this.mac(kind, payload));
    return a.length === b.length && timingSafeEqual(a, b);
  }
  sealBenefits(caseId, b) {
    const { seal: _, ...rest } = b;
    return { ...rest, seal: this.mac("benefits", { caseId, b: rest }) };
  }
  sealRow(caseId, snapshotAt, row) {
    const { seal: _, manual: __, ...rest } = row;
    return { ...rest, seal: this.mac("row", { caseId, snapshotAt, row: rest }) };
  }
  benefitsOk(c) {
    if (!c.benefits) return false;
    const { seal, ...rest } = c.benefits;
    return this.ok("benefits", { caseId: c.id, b: rest }, seal);
  }
  /** Keeps verified rows; marks every other row as entered by hand. */
  verifyDirectory(c) {
    if (!c.directory) return null;
    return c.directory.map((row) => {
      const { seal, manual, ...rest } = row;
      const verified = !manual && c.snapshotAt != null && this.ok("row", { caseId: c.id, snapshotAt: c.snapshotAt, row: rest }, seal);
      return verified ? row : { ...rest, manual: true };
    });
  }
};

// server/store.ts
import { existsSync as existsSync4, mkdirSync as mkdirSync2, readFileSync as readFileSync3, renameSync, writeFileSync as writeFileSync2 } from "node:fs";
import { dirname as dirname2 } from "node:path";
var CaseStore = class {
  /** `prepare` runs on seeded sample cases, e.g. to sign their evidence like any captured record. */
  constructor(file, prepare = (c) => c) {
    this.file = file;
    this.prepare = prepare;
    this.load();
  }
  file;
  prepare;
  cases = /* @__PURE__ */ new Map();
  load() {
    if (existsSync4(this.file)) {
      try {
        const list = JSON.parse(readFileSync3(this.file, "utf8"));
        list.forEach((c) => this.cases.set(c.id, c));
        return;
      } catch {
        console.warn(`[store] ${this.file} is unreadable, starting fresh`);
      }
    }
    this.reset();
  }
  persist() {
    mkdirSync2(dirname2(this.file), { recursive: true });
    const tmp = this.file + ".tmp";
    writeFileSync2(tmp, JSON.stringify([...this.cases.values()], null, 2));
    renameSync(tmp, this.file);
  }
  list() {
    return [...this.cases.values()].sort((a, b) => (b.filedAt ?? b.createdAt) - (a.filedAt ?? a.createdAt));
  }
  get(id) {
    return this.cases.get(id);
  }
  put(c) {
    this.cases.set(c.id, c);
    this.persist();
    return c;
  }
  reset() {
    this.cases.clear();
    seedCases().map(this.prepare).forEach((c) => this.cases.set(c.id, c));
    this.persist();
    return this.list();
  }
};

// server/boot.ts
function boot() {
  const sealer = new Sealer(loadSecret(env.dataFile));
  const store = new CaseStore(env.dataFile, (c) => ({
    ...c,
    benefits: c.benefits && sealer.sealBenefits(c.id, c.benefits),
    directory: c.directory && c.snapshotAt != null ? c.directory.map((row) => sealer.sealRow(c.id, c.snapshotAt, row)) : c.directory
  }));
  return { store, sealer, handle: createApp(store, sealer) };
}

// server/vercel.ts
var handle = null;
async function handler(req, res) {
  handle ??= boot().handle;
  const url = new URL(req.url ?? "/", "http://localhost");
  const path = url.searchParams.get("path");
  if (path !== null) {
    url.searchParams.delete("path");
    req.url = `/api/${path}${url.search}`;
  }
  await handle(req, res);
}
export {
  handler as default
};
