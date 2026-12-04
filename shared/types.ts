export type StateCode = 'NY' | 'CA' | 'MD' | 'IL' | 'MS' | 'OT';
export type PlanType = 'fully' | 'indiv' | 'self' | 'unsure';
export type Cpt = '90837' | '90834';
export type Credential = 'LCSW' | 'LMHC' | 'LMFT' | 'PhD' | 'PsyD';
export type Format = 'inperson' | 'either';
export type ListingFormat = 'Telehealth only' | 'In person' | 'In person and telehealth';
export type Outcome = 'disconnected' | 'noanswer' | 'full' | 'notinnet' | 'nospec' | 'teleonly' | 'offered';
export type RouteKey = 'state' | 'sca' | 'gap' | 'nsa' | 'oon';
export type Status =
  | 'Draft' | 'Filed'
  | 'Active' | 'Denied' | 'Appeal' | 'Escalated' | 'Closed';
export type EventKind = 'b' | 'g' | 'o' | 'r';
export type Gender = 'Woman' | 'Man' | 'Nonbinary';
export type TimeSlot = 'Daytime' | 'Evenings' | 'Weekends';

/** Preferences help the patient choose. They are not evidence: an insurer need not meet them. */
export interface Prefs {
  gender: Gender | 'Any';
  times: TimeSlot[];
}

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

/** One outreach attempt: a call or an email to a listing. */
export interface Attempt {
  t: number;
  channel: 'Phone' | 'Email';
  /** Who answered, or what happened on the line */
  party: string;
  note: string;
  /** Call length in seconds */
  secs?: number;
  ref: string;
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
  /** Listed phone number, when the directory provides one */
  phone?: string;
  /** Every outreach attempt, oldest first. The last one decided the outcome. */
  attempts?: Attempt[];
  /** Languages the clinician lists. Unknown for some live directories. */
  languages?: string[];
  gender?: Gender;
  times?: TimeSlot[];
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
    /** Farthest the patient can travel for in-person care, in miles. Null means no limit. */
    maxMiles?: number | null;
    prefs?: Prefs;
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
    /** Miles from the patient, if known. Places the therapist on the network map. */
    miles?: number | null;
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
