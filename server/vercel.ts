import type { IncomingMessage, ServerResponse } from 'node:http';
import { boot } from './boot.ts';

/**
 * Vercel function entry. vercel.json rewrites /api/<path> to /api?path=<path>;
 * this restores the original path and hands the request to the same API the
 * local server runs. The app is built once per warm instance.
 */
let handle: ((req: IncomingMessage, res: ServerResponse) => Promise<void>) | null = null;

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  handle ??= boot().handle;
  const url = new URL(req.url ?? '/', 'http://localhost');
  const path = url.searchParams.get('path');
  if (path !== null) {
    url.searchParams.delete('path');
    req.url = `/api/${path}${url.search}`;
  }
  await handle(req, res);
}
