import { AgentSession } from './core/sessions';
import { ProcessRow, executableName } from './core/processes';
import { TranscriptHit } from './core/transcripts';
import { t } from './i18n';

export type ActivityTone = 'run' | 'job';

export interface ActivityItem {
  key: string;
  detail: string;
  meta: string;
  tone: ActivityTone;
  pid?: number;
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
    return t('age.seconds', { count: Math.floor(clamped) });
  }
  if (clamped < 3600) {
    return t('age.minutes', { count: Math.floor(clamped / 60) });
  }
  return t('age.hours', { count: Math.floor(clamped / 3600) });
}

function sessionName(session: AgentSession): string {
  const name = (session.name ?? '').trim();
  if (name) {
    return truncate(name, 64);
  }
  return session.id.slice(0, 8);
}

function sessionDetail(state: 'busy' | 'unknown'): string {
  return state === 'busy' ? t('activity.working') : t('activity.active');
}

function processLabel(command: string): string {
  const name = executableName(command);
  return name ? truncate(name, 24) : t('activity.processFallback');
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
      detail: t('activity.recentChat'),
      meta: formatAge(hit.ageSeconds),
      tone: 'run',
    });
  }

  const workspaceFallback = t('activity.workspaceFallback');
  if (input.workspace && input.workspace.ageSeconds >= 0) {
    items.push({
      key: truncate(input.workspace.name || workspaceFallback, 40) || workspaceFallback,
      detail: t('activity.recentFileChanges'),
      meta: formatAge(input.workspace.ageSeconds),
      tone: 'run',
    });
  }

  for (const process of input.processes.slice(0, MAX_PROCESS_ROWS)) {
    items.push({
      key: processLabel(process.command),
      detail: t('activity.runningCommand'),
      meta: t('activity.pid', { pid: process.pid }),
      tone: 'job',
      pid: process.pid,
    });
  }

  return { items, idleCount };
}
