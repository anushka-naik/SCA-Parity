# Parity

**Out-of-network therapy at in-network prices.**

Parity helps patients keep the therapist they need without paying out of pocket. It proves when an insurer's network can't deliver timely mental health care, turns that proof into a request the insurer has to answer, and follows the case until claims are paid.

<p align="center"><a href="docs/parity-demo.mp4"><img src="docs/parity-demo.jpg" alt="Parity demo video: the savings view showing $112 per session out of network versus a $30 copay, saving $2,746 over 24 sessions" width="860"></a><br><a href="docs/parity-demo.mp4"><b>▶ Watch the 20-second demo</b></a></p>

## The problem

Insurer directories are full of therapists who are unreachable, not taking patients, or not actually in network. Patients who need specialized or ongoing care are left choosing between a long wait and paying full price.

There is often a third option. In several states, an insurer that can't offer an appointment within a set time must cover an out-of-network provider at in-network cost. Any insurer can also sign a **Single Case Agreement (SCA)** with one therapist for one patient. Both are easy to miss: the proof takes hours of calls, the rules differ by state, and insurers don't volunteer them.

## How it works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/process-dark.svg">
  <img src="docs/process-light.svg" alt="Parity process: build the case (coverage, clinical need, network test, legal route, request), then resolve it (rate agreement, verifying offered alternatives, or pushing back until the insurer decides again)">
</picture>

**Build the case.** Parity checks the patient's benefits and prices the gap. It then contacts every in-network listing that fits the patient's needs. If none can see them in time, it picks the strongest legal route for their state and plan, and files a request backed by a timestamped contact log.

**Resolve the case.** Every insurer response has a next step. An approval leads to a rate agreement. If the insurer offers alternative therapists, Parity checks each one before anyone switches. A denial or missed deadline leads to sending the case back, an appeal, or a complaint to the state regulator, until the insurer decides again.

## Principles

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
