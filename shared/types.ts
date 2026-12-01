export type StateCode = 'NY' | 'CA' | 'MD' | 'IL' | 'MS' | 'OT';
export type PlanType = 'fully' | 'indiv' | 'self' | 'unsure';
export type Cpt = '90837' | '90834';
export type Credential = 'LCSW' | 'LMHC' | 'LMFT' | 'PhD' | 'PsyD';
export type Format = 'inperson' | 'either';
export type ListingFormat = 'Telehealth only' | 'In person' | 'In person and telehealth';
export type Outcome = 'disconnected' | 'noanswer' | 'full' | 'notinnet' | 'nospec' | 'teleonly' | 'offered';
export type RouteKey = 'state' | 'sca' | 'gap' | 'nsa' | 'oon';
export type Status =
  | 'Draft' | 'Filed' | 'Names offered' | 'Sent back' | 'Negotiating'
  | 'Active' | 'Denied' | 'Appeal' | 'Escalated' | 'Closed';
export type EventKind = 'b' | 'g' | 'o' | 'r';
export type OfferCheck = '' | 'fits' | 'full' | 'nospec' | 'late' | 'notinnet';

export interface Benefits {
  source: 'stedi' | 'sandbox';
  hasOON: boolean;
  copay: number;
  ded: number;
  met: number;
  coins: number;
  oop: number;
  checkedAt: number;
  trace: string;
  notes?: string[];
  /** Server signature proving these benefits came from Parity's eligibility check. */
  seal?: string;
}

export interface NpiRecord {
  npi: string;
  name: string;
  credential: string;
  taxonomy: string;
  license?: string;
  city: string;
  state: string;
  status: string;
}

export interface DirectoryEntry {
  id: string;
  name: string;
  cred: string;
  specs: string[];
  dist: number;
  format: ListingFormat;
  match: boolean;
  outcome: Outcome | null;
  appt: string;
  at: number | null;
  source: 'sandbox' | 'fhir';
  npi?: string;
  /** Server signature proving this row came from Parity's directory scan and outreach. */
  seal?: string;
  /** Result entered or changed by hand rather than recorded by outreach. */
  manual?: boolean;
}

export interface CaseEvent {
  t: number;
  kind: EventKind;
  label: string;
  detail?: string;
}

export interface OfferedName {
  name: string;
  cred: string;
  check: OfferCheck;
}

export interface LadderStep {
  title: string;
  detail: string;
  action: string;
  done?: string;
}

export interface Agreement {
  rate: number;
  auth: string;
  total: number;
  used: number;
  start: number;
  end: number;
}

export interface Case {
  id: string;
  createdAt: number;
  updatedAt: number;
  patient: {
    name: string;
    state: StateCode;
    zip: string;
    payer: string;
    plan: PlanType;
    memberId: string;
    dob: string;
  };
  noOON: boolean;
  benefits: Benefits | null;
  needs: {
    specs: string[];
    format: Format;
    reason: string;
    language: string;
    sessions: number | null;
    phq: number | null;
    gad: number | null;
  };
  therapist: {
    name: string;
    cred: Credential;
    npi: string;
    fee: number;
    cpt: Cpt;
    verified?: NpiRecord | null;
  };
  directory: DirectoryEntry[] | null;
  snapshotAt: number | null;
  routeKey: RouteKey | null;
  request: { sessions: number; months: number; rate: number | null };
  summary: string;
  signatures: { therapist: boolean; patient: boolean };
  status: Status;
  events: CaseEvent[];
  filedAt?: number;
  sentBackAt?: number;
  offered?: OfferedName[];
  rate?: { offered: number; counter: number; sent: boolean };
  agreement?: Agreement;
  ladder?: LadderStep[];
  closeNote?: string;
}

export interface Integrations {
  stedi: boolean;
  anthropic: boolean;
  fhirDirectory: boolean;
  nppes: boolean;
}
