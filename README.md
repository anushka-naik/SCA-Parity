# Parity

**Out-of-network therapy at in-network prices.**

Parity helps patients keep the therapist they need without paying out of pocket. It proves when an insurer's network can't deliver timely mental health care, turns that proof into a request the insurer must answer, and tracks the case until claims are paid.

**[▶ Watch the 20-second demo](docs/parity-demo.mp4)**

## The problem

Insurer directories are full of therapists who are unreachable, not taking patients, or not actually in network. Patients who need specialized or ongoing care are left choosing between a long wait and full price.

A third option often exists. In several states, an insurer that can't offer an appointment within a set time must cover an out-of-network provider at in-network cost. Any insurer can also sign a **Single Case Agreement (SCA)** with one therapist for one patient. Both routes are easy to miss: the proof takes hours of calls, the rules differ by state, and insurers don't volunteer them.

## The approach

<p align="center"><img src="docs/process.svg" alt="Parity process in five stages: assess coverage and need, prove the network falls short, file a cited request, resolve the insurer's response, and reach an outcome of in-network pricing or a timely in-network switch" width="100%"></p>
<p align="center"><sub><i>Figure 1.</i> The Parity case process. Dashed lines mark the artifact each stage produces.</sub></p>

1. **Assess.** Check benefits and project what the patient pays out of network versus at in-network cost.
2. **Prove.** Contact every in-network listing that fits the patient's needs and log each result with a timestamp. If one can see them in time, the patient switches and the case ends.
3. **File.** Apply the patient's state law and plan type, and file a request backed by the contact log.
4. **Resolve.** Each insurer response has a next step: agree a rate, verify any therapists the insurer offers, or escalate a denial or missed deadline until the insurer decides again.
5. **Outcome.** The patient sees a timely in-network therapist, or keeps their own at in-network cost.

## Design principles

- **Evidence, not assertion.** Every contact attempt is timestamped, and the directory snapshot is dated.
- **Every rule is cited.** Each state rule links to the regulation it comes from.
- **Tamper-evident.** The server signs the benefits and outreach results it produces. Results changed by hand are labeled as such in the request.
- **Honest numbers.** Cost projections apply the plan's deductible, coinsurance and out-of-pocket maximum.

## Legal basis

| State | Wait standard | Remedy when the network falls short | Source |
| --- | --- | --- | --- |
| New York | 10 business days | Referral at in-network cost, even without out-of-network benefits, if the insurer can't find an in-network option within 3 business days of an access complaint | [11 NYCRR 38.4, 38.5](https://www.dfs.ny.gov/system/files/documents/2025/02/rf-ins-reg230-text.pdf) |
| California | 10 business days | Plan arranges out-of-network care at in-network cost sharing | Health & Safety Code 1367.03(a)(5)(E), 1374.72(d); Ins. Code 10144.5(d) |
| Maryland | 10 calendar days | Approved out-of-network referral at in-network cost | [COMAR 31.10.44.05, .06](https://regs.maryland.gov/us/md/exec/comar/31.10.44.06) |
| Illinois | None set* | Network exception at no greater cost than a preferred provider | [215 ILCS 124/10](https://www.ilga.gov/legislation/ilcs/ilcs3.asp?ActID=3824&ChapterID=22) |
| Mississippi | None set* | No greater cost than in network; travel over 100 miles reimbursed up to $10,000 a year | [19 Miss. Code R. 3-14.05](https://www.law.cornell.edu/regulations/mississippi/19-Miss-Code-R-SS-3-14-5) |
| Federal | n/a | Cost sharing capped at in-network when a directory listing is wrong | [42 U.S.C. 300gg-115(b)](https://www.law.cornell.edu/uscode/text/42/300gg-115) |

\* Measured against a 10-business-day benchmark, labeled as such in the app.

**Rates.** Medicare CY2026 national amounts from the [CMS Physician Fee Schedule](https://www.cms.gov/medicare/physician-fee-schedule/search): $167.00 for 90837 and $113.90 for 90834, with master's-level therapists paid 75% of that. The only commercial benchmarks are the published 90837 national averages for Cigna ($180.84) and UnitedHealthcare ($138.60), from [PayerPrice](https://jotpsych.com/blog/what-your-90837-actually-pays), August 2026.

## Status

| | Live | Simulated in the demo |
| --- | --- | --- |
| State rules, deadlines, Medicare rates | ✓ | |
| NPI verification (CMS NPPES registry) | ✓ | |
| Eligibility check (X12 270/271 via Stedi) | With an API key | Sandbox benefits |
| Payer directory (FHIR) | With a directory URL | Fictional listings |
| Outreach to listed therapists | | ✓ |
| Insurer responses | | Chosen on screen |

Built with TypeScript, React and Node. The process logic and case lifecycle are covered in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

---

<sub>A prototype, not legal advice. State rules need legal review before use, and no real patient data should be entered until it runs on HIPAA-compliant infrastructure.</sub>
