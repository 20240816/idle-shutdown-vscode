import { AgentSession } from './core/sessions';
import { ProcessRow, executableName } from './core/processes';
import { TranscriptHit } from './core/transcripts';

export type ActivityTone = 'run' | 'job';

export interface ActivityItem {
  key: string;
  detail: string;
  meta: string;
  tone: ActivityTone;
}

export interface Snapshot {
  items: ActivityItem[];
  idleCount: number;
}

export interface ActivityInput {
  sessions: AgentSession[];
  transcripts: TranscriptHit[];
  processes: ProcessRow[];
  workspace?: { name: string; ageSeconds: number } | null;
}

const MAX_PROCESS_ROWS = 8;

function truncate(text: string, max: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= max) {
    return trimmed;
  }
  return `${trimmed.slice(0, max - 1).trimEnd()}…`;
}

export function formatAge(ageSeconds: number): string {
  const clamped = Math.max(0, ageSeconds);
  if (clamped < 60) {
    return `${Math.floor(clamped)}s`;
  }
  if (clamped < 3600) {
    return `${Math.floor(clamped / 60)}m`;
  }
  return `${Math.floor(clamped / 3600)}h`;
}

function sessionName(session: AgentSession): string {
  const name = (session.name ?? '').trim();
  if (name) {
    return truncate(name, 64);
  }
  return session.id.slice(0, 8);
}

function sessionDetail(state: 'busy' | 'unknown'): string {
  return state === 'busy' ? 'working' : 'active';
}

function processLabel(command: string): string {
  const name = executableName(command);
  return name ? truncate(name, 24) : 'process';
}

export function buildSnapshot(input: ActivityInput): Snapshot {
  const items: ActivityItem[] = [];
  let idleCount = 0;

  for (const session of input.sessions) {
    if (session.state === 'idle') {
      idleCount += 1;
      continue;
    }
    items.push({
      key: sessionName(session),
      detail: sessionDetail(session.state),
      meta: formatAge(session.ageSeconds),
      tone: 'run',
    });
  }

  for (const hit of input.transcripts) {
    items.push({
      key: hit.tool,
      detail: 'recent chat activity',
      meta: formatAge(hit.ageSeconds),
      tone: 'run',
    });
  }

  if (input.workspace && input.workspace.ageSeconds >= 0) {
    items.push({
      key: truncate(input.workspace.name || 'Workspace', 40) || 'Workspace',
      detail: 'recent file changes',
      meta: formatAge(input.workspace.ageSeconds),
      tone: 'run',
    });
  }

  for (const process of input.processes.slice(0, MAX_PROCESS_ROWS)) {
    items.push({
      key: processLabel(process.command),
      detail: 'running command',
      meta: `pid ${process.pid}`,
      tone: 'job',
    });
  }

  return { items, idleCount };
}
