export type HistoryOutcome = 'shutdown' | 'failed' | 'cancelled' | 'activity';

export interface HistoryEntry {
  id: string;
  outcome: HistoryOutcome;
  /** When the outcome happened. */
  at: number;
  /** When the watchdog was armed for this attempt. */
  armedAt: number;
  detail?: string;
}

export interface HistoryDeps {
  read: () => unknown;
  write: (entries: HistoryEntry[]) => void | Thenable<void>;
  now: () => number;
}

const OUTCOMES: ReadonlySet<string> = new Set(['shutdown', 'failed', 'cancelled', 'activity']);

export function isHistoryEntry(value: unknown): value is HistoryEntry {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.id === 'string' &&
    typeof entry.outcome === 'string' &&
    OUTCOMES.has(entry.outcome) &&
    typeof entry.at === 'number' &&
    Number.isFinite(entry.at) &&
    typeof entry.armedAt === 'number' &&
    Number.isFinite(entry.armedAt) &&
    (entry.detail === undefined || typeof entry.detail === 'string')
  );
}

/** Newest-first log of finished watchdog attempts, capped to a small list. */
export class HistoryStore {
  private entries: HistoryEntry[];
  private sequence = 0;

  constructor(
    private readonly deps: HistoryDeps,
    private readonly maxEntries = 20,
  ) {
    let stored: unknown;
    try {
      stored = deps.read();
    } catch {
      stored = undefined;
    }
    this.entries = Array.isArray(stored)
      ? stored.filter(isHistoryEntry).slice(0, maxEntries)
      : [];
  }

  list(): HistoryEntry[] {
    return this.entries.slice();
  }

  nextId(): string {
    this.sequence += 1;
    return `h${this.deps.now()}-${this.sequence}`;
  }

  add(entry: HistoryEntry): Promise<void> {
    this.entries = [entry, ...this.entries.filter((existing) => existing.id !== entry.id)].slice(
      0,
      this.maxEntries,
    );
    return this.persist();
  }

  update(id: string, patch: Partial<Omit<HistoryEntry, 'id'>>): Promise<void> {
    let changed = false;
    this.entries = this.entries.map((entry) => {
      if (entry.id !== id) {
        return entry;
      }
      changed = true;
      return { ...entry, ...patch };
    });
    return changed ? this.persist() : Promise.resolve();
  }

  clear(): Promise<void> {
    if (this.entries.length === 0) {
      return Promise.resolve();
    }
    this.entries = [];
    return this.persist();
  }

  private persist(): Promise<void> {
    return Promise.resolve(this.deps.write(this.entries.slice()));
  }
}
