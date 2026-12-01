# Parity

**See the therapist you need. Pay in-network prices.**

## Why

Many therapists don't take insurance, and insurer directories are full of listings that don't answer, aren't taking patients, or aren't actually in network. Patients end up choosing between a long wait and paying out of pocket.

They often have a third option they don't know about. When an insurer's network can't provide timely care, many states require it to cover an out-of-network provider at in-network cost. Insurers can also agree to a **Single Case Agreement (SCA)** with a specific therapist. Both routes need proof, the right legal citation, and persistence, and that's where most requests stall.

Parity does that work.

## How it works

1. **Coverage:** checks the patient's benefits and shows what they pay today versus with in-network pricing.
2. **Needs:** records the clinical needs and verifies the therapist against the national NPI registry.
3. **Network check:** contacts every in-network listing that fits and turns the results into a dated, timestamped evidence log.
4. **Best route:** applies the patient's state law and plan type to pick the strongest request: a state referral, an SCA, or a network gap exception.
5. **Request:** builds the packet with the evidence, citation and a proposed rate backed by Medicare and payer benchmarks.

After filing, Parity tracks the case through every insurer response: approval and rate negotiation, offered alternatives that need checking, denials and appeals, and missed legal deadlines.

## Architecture

```
                 ┌──────────────────────────── shared/ (pure TypeScript, tested) ───────────────────────────┐
                 │  rules · calendar · catalog · estimate · network · routes · packet · workflow            │
                 └───────────────▲─────────────────────────────────────────────────▲─────────────────────────┘
                                 │                                                 │
   ┌─────────────────────────────┴──────┐     /api      ┌──────────────────────────┴───────────────────────┐
   │  src/  React app                   │ ────────────▶ │  server/  Node HTTP API                           │
   │  Cases · 5-step wizard · Case view │               │  JSON case store                                  │
   └────────────────────────────────────┘               │  adapters ──▶ Stedi (X12 270/271 eligibility)     │
                                                        │           ──▶ CMS NPPES (NPI registry)            │
                                                        │           ──▶ Payer FHIR provider directory       │
                                                        │           ──▶ Claude (clinical summary draft)     │
                                                        └───────────────────────────────────────────────────┘
```

Each adapter falls back to a labeled sandbox when its key is not set. The server signs the benefits and contact-log results it produces and checks them at filing, so evidence can't be edited in the browser. Results changed by hand are labeled as such in the request. Case lifecycle and design notes are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Data sources

| Data | Source |
| --- | --- |
| New York: 10 business days; 3-business-day access complaint clock; referral at in-network cost even without OON benefits | [11 NYCRR 38.4 and 38.5](https://www.dfs.ny.gov/system/files/documents/2025/02/rf-ins-reg230-text.pdf) (Insurance Regulation 230, effective July 1, 2025) |
| California: 10 business days with a non-physician mental health provider; plan arranges OON care at in-network cost sharing | Cal. Health and Safety Code 1367.03(a)(5)(E) and 1374.72(d); Insurance Code 10144.5(d) |
| Maryland: 10 calendar days for non-urgent mental health care; 10, 25, 60 mile distance standards; OON referral at in-network cost | [COMAR 31.10.44.05 and .06](https://regs.maryland.gov/us/md/exec/comar/31.10.44.06); [MIA guidance](https://insurance.maryland.gov/Consumer/Pages/Request-to-See-an-Out-Of-Network-Provider.aspx) |
| Illinois: network exception at no greater cost than a preferred provider | [215 ILCS 124/10](https://www.ilga.gov/legislation/ilcs/ilcs3.asp?ActID=3824&ChapterID=22) |
| Mississippi: no greater cost than in network; travel reimbursement beyond 100 miles, capped at $10,000 a year | [19 Miss. Code R. 3-14.05](https://www.law.cornell.edu/regulations/mississippi/19-Miss-Code-R-SS-3-14-5) |
| Directory errors: cost sharing capped at in-network | [42 U.S.C. 300gg-115(b)](https://www.law.cornell.edu/uscode/text/42/300gg-115); 29 U.S.C. 1185i(b) |
| Medicare: 90837 $167.00, 90834 $113.90; therapists (LCSW, LMFT, LMHC) at 75% | [CMS Physician Fee Schedule](https://www.cms.gov/medicare/physician-fee-schedule/search), CY2026, conversion factor 33.4009 |
| Commercial 90837 national averages: Cigna $180.84, UnitedHealthcare $138.60 | [PayerPrice via JotPsych](https://jotpsych.com/blog/what-your-90837-actually-pays), Aug 2026. Other payers fall back to Medicare. |
| Business-day clocks | US federal holidays (observed dates), 2026 to 2028 |

Illinois and Mississippi set no numeric wait standard, so the app measures them against a 10-business-day benchmark and labels it as one.

This is a demo, not legal advice. Every state rule needs legal review before relying on it, and no real patient information should be entered until it runs on HIPAA-compliant infrastructure.
