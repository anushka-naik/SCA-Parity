import { createServer } from 'node:http';
import { createApp } from './app.ts';
import { env, integrations } from './env.ts';
import { loadSecret, Sealer } from './seal.ts';
import { CaseStore } from './store.ts';

const store = new CaseStore(env.dataFile);
const server = createServer(createApp(store, new Sealer(loadSecret(env.dataFile))));

server.listen(env.port, () => {
  const on = integrations();
  const flag = (b: boolean) => (b ? 'live' : 'sandbox');
  console.log(`\n  Parity API  http://localhost:${env.port}`);
  console.log(`  Eligibility (Stedi): ${flag(on.stedi)}   NPI registry: ${on.nppes ? 'live' : 'off'}   Directory: ${on.fhirDirectory ? 'FHIR' : 'sandbox'}   Drafting (Claude): ${on.anthropic ? 'live' : 'template'}`);
  console.log(`  Data file: ${env.dataFile}\n`);
});

for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => server.close(() => process.exit(0)));
