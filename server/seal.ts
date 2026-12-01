import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Benefits, Case, DirectoryEntry } from '../shared/types.ts';

/**
 * Evidence seals. The server signs the benefits and contact-log rows it
 * produces, bound to the case ID. At filing it checks the signatures, so a
 * browser cannot invent benefits or pass hand-edited outreach off as recorded.
 */

/** Uses PARITY_SECRET, else a random secret kept next to the data file. */
export function loadSecret(dataFile: string, fromEnv = process.env.PARITY_SECRET): string {
  if (fromEnv) return fromEnv;
  const file = `${dirname(dataFile)}/.parity-secret`;
  if (existsSync(file)) return readFileSync(file, 'utf8').trim();
  const secret = randomBytes(32).toString('hex');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, secret, { mode: 0o600 });
  return secret;
}

/** JSON with sorted keys, so the same data always signs the same way. */
function canonical(x: unknown): string {
  if (Array.isArray(x)) return `[${x.map(canonical).join(',')}]`;
  if (x && typeof x === 'object') {
    const entries = Object.entries(x).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
  }
  return JSON.stringify(x);
}

export class Sealer {
  constructor(private secret: string) {}

  private mac(kind: string, payload: unknown): string {
    return createHmac('sha256', this.secret).update(kind + '\n' + canonical(payload)).digest('base64url');
  }

  private ok(kind: string, payload: unknown, seal: string | undefined): boolean {
    if (!seal) return false;
    const a = Buffer.from(seal);
    const b = Buffer.from(this.mac(kind, payload));
    return a.length === b.length && timingSafeEqual(a, b);
  }

  sealBenefits(caseId: string, b: Benefits): Benefits {
    const { seal: _, ...rest } = b;
    return { ...rest, seal: this.mac('benefits', { caseId, b: rest }) };
  }

  sealRow(caseId: string, snapshotAt: number, row: DirectoryEntry): DirectoryEntry {
    const { seal: _, manual: __, ...rest } = row;
    return { ...rest, seal: this.mac('row', { caseId, snapshotAt, row: rest }) };
  }

  benefitsOk(c: Case): boolean {
    if (!c.benefits) return false;
    const { seal, ...rest } = c.benefits;
    return this.ok('benefits', { caseId: c.id, b: rest }, seal);
  }

  /** Keeps verified rows; marks every other row as entered by hand. */
  verifyDirectory(c: Case): DirectoryEntry[] | null {
    if (!c.directory) return null;
    return c.directory.map((row) => {
      const { seal, manual, ...rest } = row;
      const verified = !manual && c.snapshotAt != null && this.ok('row', { caseId: c.id, snapshotAt: c.snapshotAt, row: rest }, seal);
      return verified ? row : { ...rest, manual: true };
    });
  }
}
