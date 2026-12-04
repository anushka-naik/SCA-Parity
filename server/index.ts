import { createServer } from 'node:http';
import { boot } from './boot.ts';
import { env, integrations } from './env.ts';

const server = createServer(boot().handle);

server.listen(env.port, () => {
  const on = integrations();
  const flag = (b: boolean) => (b ? 'live' : 'sandbox');
  console.log(`\n  Parity API  http://localhost:${env.port}`);
  console.log(`  Eligibility (Stedi): ${flag(on.stedi)}   NPI registry: ${on.nppes ? 'live' : 'off'}   Directory: ${on.fhirDirectory ? 'FHIR' : 'sandbox'}   Drafting (Claude): ${on.anthropic ? 'live' : 'template'}`);
  console.log(`  Data file: ${env.dataFile}\n`);
});

for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => server.close(() => process.exit(0)));
