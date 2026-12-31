(function () {
  'use strict';

  var root = document.getElementById('app');
  if (!root) {
    return;
  }

  var hasHost = typeof acquireVsCodeApi === 'function';
  var api = hasHost ? acquireVsCodeApi() : { postMessage: function () {} };

  var els = {
    statusText: document.getElementById('status-text'),
    timer: document.getElementById('timer'),
    timerLabel: document.getElementById('timer-label'),
    timerTarget: document.getElementById('timer-target'),
    trackFill: document.getElementById('track-fill'),
    timerNote: document.getElementById('timer-note'),
    activityCount: document.getElementById('activity-count'),
    activityList: document.getElementById('activity-list'),
    activityEmpty: document.getElementById('activity-empty'),
    idleLine: document.getElementById('idle-line'),
    errorLine: document.getElementById('error-line'),
    action: document.getElementById('action'),
    footnote: document.getElementById('footnote'),
    historyCount: document.getElementById('history-count'),
    historyList: document.getElementById('history-list'),
    historyEmpty: document.getElementById('history-empty'),
    historyClear: document.getElementById('history-clear'),
  };

  function clock(totalSeconds) {
    var seconds = Math.max(0, Math.floor(totalSeconds || 0));
    var minutes = Math.floor(seconds / 60);
    var rest = seconds % 60;
    return minutes + ':' + (rest < 10 ? '0' : '') + rest;
  }

  function buildRow(row) {
    var li = document.createElement('li');
    li.className = 'row';

    var key = document.createElement('span');
    key.className = 'row-key';
    key.textContent = row.key;

    var state = document.createElement('span');
    state.className = 'row-state';
    var dot = document.createElement('span');
    dot.className = 'row-dot tone-' + row.tone;
    dot.setAttribute('aria-hidden', 'true');
    var label = document.createElement('span');
    label.textContent = row.detail;
    state.appendChild(dot);
    state.appendChild(label);

    var meta = document.createElement('span');
    meta.className = 'row-meta';
    meta.textContent = row.meta || '';

    li.appendChild(key);
    li.appendChild(state);
    li.appendChild(meta);
    return li;
  }

  function buildHistoryRow(row) {
    var li = document.createElement('li');
    li.className = 'hist-row';

    var label = document.createElement('span');
    label.className = 'hist-label';
    var dot = document.createElement('span');
    dot.className = 'row-dot tone-' + row.tone;
    dot.setAttribute('aria-hidden', 'true');
    var text = document.createElement('span');
    text.textContent = row.label;
    label.appendChild(dot);
    label.appendChild(text);

    var detail = document.createElement('span');
    detail.className = 'hist-detail';
    detail.textContent = row.detail;
    detail.title = row.detail;

    var time = document.createElement('span');
    time.className = 'hist-time';
    time.textContent = row.time;

    li.appendChild(label);
    li.appendChild(detail);
    li.appendChild(time);
    return li;
  }

  function render(model) {
    var phase = model.phase || 'off';
    root.dataset.phase = phase;
    root.dataset.busy = model.busy ? 'true' : 'false';

    var statusText = model.status || 'Off';
    if (phase === 'armed') {
      statusText += model.busy ? ' · work in progress' : ' · all quiet';
    }

    var timerValue = clock(0);
    var timerLabel = 'quiet time';
    var timerTarget = '';
    var fill = 0;

    if (phase === 'armed') {
      timerValue = clock(model.quietSeconds);
      timerTarget = 'of ' + clock(model.quietTarget);
      fill = model.quietTarget > 0 ? Math.min(1, model.quietSeconds / model.quietTarget) : 1;
    } else if (phase === 'shutting-down') {
      timerLabel = '';
      fill = 1;
    } else {
      timerTarget = 'of ' + clock(model.quietTarget);
    }

    els.statusText.textContent = statusText;
    els.timer.textContent = timerValue;
    els.timerLabel.textContent = timerLabel;
    els.timerLabel.hidden = !timerLabel;
    els.timerTarget.textContent = timerTarget;
    els.timerTarget.hidden = !timerTarget;
    els.trackFill.style.width = Math.round(fill * 100) + '%';
    els.timerNote.textContent = model.note || '';

    var rows = Array.isArray(model.activity) ? model.activity : [];
    els.activityList.textContent = '';
    for (var i = 0; i < rows.length; i++) {
      els.activityList.appendChild(buildRow(rows[i]));
    }
    els.activityCount.textContent = rows.length ? String(rows.length) : '';
    els.activityEmpty.hidden = rows.length > 0;

    if (model.idleLine) {
      els.idleLine.textContent = model.idleLine;
      els.idleLine.hidden = false;
    } else {
      els.idleLine.hidden = true;
    }

    if (model.error) {
      els.errorLine.textContent = model.error;
      els.errorLine.hidden = false;
    } else {
      els.errorLine.hidden = true;
    }

    var action = Array.isArray(model.actions) && model.actions.length > 0 ? model.actions[0] : null;
    if (action) {
      els.action.textContent = action.label;
      els.action.disabled = false;
      els.action.className = 'btn ' + (action.icon === 'debug-stop' ? 'secondary' : 'primary');
      els.action.dataset.action = action.command === 'idleShutdown.arm' ? 'arm' : 'disarm';
    } else {
      els.action.textContent = 'Shutting down';
      els.action.disabled = true;
      els.action.className = 'btn secondary';
      els.action.dataset.action = '';
    }

    els.footnote.textContent = model.platformLabel
      ? 'Powers off ' + model.platformLabel + '. Needs ' + clock(model.quietTarget) + ' of quiet.'
      : 'Powers off after ' + clock(model.quietTarget) + ' of quiet.';

    var history = Array.isArray(model.history) ? model.history : [];
    els.historyList.textContent = '';
    for (var h = 0; h < history.length; h++) {
      els.historyList.appendChild(buildHistoryRow(history[h]));
    }
    els.historyCount.textContent = history.length ? String(history.length) : '';
    els.historyEmpty.hidden = history.length > 0;
    els.historyClear.hidden = history.length === 0;
  }

  els.action.addEventListener('click', function () {
    if (els.action.disabled || !els.action.dataset.action) {
      return;
    }
    api.postMessage({ type: els.action.dataset.action });
  });

  els.historyClear.addEventListener('click', function () {
    api.postMessage({ type: 'clearHistory' });
  });

  window.addEventListener('message', function (event) {
    var message = event.data;
    if (message && message.type === 'state' && message.model) {
      render(message.model);
    }
  });

  var initial = {};
  try {
    initial = JSON.parse(root.dataset.state || '{}');
  } catch (error) {
    initial = {};
  }
  render(initial);

  if (hasHost) {
    api.postMessage({ type: 'ready' });
  }
})();
