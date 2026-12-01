# Architecture

## Principles

1. **Domain logic is pure and shared.** Everything that decides money, deadlines or legal routes lives in `shared/` as plain functions with tests. The browser and server import the same code, so the estimate a patient sees is the one the server files.
2. **Every fact has a source.** Benefits carry `source` (`stedi` or `sandbox`) and a trace ID. Directory entries carry `source` and a contact timestamp. Rules carry a citation and `RULES_VERSION`. Benefits and contact-log rows are sealed by the server (`server/seal.ts`, HMAC bound to the case ID). Filing rejects unsealed benefits and labels any unsealed row as entered by hand.
3. **The AI drafts, never decides.** Claude only receives verified case fields (`server/adapters/claude.ts` → `summaryFacts`). The therapist reviews and signs.
4. **Workflows are state transitions.** `applyAction(case, action)` returns a new case or throws `WorkflowError` (HTTP 422). The UI cannot skip steps the server would refuse.

## Case lifecycle

```
Draft ──file──▶ Filed ──offered names──▶ Names offered ──all checked, none fit──▶ Sent back ─┐
                 │                         └──a name fits──▶ Closed (patient switches)      │
                 ├──approved──▶ Negotiating ──accept──▶ Active ──sessions, renewal          │
                 ├──denied────▶ Denied ──ladder──▶ Appeal ──reversal──▶ Negotiating          │
                 └──no answer─▶ Escalated ──ladder / reversal──▶ Negotiating                 │
Sent back behaves like Filed, with a fresh deadline clock ◀─────────────────────────────────┘
```

## Deadlines

`caseDeadline` uses the state's legal response clock when one exists and the plan is not self-funded (NY: 3 business days after an access complaint). Otherwise it sets a 10-business-day follow-up. Business days skip weekends and federal holidays.

## Network verdict

`analyzeNetwork` turns the contact log into a funnel: listed, lists the needed treatment, reachable, confirms in network, taking patients, right format, within the standard. The network is **inadequate** when at least one listing was contacted and none can see the patient within the state's standard (or a 10-business-day benchmark where the state has no number).

## Moving past the demo

| Area | Next step |
| --- | --- |
| Storage | Replace `CaseStore` with Postgres; keep the same methods |
| Outreach | Queue calls and emails per listing; write outcomes back with recordings or transcripts |
| Directory | Map PractitionerRole specialties per payer; add Transparency in Coverage files to confirm who is actually paid |
| Eligibility | Map more payer IDs (Anthem varies by state); handle carve-outs to behavioral health administrators |
| Filing | Fax and portal submission with delivery receipts |
| Compliance | Auth, audit log, encryption at rest, BAAs with every vendor |
