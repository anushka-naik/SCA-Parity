import { createApp } from './app.ts';
import { env } from './env.ts';
import { loadSecret, Sealer } from './seal.ts';
import { CaseStore } from './store.ts';

/** Builds the API: the evidence sealer, the case store and the request handler. */
export function boot() {
  const sealer = new Sealer(loadSecret(env.dataFile));
  // Sample cases are signed the same way a live scan is, so their evidence verifies.
  const store = new CaseStore(env.dataFile, (c) => ({
    ...c,
    benefits: c.benefits && sealer.sealBenefits(c.id, c.benefits),
    directory: c.directory && c.snapshotAt != null ? c.directory.map((row) => sealer.sealRow(c.id, c.snapshotAt!, row)) : c.directory,
  }));
  return { store, sealer, handle: createApp(store, sealer) };
}
