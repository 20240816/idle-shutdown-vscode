import { StatusModel } from '../viewModel';
import { t } from '../i18n';

export interface PanelResources {
  cspSource: string;
  scriptUri: string;
  styleUri: string;
  locale?: string;
}

export function escapeAttribute(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function renderPanelHtml(model: StatusModel, resources: PanelResources): string {
  const state = escapeAttribute(JSON.stringify(model));
  const panel = model.panel;
  const actionLabel =
    model.actions.length > 0 ? model.actions[0].label : panel.shuttingDown;
  const locale = escapeAttribute(resources.locale || 'en');
  return `<!DOCTYPE html>
<html lang="${locale}">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${resources.cspSource}; script-src ${resources.cspSource}; img-src ${resources.cspSource} data:;">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Idle Shutdown</title>
<link rel="stylesheet" href="${resources.styleUri}">
</head>
<body>
<main id="app" class="panel" data-phase="off" data-state="${state}">
  <header class="head">
    <div class="brand">
      <span class="brand-mark" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
          <path d="M12 3v8" />
          <path d="M7.4 5.7a7 7 0 1 0 9.2 0" />
        </svg>
      </span>
      <div class="head-text">
        <h1>Idle Shutdown</h1>
        <p class="sub">${escapeAttribute(t('panel.subtitle'))}</p>
      </div>
    </div>
    <div class="status">
      <span class="status-dot" aria-hidden="true"></span>
      <span id="status-text">${escapeAttribute(panel.status)}</span>
    </div>
  </header>

  <section class="card timer" aria-label="${escapeAttribute(t('panel.quietTimerAria'))}">
    <div class="timer-line">
      <span id="timer" class="timer-value">0:00</span>
      <span id="timer-label" class="timer-label"${panel.timerLabel ? '' : ' hidden'}>${escapeAttribute(panel.timerLabel)}</span>
      <span id="timer-target" class="timer-target"${panel.timerTarget ? '' : ' hidden'}>${escapeAttribute(panel.timerTarget)}</span>
    </div>
    <div class="track" aria-hidden="true"><div id="track-fill" class="track-fill"></div></div>
    <p id="timer-note" class="timer-note">${escapeAttribute(model.note)}</p>
  </section>

  <footer class="card foot">
    <button id="action" class="btn primary" type="button">${escapeAttribute(actionLabel)}</button>
    <p id="footnote" class="footnote">${escapeAttribute(panel.footnote)}</p>
  </footer>

  <section class="card activity" aria-label="${escapeAttribute(t('panel.activityAria'))}">
    <div class="activity-head">
      <h2>${escapeAttribute(t('tooltip.whatsRunning'))}</h2>
      <span id="activity-count" class="count"></span>
    </div>
    <ul id="activity-list" class="list"></ul>
    <p id="activity-empty" class="empty">${escapeAttribute(t('tooltip.nothingRunning'))}</p>
    <p id="idle-line" class="idle-line" hidden></p>
    <p id="error-line" class="error-line" hidden></p>
  </section>

  <section class="card history-section" aria-label="${escapeAttribute(t('panel.historyAria'))}">
    <details id="history" class="history">
      <summary class="history-summary">
        <span class="summary-chevron" aria-hidden="true"></span>
        <span class="summary-label">${escapeAttribute(t('tooltip.history'))}</span>
        <span id="history-count" class="count summary-count"></span>
      </summary>
      <div class="history-body">
        <ol id="history-list" class="history-list"></ol>
        <p id="history-empty" class="empty history-empty">${escapeAttribute(t('panel.noHistory'))}</p>
        <button id="history-clear" class="link-btn" type="button" hidden>${escapeAttribute(t('history.clear'))}</button>
      </div>
    </details>
  </section>
</main>
<script src="${resources.scriptUri}"></script>
</body>
</html>
`;
}
