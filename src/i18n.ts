export type TranslationLookup = (key: string) => string;

export const ENGLISH_MESSAGES = {
  'status.autoOff': 'Auto-off',
  'status.running': '{count} running',
  'status.shuttingDown': 'Shutting down',
  'error.poweroffFailed': 'Idle Shutdown could not power off. {error}',
  'button.details': 'Details',
  'error.poweroffCommandFailed': 'The power-off command failed.',

  'power.failed': '{command} failed ({reason}). Run it manually to power off.',
  'power.exitCode': 'exit code {code}',
  'power.exitCodeUnknown': 'exit code unknown',

  'activity.working': 'working',
  'activity.active': 'active',
  'activity.recentChat': 'recent chat activity',
  'activity.recentFileChanges': 'recent file changes',
  'activity.runningCommand': 'running command',
  'activity.pid': 'pid {pid}',
  'activity.workspaceFallback': 'Workspace',
  'activity.processFallback': 'process',
  'activity.chatLogs': 'Chat logs',

  'age.seconds': '{count}s',
  'age.minutes': '{count}m',
  'age.hours': '{count}h',
  'duration.hoursMinutes': '{hours}h {minutes}m',
  'duration.minutesSeconds': '{minutes}m {seconds}s',
  'duration.seconds': '{seconds}s',

  'ui.off': 'Off',
  'ui.watching': 'Watching',
  'ui.poweringOff': 'Powering off',
  'title.off': 'Idle Shutdown · Off',
  'title.watching': 'Idle Shutdown · Watching',
  'title.allQuiet': 'Idle Shutdown · All quiet',
  'title.poweringOff': 'Idle Shutdown · Powering off',
  'note.off': 'Not watching. Arm the shutdown when you want it to watch.',
  'note.busy': 'Still working. The quiet timer starts when this stops.',
  'note.quiet': 'All quiet. The computer powers off when the timer reaches {target}.',
  'note.poweringOff': 'The computer will turn off shortly.',
  'warning.poweroffSoon': 'Powering off in under a minute. Disarm to cancel.',
  'action.arm': 'Arm shutdown',
  'action.disarm': 'Disarm',

  'history.shutdown': 'Shut down',
  'history.failed': 'Failed',
  'history.cancelled': 'Cancelled',
  'history.activity': 'Cancelled by new work',
  'history.after': 'after {duration}',
  'history.clear': 'Clear history',
  'idleChats.one': '{count} finished chat.',
  'idleChats.few': '{count} finished chats.',
  'idleChats.many': '{count} finished chats.',
  'idleChats.other': '{count} finished chats.',

  'tooltip.timerOff': 'Quiet time 0:00 of {target}',
  'tooltip.timerBusy': 'Quiet time 0:00 of {target} · waiting for work to stop',
  'tooltip.timerQuiet': 'Quiet time counting up to {target}',
  'tooltip.timerShuttingDown': 'Power-off command sent.',
  'tooltip.whatsRunning': "What's running",
  'tooltip.nothingRunning': 'Nothing is running right now.',
  'tooltip.moreRunning': '+ {count} more running. Open the panel to see all.',
  'tooltip.history': 'History',
  'tooltip.latest': 'Latest: {label} · {detail} · {time}',

  'panel.subtitle': 'Powers off after your AI work stops.',
  'panel.quietTimerAria': 'Quiet timer',
  'panel.quietTime': 'quiet time',
  'panel.ofTarget': 'of {target}',
  'panel.activityAria': 'Activity',
  'panel.historyAria': 'History',
  'panel.noHistory': 'No shutdown attempts yet.',
  'panel.statusBusy': 'Watching · work in progress',
  'panel.statusQuiet': 'Watching · all quiet',
  'panel.footnotePlatform': 'Powers off {platform}. Needs {target} of quiet.',
  'panel.footnote': 'Powers off after {target} of quiet.',
} as const;

export type MessageKey = keyof typeof ENGLISH_MESSAGES;

let lookup: TranslationLookup | undefined;
const englishPluralRules = new Intl.PluralRules('en');
let pluralRules = englishPluralRules;

export function setLocalization(translator?: TranslationLookup, locale?: string): void {
  lookup = translator;
  const tag = (locale || 'en').replace(/_/g, '-');
  try {
    pluralRules = new Intl.PluralRules(tag);
  } catch {
    pluralRules = new Intl.PluralRules('en');
  }
}

export function t(
  key: MessageKey,
  args?: Record<string, string | number | boolean>,
): string {
  const fallback: string = ENGLISH_MESSAGES[key];
  const raw = lookup ? lookup(key) : undefined;
  const template = raw && raw !== key ? raw : fallback;
  if (!args) {
    return template;
  }
  return template.replace(/\{(\w+)\}/g, (placeholder, name: string) =>
    Object.prototype.hasOwnProperty.call(args, name) ? String(args[name]) : placeholder,
  );
}

export function tIdleChats(count: number): string {
  const category = pluralRules.select(count);
  const key: MessageKey =
    category === 'one' || category === 'few' || category === 'many'
      ? `idleChats.${category}`
      : 'idleChats.other';
  const raw = lookup ? lookup(key) : undefined;
  if (raw && raw !== key) {
    return t(key, { count });
  }
  const fallbackKey: MessageKey =
    englishPluralRules.select(count) === 'one' ? 'idleChats.one' : 'idleChats.other';
  return t(fallbackKey, { count });
}
