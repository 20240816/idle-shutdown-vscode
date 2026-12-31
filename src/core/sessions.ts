import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

export type SessionState = 'busy' | 'unknown' | 'idle';

export interface AgentSession {
  id: string;
  name: string | null;
  state: SessionState;
  ageSeconds: number;
}

export interface ScanOptions {
  /** Directory holding `session-state/`. Defaults to `$COPILOT_HOME`, then `~/.copilot`. */
  copilotHome?: string;
  now?: number;
  staleSeconds?: number;
  maxAgeSeconds?: number;
}

const TERMINAL = new Set([
  'assistant.turn_end',
  'session.task_complete',
  'session.shutdown',
  'session.error',
  'session.abort',
  'session.aborted',
  'session.end',
]);

const IN_FLIGHT = new Set([
  'assistant.turn_start',
  'assistant.message',
  'assistant.message_delta',
  'assistant.reasoning',
  'tool.execution_start',
  'tool.execution_complete',
  'user.message',
  'session.tool_call',
  'session.tool_result',
]);

// hook.*, session.start, session.permissions_changed and unknown event types
// trail a finished turn; treating them as activity would keep the watchdog awake.
const TAIL_BYTES = 262_144;

export function defaultCopilotHome(): string {
  return process.env.COPILOT_HOME || path.join(os.homedir(), '.copilot');
}

function readTailLines(file: string): string[] {
  const fd = fs.openSync(file, 'r');
  try {
    const size = fs.fstatSync(fd).size;
    const start = Math.max(0, size - TAIL_BYTES);
    const length = size - start;
    const buffer = Buffer.alloc(length);
    let read = 0;
    while (read < length) {
      const n = fs.readSync(fd, buffer, read, length - read, start + read);
      if (n <= 0) {
        break;
      }
      read += n;
    }
    const text = buffer.toString('utf8', 0, read);
    const lines = text.split('\n');
    if (text.length > 0 && !text.endsWith('\n')) {
      lines.pop(); // a partially written final line
    }
    return lines;
  } finally {
    fs.closeSync(fd);
  }
}

export function lastEventType(file: string): string | null {
  let lines: string[];
  try {
    lines = readTailLines(file);
  } catch {
    return null;
  }
  for (let i = lines.length - 1; i >= 0; i--) {
    let event: unknown;
    try {
      event = JSON.parse(lines[i]);
    } catch {
      continue;
    }
    if (!event || typeof event !== 'object') {
      continue;
    }
    const kind = (event as { type?: unknown }).type;
    if (typeof kind === 'string' && (IN_FLIGHT.has(kind) || TERMINAL.has(kind))) {
      return kind;
    }
  }
  return null;
}

export function parseWorkspaceName(yaml: string): string | null {
  const lines = yaml.split(/\r?\n/);
  const index = lines.findIndex((line) => /^name:/.test(line));
  if (index < 0) {
    return null;
  }
  const header = lines[index].slice('name:'.length).trim();
  let value = header;
  if (header === '' || /^[|>][+-]?$/.test(header)) {
    const block: string[] = [];
    for (let i = index + 1; i < lines.length; i++) {
      const line = lines[i];
      if (line.trim() === '') {
        continue;
      }
      if (!/^\s/.test(line)) {
        break;
      }
      block.push(line.trim());
    }
    value = block.join(' ');
  }
  value = value
    .trim()
    .replace(/^"(.*)"$/s, '$1')
    .replace(/^'(.*)'$/s, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  if (!value || value === 'null' || value === '~') {
    return null;
  }
  return value;
}

export function readWorkspaceName(file: string): string | null {
  try {
    return parseWorkspaceName(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

export function classifySession(
  kind: string | null,
  ageSeconds: number,
  staleSeconds: number,
): SessionState {
  if (kind !== null && IN_FLIGHT.has(kind)) {
    return 'busy';
  }
  if (kind !== null && TERMINAL.has(kind)) {
    // A finished turn is idle at once; the 5:00 quiet timer covers any prompt
    // the user sends next.
    return 'idle';
  }
  return ageSeconds <= staleSeconds ? 'unknown' : 'idle';
}

export function scanSessions(options: ScanOptions = {}): AgentSession[] {
  const now = options.now ?? Date.now();
  const staleSeconds = options.staleSeconds ?? 900;
  const maxAgeSeconds = options.maxAgeSeconds ?? 12 * 3600;
  const base = path.join(options.copilotHome || defaultCopilotHome(), 'session-state');

  let names: string[];
  try {
    names = fs.readdirSync(base);
  } catch {
    return [];
  }

  const sessions: AgentSession[] = [];
  for (const id of names.sort()) {
    const sessionDir = path.join(base, id);
    const file = path.join(sessionDir, 'events.jsonl');
    let mtimeMs: number;
    try {
      const stat = fs.statSync(file);
      if (!stat.isFile()) {
        continue;
      }
      mtimeMs = stat.mtimeMs;
    } catch {
      continue;
    }
    const ageSeconds = (now - mtimeMs) / 1000;
    if (ageSeconds > maxAgeSeconds) {
      continue;
    }
    const kind = lastEventType(file);
    const state = classifySession(kind, ageSeconds, staleSeconds);
    sessions.push({
      id,
      // A session title is only needed while the session is active in the panel.
      name: state === 'idle' ? null : readWorkspaceName(path.join(sessionDir, 'workspace.yaml')),
      state,
      ageSeconds,
    });
  }
  return sessions;
}
