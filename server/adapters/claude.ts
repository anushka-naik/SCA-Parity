import { gadBand, phqBand } from '../../shared/catalog.ts';
import { analyzeNetwork } from '../../shared/network.ts';
import { defaultSummary } from '../../shared/packet.ts';
import type { Case } from '../../shared/types.ts';

/** Only verified case facts go to the model. */
export function summaryFacts(c: Case) {
  const a = analyzeNetwork(c);
  return {
    patient_first_name: c.patient.name.split(' ')[0],
    clinical_needs: c.needs.specs,
    format: c.needs.format === 'inperson' ? 'in person required' : 'telehealth acceptable',
    in_person_reason: c.needs.reason,
    sessions_completed: c.needs.sessions,
    phq9: c.needs.phq,
    phq9_band: phqBand(c.needs.phq),
    gad7: c.needs.gad,
    gad7_band: gadBand(c.needs.gad),
    therapist: `${c.therapist.name}, ${c.therapist.cred}`,
    network_findings: { contacted: a.contacted, taking_patients_for_need: a.acc, within_standard: a.within, standard: a.std.label },
  };
}

/** Drafts the clinical need paragraph with Claude, or falls back to the template. */
export async function draftSummary(c: Case, apiKey: string, model: string, fetchImpl: typeof fetch = fetch): Promise<{ text: string; source: 'claude' | 'template' }> {
  if (!apiKey) return { text: defaultSummary(c), source: 'template' };
  const prompt =
    'Write the "clinical need" paragraph for an insurance request asking for in-network coverage of an out-of-network therapist. ' +
    'Use ONLY these facts; do not invent diagnoses, history or numbers. 90 to 140 words, plain professional language, third person, no headings, no em dashes.\n\nFacts: ' +
    JSON.stringify(summaryFacts(c));
  const res = await fetchImpl('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model, max_tokens: 400, messages: [{ role: 'user', content: prompt }] }),
    signal: AbortSignal.timeout(30000),
  });
  const json = (await res.json()) as { content?: { type: string; text?: string }[]; error?: { message?: string } };
  if (!res.ok) throw new Error(json.error?.message || `Anthropic API responded ${res.status}`);
  const text = json.content?.filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
  return text ? { text, source: 'claude' } : { text: defaultSummary(c), source: 'template' };
}
