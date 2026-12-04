import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { seedCases } from '../shared/factory.ts';
import type { Case } from '../shared/types.ts';

/**
 * File-backed case store. One JSON file, written atomically.
 * Swap for Postgres when moving past the demo: the interface stays the same.
 */
export class CaseStore {
  private cases = new Map<string, Case>();

  /** `prepare` runs on seeded sample cases, e.g. to sign their evidence like any captured record. */
  constructor(private file: string, private prepare: (c: Case) => Case = (c) => c) {
    this.load();
  }

  private load() {
    if (existsSync(this.file)) {
      try {
        const list = JSON.parse(readFileSync(this.file, 'utf8')) as Case[];
        list.forEach((c) => this.cases.set(c.id, c));
        return;
      } catch {
        console.warn(`[store] ${this.file} is unreadable, starting fresh`);
      }
    }
    this.reset();
  }

  private persist() {
    mkdirSync(dirname(this.file), { recursive: true });
    const tmp = this.file + '.tmp';
    writeFileSync(tmp, JSON.stringify([...this.cases.values()], null, 2));
    renameSync(tmp, this.file);
  }

  list(): Case[] {
    return [...this.cases.values()].sort((a, b) => (b.filedAt ?? b.createdAt) - (a.filedAt ?? a.createdAt));
  }

  get(id: string): Case | undefined {
    return this.cases.get(id);
  }

  put(c: Case): Case {
    this.cases.set(c.id, c);
    this.persist();
    return c;
  }

  reset(): Case[] {
    this.cases.clear();
    seedCases().map(this.prepare).forEach((c) => this.cases.set(c.id, c));
    this.persist();
    return this.list();
  }
}
