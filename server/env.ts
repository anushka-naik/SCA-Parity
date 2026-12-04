import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/** Minimal .env loader (no dependency). Real environment variables win. */
export function loadEnv(file = resolve(process.cwd(), '.env')) {
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
    if (!m || line.trim().startsWith('#')) continue;
    const value = m[2].replace(/^(['"])(.*)\1$/, '$2');
    if (process.env[m[1]] === undefined) process.env[m[1]] = value;
  }
}

loadEnv();

export const env = {
  port: Number(process.env.PORT || 8787),
  production: process.env.NODE_ENV === 'production',
  // Vercel's filesystem is read-only except /tmp, which lasts only as long as a warm instance.
  dataFile: process.env.DATA_FILE || (process.env.VERCEL ? '/tmp/parity/cases.json' : resolve(process.cwd(), 'data/cases.json')),
  stediKey: process.env.STEDI_API_KEY || '',
  providerOrgName: process.env.PROVIDER_ORG_NAME || 'Parity Demo Practice',
  anthropicKey: process.env.ANTHROPIC_API_KEY || '',
  anthropicModel: process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5',
  fhirDirectoryUrl: process.env.FHIR_DIRECTORY_URL || '',
  nppesEnabled: process.env.NPPES_ENABLED !== 'false',
};

export const integrations = () => ({
  stedi: !!env.stediKey,
  anthropic: !!env.anthropicKey,
  fhirDirectory: !!env.fhirDirectoryUrl,
  nppes: env.nppesEnabled,
});
