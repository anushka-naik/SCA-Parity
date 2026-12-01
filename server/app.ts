import { createReadStream, existsSync, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { CREDENTIALS, LANGUAGES, PAYER_NAMES, SPECIALTIES } from '../shared/catalog.ts';
import { RULES, RULES_VERSION } from '../shared/rules.ts';
import type { Case } from '../shared/types.ts';
import { applyAction, fileCase, WorkflowError, type CaseAction } from '../shared/workflow.ts';
import { draftSummary } from './adapters/claude.ts';
import { scanDirectory } from './adapters/directory.ts';
import { lookupNpi } from './adapters/nppes.ts';
import { checkEligibility, type EligibilityRequest } from './adapters/stedi.ts';
import { env, integrations } from './env.ts';
import type { Sealer } from './seal.ts';
import type { CaseStore } from './store.ts';

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const send = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
};

async function readJson<T>(req: IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > 2_000_000) throw new HttpError(413, 'Request body too large');
    chunks.push(chunk as Buffer);
  }
  if (!chunks.length) return {} as T;
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as T;
  } catch {
    throw new HttpError(400, 'Body must be JSON');
  }
}

const isCase = (x: unknown): x is Case =>
  !!x && typeof x === 'object' && typeof (x as Case).id === 'string' && !!(x as Case).patient && !!(x as Case).therapist && !!(x as Case).needs;

type Handler = (req: IncomingMessage, params: string[]) => Promise<unknown>;

/** Builds the request handler. Store and sealer are injected so tests can use a temp file and secret. */
export function createApp(store: CaseStore, sealer: Sealer) {
  const routes: [string, RegExp, Handler][] = [
    ['GET', /^\/api\/health$/, async () => ({ ok: true })],
    ['GET', /^\/api\/meta$/, async () => ({
      rulesVersion: RULES_VERSION,
      rules: RULES,
      payers: PAYER_NAMES,
      specialties: SPECIALTIES,
      credentials: CREDENTIALS,
      languages: LANGUAGES,
      integrations: integrations(),
    })],
    ['GET', /^\/api\/cases$/, async () => store.list()],
    ['POST', /^\/api\/cases$/, async (req) => {
      const draft = await readJson<unknown>(req);
      if (!isCase(draft)) throw new HttpError(400, 'Expected a case');
      if (store.get(draft.id)) throw new HttpError(409, 'Case already filed');
      if (draft.benefits && !sealer.benefitsOk(draft)) {
        throw new HttpError(422, 'These benefits didn\u2019t come from Parity\u2019s eligibility check. Check benefits again.');
      }
      return store.put(fileCase({ ...draft, directory: sealer.verifyDirectory(draft) }));
    }],
    ['POST', /^\/api\/cases\/reset$/, async () => store.reset()],
    ['GET', /^\/api\/cases\/([\w-]+)$/, async (_req, [id]) => {
      const c = store.get(id);
      if (!c) throw new HttpError(404, 'Case not found');
      return c;
    }],
    ['POST', /^\/api\/cases\/([\w-]+)\/actions$/, async (req, [id]) => {
      const c = store.get(id);
      if (!c) throw new HttpError(404, 'Case not found');
      const action = await readJson<CaseAction>(req);
      return store.put(applyAction(c, action));
    }],
    ['POST', /^\/api\/eligibility$/, async (req) => {
      const body = await readJson<EligibilityRequest>(req);
      if (!PAYER_NAMES.includes(body.payer)) throw new HttpError(400, 'Unknown payer');
      if (typeof body.caseId !== 'string' || !body.caseId) throw new HttpError(400, 'caseId is required');
      return sealer.sealBenefits(body.caseId, await checkEligibility(body, env.stediKey, env.providerOrgName));
    }],
    ['GET', /^\/api\/npi\/(\d{10})$/, async (_req, [npi]) => {
      if (!env.nppesEnabled) throw new HttpError(503, 'NPPES lookups are turned off');
      const record = await lookupNpi(npi).catch((e: Error) => {
        throw new HttpError(502, e.name === 'TimeoutError' || /fetch failed/i.test(e.message) ? 'Couldn\u2019t reach the NPI registry. Check your internet connection.' : e.message);
      });
      if (!record) throw new HttpError(404, 'No provider with that NPI in the NPPES registry');
      return record;
    }],
    ['POST', /^\/api\/directory\/scan$/, async (req) => {
      const c = await readJson<unknown>(req);
      if (!isCase(c)) throw new HttpError(400, 'Expected a case');
      const scan = await scanDirectory(c, env.fhirDirectoryUrl);
      return { ...scan, entries: scan.entries.map((row) => sealer.sealRow(c.id, scan.snapshotAt, row)) };
    }],
    ['POST', /^\/api\/draft-summary$/, async (req) => {
      const c = await readJson<unknown>(req);
      if (!isCase(c)) throw new HttpError(400, 'Expected a case');
      return draftSummary(c, env.anthropicKey, env.anthropicModel);
    }],
  ];

  const distDir = resolve(process.cwd(), 'dist');
  const MIME: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };

  function serveStatic(pathname: string, res: ServerResponse) {
    let file = normalize(join(distDir, pathname));
    if (!file.startsWith(distDir) || !existsSync(file) || statSync(file).isDirectory()) file = join(distDir, 'index.html');
    if (!existsSync(file)) return send(res, 404, { error: 'Run `npm run build` first, or use `npm run dev`.' });
    res.writeHead(200, { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream' });
    createReadStream(file).pipe(res);
  }

  return async function handle(req: IncomingMessage, res: ServerResponse) {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const started = Date.now();
    try {
      if (url.pathname.startsWith('/api/')) {
        for (const [method, pattern, handler] of routes) {
          const m = url.pathname.match(pattern);
          if (m && req.method === method) {
            const result = await handler(req, m.slice(1));
            send(res, 200, result);
            return;
          }
        }
        throw new HttpError(404, 'No such endpoint');
      }
      if (env.production) return serveStatic(url.pathname, res);
      send(res, 404, { error: 'The API runs here. Open the web app on the Vite port (npm run dev).' });
    } catch (err) {
      const status = err instanceof HttpError ? err.status : err instanceof WorkflowError ? 422 : 502;
      const message = err instanceof Error ? err.message : 'Unexpected error';
      if (status >= 500) console.error(`[api] ${req.method} ${url.pathname}:`, message);
      send(res, status, { error: message });
    } finally {
      if (url.pathname.startsWith('/api/') && !env.production) console.log(`[api] ${req.method} ${url.pathname} ${Date.now() - started}ms`);
    }
  };
}
