import type { StateRule } from '../shared/rules.ts';
import type { Benefits, Case, DirectoryEntry, Integrations, NpiRecord, StateCode } from '../shared/types.ts';
import type { CaseAction } from '../shared/workflow.ts';

export interface Meta {
  rulesVersion: string;
  rules: Record<StateCode, StateRule>;
  payers: string[];
  specialties: string[];
  credentials: string[];
  languages: string[];
  integrations: Integrations;
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function call<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(path, {
    method: init?.method ?? 'GET',
    headers: init?.body ? { 'Content-Type': 'application/json' } : undefined,
    body: init?.body ? JSON.stringify(init.body) : undefined,
  });
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    throw new ApiError(res.status, 'The API is not reachable. Is `npm run dev` running?');
  }
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string })?.error ?? `Request failed (${res.status})`);
  return data as T;
}

export const api = {
  meta: () => call<Meta>('/api/meta'),
  cases: () => call<Case[]>('/api/cases'),
  getCase: (id: string) => call<Case>(`/api/cases/${id}`),
  fileCase: (draft: Case) => call<Case>('/api/cases', { method: 'POST', body: draft }),
  act: (id: string, action: CaseAction) => call<Case>(`/api/cases/${id}/actions`, { method: 'POST', body: action }),
  reset: () => call<Case[]>('/api/cases/reset', { method: 'POST' }),
  eligibility: (body: { caseId: string; payer: string; noOON: boolean; patientName: string; memberId: string; dob: string; providerNpi: string }) =>
    call<Benefits>('/api/eligibility', { method: 'POST', body }),
  npi: (npi: string) => call<NpiRecord>(`/api/npi/${npi}`),
  scan: (c: Case) => call<{ entries: DirectoryEntry[]; snapshotAt: number; source: 'fhir' | 'sandbox'; note: string }>('/api/directory/scan', { method: 'POST', body: c }),
  draftSummary: (c: Case) => call<{ text: string; source: 'claude' | 'template' }>('/api/draft-summary', { method: 'POST', body: c }),
};
