import { formatClock, StatusModel } from './viewModel';
import { t } from './i18n';

export const TOOLTIP_ACTIVITY_LIMIT = 6;

export interface TooltipWriter {
  markdown(value: string): void;
  text(value: string): void;
}

/**
 * Writes the status bar hover card. Dynamic values always go through `text`
 * (which escapes markdown in VS Code); markdown is only used for fixed
 * formatting and fixed command links.
 */
/**
 * The status bar hover is a managed hover: changing its content while it is
 * open makes VS Code re-render and visually flicker. Seconds also tick every
 * clock second, so the hover shows a phase-stable line and leaves live timers
 * to the status bar label (which updates in place without touching the hover).
 */
function stableTimerLine(model: StatusModel): string {
  const quietTarget = formatClock(model.quietTarget);
  if (model.phase === 'off') {
    return t('tooltip.timerOff', { target: quietTarget });
  }
  if (model.phase === 'armed') {
    if (model.busy) {
      return t('tooltip.timerBusy', { target: quietTarget });
    }
    return t('tooltip.timerQuiet', { target: quietTarget });
  }
  return t('tooltip.timerShuttingDown');
}

export function writeStatusTooltip(model: StatusModel, out: TooltipWriter): void {
  out.markdown('**');
  out.text(model.title);
  out.markdown('**\n\n');

  out.text(stableTimerLine(model));
  out.markdown('  \n');
  out.text(model.note);
  out.markdown('\n\n');

  out.markdown('**');
  out.text(t('tooltip.whatsRunning'));
  out.markdown('**\n\n');
  if (model.activity.length === 0) {
    out.text(t('tooltip.nothingRunning'));
    out.markdown('\n');
  } else {
    for (const row of model.activity.slice(0, TOOLTIP_ACTIVITY_LIMIT)) {
      out.markdown('- ');
      out.text(row.key);
      out.markdown(' · ');
      out.text(row.detail);
      if (row.pid !== undefined) {
        out.markdown(' · ');
        out.text(row.meta);
      }
      out.markdown('\n');
    }
    const more = model.activity.length - TOOLTIP_ACTIVITY_LIMIT;
    if (more > 0) {
      out.markdown('\n');
      out.text(t('tooltip.moreRunning', { count: more }));
      out.markdown('\n');
    }
  }

  if (model.idleLine) {
    out.markdown('\n');
    out.text(model.idleLine);
    out.markdown('\n');
  }

  if (model.error) {
    out.markdown('\n');
    out.text(model.error);
    out.markdown('\n');
  }

  if (model.actions.length > 0) {
    out.markdown('\n');
    model.actions.forEach((action, index) => {
      if (index > 0) {
        out.markdown(' · ');
      }
      out.markdown('[');
      out.text(action.label);
      out.markdown(`](command:${action.command})`);
    });
    out.markdown('\n');
  }

  if (model.history.length > 0) {
    // Expanding a <details> block inside a status-bar hover grows downward off
    // the bottom of the window, so the popout stays a compact summary and
    // links to the panel for the full, foldable list.
    out.markdown('\n---\n\n[');
    out.markdown('**');
    out.text(t('tooltip.history'));
    out.markdown('**');
    out.markdown('](command:idleShutdown.show) ');
    out.text(`(${model.history.length})`);
    out.markdown(' · [');
    out.text(t('history.clear'));
    out.markdown('](command:idleShutdown.clearHistory)');
    out.markdown('\n\n');
    const latest = model.history[0];
    out.text(
      t('tooltip.latest', { label: latest.label, detail: latest.detail, time: latest.time }),
    );
    out.markdown('\n');
  }
}
