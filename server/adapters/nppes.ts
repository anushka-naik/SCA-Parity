import { isValidNpi } from '../../shared/npi.ts';
import type { NpiRecord } from '../../shared/types.ts';

const NPPES_URL = 'https://npiregistry.cms.hhs.gov/api/';

interface NppesResult {
  number: string;
  enumeration_type: string;
  basic: { first_name?: string; last_name?: string; organization_name?: string; credential?: string; status?: string };
  taxonomies?: { desc: string; primary: boolean; state?: string; license?: string }[];
  addresses?: { address_purpose: string; city: string; state: string }[];
}

/** Live lookup against the public CMS NPI Registry (no key needed). */
export async function lookupNpi(npi: string, fetchImpl: typeof fetch = fetch): Promise<NpiRecord | null> {
  if (!isValidNpi(npi)) throw new Error('Invalid NPI check digit');
  const res = await fetchImpl(`${NPPES_URL}?version=2.1&number=${npi}`, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`NPPES responded ${res.status}`);
  const body = (await res.json()) as { result_count?: number; results?: NppesResult[] };
  const r = body.results?.[0];
  if (!r) return null;
  const tax = r.taxonomies?.find((t) => t.primary) ?? r.taxonomies?.[0];
  const loc = r.addresses?.find((a) => a.address_purpose === 'LOCATION') ?? r.addresses?.[0];
  const name = r.basic.organization_name || [r.basic.first_name, r.basic.last_name].filter(Boolean).join(' ');
  return {
    npi: r.number,
    name: titleCase(name),
    credential: r.basic.credential ?? '',
    taxonomy: tax?.desc ?? '',
    license: tax?.license ? `${tax.state ?? ''} ${tax.license}`.trim() : undefined,
    city: titleCase(loc?.city ?? ''),
    state: loc?.state ?? '',
    status: r.basic.status === 'A' ? 'Active' : (r.basic.status ?? ''),
  };
}

const titleCase = (s: string) => s.toLowerCase().replace(/\b\w/g, (m) => m.toUpperCase());
