import { StatusModel } from '../viewModel';

export interface PanelResources {
  cspSource: string;
  scriptUri: string;
  styleUri: string;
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
  return `<!DOCTYPE html>
<html lang="en">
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
        <p class="sub">Powers off after your AI work stops.</p>
      </div>
    </div>
    <div class="status">
      <span class="status-dot" aria-hidden="true"></span>
      <span id="status-text">Off</span>
    </div>
  </header>

  <section class="card timer" aria-label="Quiet timer">
    <div class="timer-line">
      <span id="timer" class="timer-value">0:00</span>
      <span id="timer-label" class="timer-label">quiet time</span>
      <span id="timer-target" class="timer-target">of 5:00</span>
    </div>
    <div class="track" aria-hidden="true"><div id="track-fill" class="track-fill"></div></div>
    <p id="timer-note" class="timer-note"></p>
  </section>

  <footer class="card foot">
    <button id="action" class="btn primary" type="button">Arm shutdown</button>
    <p id="footnote" class="footnote"></p>
  </footer>

  <section class="card activity" aria-label="Activity">
    <div class="activity-head">
      <h2>What's running</h2>
      <span id="activity-count" class="count"></span>
    </div>
    <ul id="activity-list" class="list"></ul>
    <p id="activity-empty" class="empty">Nothing is running right now.</p>
    <p id="idle-line" class="idle-line" hidden></p>
    <p id="error-line" class="error-line" hidden></p>
  </section>

  <section class="card history-section" aria-label="History">
    <details id="history" class="history">
      <summary class="history-summary">
        <span class="summary-chevron" aria-hidden="true"></span>
        <span class="summary-label">History</span>
        <span id="history-count" class="count summary-count"></span>
      </summary>
      <div class="history-body">
        <ol id="history-list" class="history-list"></ol>
        <p id="history-empty" class="empty history-empty">No shutdown attempts yet.</p>
        <button id="history-clear" class="link-btn" type="button" hidden>Clear history</button>
      </div>
    </details>
  </section>
</main>
<script src="${resources.scriptUri}"></script>
</body>
</html>
`;
}
