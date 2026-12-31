import { ActivityItem } from './activity';
import { MonitorState } from './core/monitor';
import { platformLabel } from './core/power';
import { HistoryEntry, HistoryOutcome } from './history';
import { MessageKey, t, tIdleChats } from './i18n';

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

export interface PanelCopy {
  status: string;
  timerLabel: string;
  timerTarget: string;
  footnote: string;
  shuttingDown: string;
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
  warning: boolean;
  activity: ActivityItem[];
  idleLine: string | null;
  actions: StatusAction[];
  history: HistoryRow[];
  error: string | null;
  panel: PanelCopy;
}

export const FINAL_MINUTE_SECONDS = 60;

export function isFinalMinute(state: MonitorState): boolean {
  if (state.phase !== 'armed' || state.busy || state.quietTarget <= 0 || state.quietSeconds <= 0) {
    return false;
  }
  return state.quietTarget - state.quietSeconds <= FINAL_MINUTE_SECONDS;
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
    return t('duration.hoursMinutes', { hours, minutes });
  }
  if (minutes > 0) {
    return t('duration.minutesSeconds', { minutes, seconds: String(rest).padStart(2, '0') });
  }
  return t('duration.seconds', { seconds: rest });
}

export function formatTimestamp(ms: number): string {
  const date = new Date(ms);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

const HISTORY_OUTCOMES: Record<HistoryOutcome, { key: MessageKey; tone: HistoryTone }> = {
  shutdown: { key: 'history.shutdown', tone: 'ok' },
  failed: { key: 'history.failed', tone: 'fail' },
  cancelled: { key: 'history.cancelled', tone: 'cancel' },
  activity: { key: 'history.activity', tone: 'cancel' },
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
    let detail = t('history.after', { duration: formatDuration(entry.at - entry.armedAt) });
    if (entry.outcome === 'failed' && entry.detail) {
      detail += ` · ${shorten(entry.detail, 72)}`;
    }
    return {
      label: t(outcome.key),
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
  const warning = isFinalMinute(state);
  const platformName = platformLabel(platform);
  const footnote = platformName
    ? t('panel.footnotePlatform', { platform: platformName, target: quietTarget })
    : t('panel.footnote', { target: quietTarget });
  let status: string;
  let panelStatus: string;
  let title: string;
  let note: string;
  let actions: StatusAction[];
  let timerLabel: string;
  let timerTarget: string;

  if (state.phase === 'off') {
    status = t('ui.off');
    panelStatus = t('ui.off');
    title = t('title.off');
    note = t('note.off');
    actions = [{ label: t('action.arm'), command: 'idleShutdown.arm', icon: 'play' }];
    timerLabel = t('panel.quietTime');
    timerTarget = t('panel.ofTarget', { target: quietTarget });
  } else if (state.phase === 'armed') {
    status = t('ui.watching');
    panelStatus = state.busy ? t('panel.statusBusy') : t('panel.statusQuiet');
    title = state.busy ? t('title.watching') : t('title.allQuiet');
    note = state.busy
      ? t('note.busy')
      : warning
        ? t('warning.poweroffSoon')
        : t('note.quiet', { target: quietTarget });
    actions = [{ label: t('action.disarm'), command: 'idleShutdown.disarm', icon: 'debug-stop' }];
    timerLabel = t('panel.quietTime');
    timerTarget = t('panel.ofTarget', { target: quietTarget });
  } else {
    status = t('ui.poweringOff');
    panelStatus = t('ui.poweringOff');
    title = t('title.poweringOff');
    note = t('note.poweringOff');
    actions = [];
    timerLabel = '';
    timerTarget = '';
  }

  const idleLine = state.idleCount > 0 ? tIdleChats(state.idleCount) : null;

  return {
    phase: state.phase,
    status,
    title,
    note,
    platformLabel: platformName,
    busy: state.busy,
    quietSeconds: Math.floor(state.quietSeconds),
    quietTarget: state.quietTarget,
    warning,
    activity: state.items,
    idleLine,
    actions,
    history: buildHistoryRows(history),
    error: state.lastError,
    panel: {
      status: panelStatus,
      timerLabel,
      timerTarget,
      footnote,
      shuttingDown: t('status.shuttingDown'),
    },
  };
}
