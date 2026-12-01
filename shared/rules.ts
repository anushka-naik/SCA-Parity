import type { StateCode } from './types.ts';

/**
 * State network adequacy rules for behavioral health.
 * Every rule carries its citation and was checked against the primary source
 * on RULES_VERSION. Change a rule only with a legal review, and bump
 * RULES_VERSION so filed packets stay reproducible.
 */
export const RULES_VERSION = '2026-12-01';

export interface StateRule {
  name: string;
  /** Appointment wait standard. null = no numeric standard in our data. */
  std: { n: number; unit: 'business' | 'calendar'; label: string } | null;
  /** Response clock the insurer must meet after a complaint, if any. */
  clock: { n: number; label: string } | null;
  route: string | null;
  remedy: string;
  cite: string;
  url: string;
  telehealth: string;
  scope: string;
  regulator: { name: string; url: string };
}

export const RULES: Record<StateCode, StateRule> = {
  NY: {
    name: 'New York',
    std: { n: 10, unit: 'business', label: '10 business days for an initial outpatient behavioral health appointment' },
    clock: {
      n: 3,
      label: '3 business days after an access complaint for the insurer to name a participating provider who can meet the standard',
    },
    route: 'Access complaint and out-of-network referral',
    remedy:
      'If no participating provider can treat the condition within the wait standard, the insurer must approve a referral to a non-participating provider at in-network cost sharing, even if the plan has no out-of-network benefits. The provider must be able to meet the standard and charge rates that are not excessive.',
    cite: '11 NYCRR 38.4 and 38.5',
    url: 'https://www.dfs.ny.gov/system/files/documents/2025/02/rf-ins-reg230-text.pdf',
    telehealth: 'Telehealth can satisfy the standard unless the member specifically asks for an in-person appointment (11 NYCRR 38.4(b)).',
    scope: 'Comprehensive policies from DFS-regulated insurers and HMOs, issued, renewed, modified or amended on or after July 1, 2025.',
    regulator: { name: 'NY Department of Financial Services', url: 'https://www.dfs.ny.gov' },
  },
  CA: {
    name: 'California',
    std: { n: 10, unit: 'business', label: '10 business days for a non-urgent appointment with a non-physician mental health provider' },
    clock: null,
    route: 'Timely access request: plan must arrange out-of-network care',
    remedy:
      'If medically necessary mental health care is not available in network within the geographic and timely access standards, the plan must arrange out-of-network care, and the enrollee pays no more than in-network cost sharing.',
    cite: 'Cal. Health and Safety Code 1367.03(a)(5)(E) and 1374.72(d); Ins. Code 10144.5(d)',
    url: 'https://www.dmhc.ca.gov/HealthCareinCalifornia/YourHealthCareRights/TimelyAccesstoCare.aspx',
    telehealth: '',
    scope: 'Health plans regulated by DMHC and health insurers regulated by CDI.',
    regulator: { name: 'CA Department of Managed Health Care', url: 'https://www.dmhc.ca.gov' },
  },
  MD: {
    name: 'Maryland',
    std: { n: 10, unit: 'calendar', label: '10 calendar days for non-urgent mental health care' },
    clock: null,
    route: 'Referral to an out-of-network provider',
    remedy:
      'When the carrier cannot provide reasonable access to an in-network provider, the member can ask for approval to see an out-of-network provider before services start. Approved mental health care costs no more than in network, with no balance billing. Distance standards for psychology and clinical social work: 10, 25 or 60 miles (urban, suburban, rural).',
    cite: 'COMAR 31.10.44.05 and 31.10.44.06',
    url: 'https://insurance.maryland.gov/Consumer/Pages/Request-to-See-an-Out-Of-Network-Provider.aspx',
    telehealth: '',
    scope: 'Plans regulated by the Maryland Insurance Administration.',
    regulator: { name: 'Maryland Insurance Administration', url: 'https://insurance.maryland.gov' },
  },
  IL: {
    name: 'Illinois',
    std: null,
    clock: null,
    route: 'Network exception at in-network cost',
    remedy:
      'If the member made a good-faith effort to use in-network providers and none are available because of their number, type, or unreasonable distance or delay, the insurer must grant a network exception and cover the care at no greater cost than a preferred provider.',
    cite: 'Network Adequacy and Transparency Act, 215 ILCS 124/10',
    url: 'https://www.ilga.gov/legislation/ilcs/ilcs3.asp?ActID=3824&ChapterID=22',
    telehealth: '',
    scope: 'Network plans regulated by the Illinois Department of Insurance.',
    regulator: { name: 'Illinois Department of Insurance', url: 'https://idoi.illinois.gov' },
  },
  MS: {
    name: 'Mississippi',
    std: null,
    clock: null,
    route: 'Care at no greater cost than in network',
    remedy:
      'If the network cannot provide a covered benefit, the carrier must make sure the member gets it at no greater cost than from a participating provider. If the member must travel more than 100 miles one way (or the distance standard, if greater), the carrier reimburses food, lodging and travel, up to $10,000 a policy year.',
    cite: '19 Miss. Code R. 3-14.05',
    url: 'https://www.law.cornell.edu/regulations/mississippi/19-Miss-Code-R-SS-3-14-5',
    telehealth: '',
    scope: 'Managed care plans regulated by the Mississippi Insurance Department.',
    regulator: { name: 'Mississippi Insurance Department', url: 'https://www.mid.ms.gov' },
  },
  OT: {
    name: 'Another state',
    std: null,
    clock: null,
    route: null,
    remedy: '',
    cite: '',
    url: '',
    telehealth: '',
    scope: '',
    regulator: { name: 'your state insurance department', url: 'https://content.naic.org/state-insurance-departments' },
  },
};

export const NSA = {
  cite: 'No Surprises Act directory protections, 42 U.S.C. 300gg-115(b) and 29 U.S.C. 1185i(b)',
  url: 'https://www.law.cornell.edu/uscode/text/42/300gg-115',
};

/** Benchmark used where a state has no numeric wait standard in our data. */
export const BENCHMARK_STD = {
  n: 10,
  unit: 'business' as const,
  label: '10 business days (benchmark from NY and CA standards)',
  bench: true,
};

export const ruleFor = (state: StateCode): StateRule => RULES[state] ?? RULES.OT;
