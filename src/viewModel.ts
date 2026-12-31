import { ActivityItem } from './activity';
import { MonitorState } from './core/monitor';
import { platformLabel } from './core/power';
import { HistoryEntry, HistoryOutcome } from './history';

export type HistoryTone = 'ok' | 'cancel' | 'fail';
export type ActionIcon = 'play' | 'debug-stop';

export interface HistoryRow {
  label: string;
  detail: string;
  time: string;
  tone: HistoryTone;
}

export interface StatusAction {
  label: string;
  command: string;
  icon: ActionIcon;
}

export interface StatusModel {
  phase: MonitorState['phase'];
  status: string;
  title: string;
  note: string;
  platformLabel: string;
  busy: boolean;
  quietSeconds: number;
  quietTarget: number;
  activity: ActivityItem[];
  idleLine: string | null;
  actions: StatusAction[];
  history: HistoryRow[];
  error: string | null;
}

export function formatClock(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds || 0));
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${minutes}:${rest < 10 ? '0' : ''}${rest}`;
}

export function formatDuration(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  if (minutes > 0) {
    return `${minutes}m ${String(rest).padStart(2, '0')}s`;
  }
  return `${rest}s`;
}

export function formatTimestamp(ms: number): string {
  const date = new Date(ms);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

const HISTORY_OUTCOMES: Record<HistoryOutcome, { label: string; tone: HistoryTone }> = {
  shutdown: { label: 'Shut down', tone: 'ok' },
  failed: { label: 'Failed', tone: 'fail' },
  cancelled: { label: 'Cancelled', tone: 'cancel' },
  activity: { label: 'Cancelled by new work', tone: 'cancel' },
};

function shorten(text: string, max: number): string {
  if (text.length <= max) {
    return text;
  }
  return `${text.slice(0, max - 1).trimEnd()}…`;
}

export function buildHistoryRows(entries: HistoryEntry[]): HistoryRow[] {
  return entries.map((entry) => {
    const outcome = HISTORY_OUTCOMES[entry.outcome];
    let detail = `after ${formatDuration(entry.at - entry.armedAt)}`;
    if (entry.outcome === 'failed' && entry.detail) {
      detail += ` · ${shorten(entry.detail, 72)}`;
    }
    return {
      label: outcome.label,
      tone: outcome.tone,
      detail,
      time: formatTimestamp(entry.at),
    };
  });
}

export function buildStatusModel(
  state: MonitorState,
  history: HistoryEntry[],
  platform: NodeJS.Platform = 'linux',
): StatusModel {
  const quietTarget = formatClock(state.quietTarget);
  let status: string;
  let title: string;
  let note: string;
  let actions: StatusAction[];

  if (state.phase === 'off') {
    status = 'Off';
    title = 'Idle Shutdown · Off';
    note = 'Not watching. Arm the shutdown when you want it to watch.';
    actions = [{ label: 'Arm shutdown', command: 'idleShutdown.arm', icon: 'play' }];
  } else if (state.phase === 'armed') {
    status = 'Watching';
    title = state.busy ? 'Idle Shutdown · Watching' : 'Idle Shutdown · All quiet';
    note = state.busy
      ? 'Still working. The quiet timer starts when this stops.'
      : `All quiet. The computer powers off when the timer reaches ${quietTarget}.`;
    actions = [{ label: 'Disarm', command: 'idleShutdown.disarm', icon: 'debug-stop' }];
  } else {
    status = 'Powering off';
    title = 'Idle Shutdown · Powering off';
    note = 'The computer will turn off shortly.';
    actions = [];
  }

  const idleLine =
    state.idleCount > 0
      ? `${state.idleCount} finished chat${state.idleCount === 1 ? '' : 's'}.`
      : null;

  return {
    phase: state.phase,
    status,
    title,
    note,
    platformLabel: platformLabel(platform),
    busy: state.busy,
    quietSeconds: Math.floor(state.quietSeconds),
    quietTarget: state.quietTarget,
    activity: state.items,
    idleLine,
    actions,
    history: buildHistoryRows(history),
    error: state.lastError,
  };
}
