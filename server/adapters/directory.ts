import { OUTREACH_WINDOW, sandboxDirectory, simulateNetworkCheck } from '../../shared/network.ts';
import type { Case, DirectoryEntry } from '../../shared/types.ts';

interface FhirBundle {
  entry?: { resource: { resourceType: string; id: string; name?: { text?: string; given?: string[]; family?: string; suffix?: string[] }[]; identifier?: { system?: string; value?: string }[] } }[];
}

/**
 * Directory source.
 * - FHIR_DIRECTORY_URL set: reads Practitioner resources near the ZIP from a
 *   public payer Provider Directory API (required for Medicare Advantage,
 *   Medicaid and CHIP plans). Specialty filtering needs PractitionerRole and
 *   varies by payer, so every listing is kept for outreach.
 * - Otherwise: sandbox listings with fictional names.
 * Every listing that fits is then contacted (simulated outreach).
 */
export async function scanDirectory(c: Case, fhirBase: string, now = Date.now(), fetchImpl: typeof fetch = fetch): Promise<DirectoryScan> {
  const { entries, source, note } = await readDirectory(c, fhirBase, fetchImpl);
  // The snapshot is taken first; outreach then runs through the window up to now.
  const snapshotAt = now - OUTREACH_WINDOW;
  return { entries: simulateNetworkCheck(c, entries, snapshotAt), snapshotAt, source, note: note + ' Outreach is simulated in this demo.' };
}

export interface DirectoryScan {
  entries: DirectoryEntry[];
  snapshotAt: number;
  source: 'fhir' | 'sandbox';
  note: string;
}

async function readDirectory(c: Case, fhirBase: string, fetchImpl: typeof fetch): Promise<Omit<DirectoryScan, 'snapshotAt'>> {
  if (!fhirBase) {
    return { entries: sandboxDirectory(c), source: 'sandbox', note: 'Sandbox directory with fictional providers.' };
  }
  const url = `${fhirBase.replace(/\/$/, '')}/Practitioner?address-postalcode=${encodeURIComponent(c.patient.zip)}&_count=40`;
  const res = await fetchImpl(url, { headers: { Accept: 'application/fhir+json' }, signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(`Directory API responded ${res.status}`);
  const bundle = (await res.json()) as FhirBundle;
  const entries: DirectoryEntry[] = (bundle.entry ?? [])
    .filter((e) => e.resource.resourceType === 'Practitioner')
    .map((e, i) => {
      const n = e.resource.name?.[0];
      const name = n?.text || [...(n?.given ?? []), n?.family].filter(Boolean).join(' ') || 'Unnamed listing';
      const npi = e.resource.identifier?.find((x) => x.system?.includes('us-npi'))?.value;
      return {
        id: 'f' + i, name, cred: n?.suffix?.join(' ') ?? '', specs: c.needs.specs, dist: 0, format: 'In person and telehealth',
        match: true, outcome: null, appt: '', at: null, source: 'fhir', npi,
      };
    });
  return { entries, source: 'fhir', note: `${entries.length} listings from ${new URL(fhirBase).host}. Specialty not filtered.` };
}
