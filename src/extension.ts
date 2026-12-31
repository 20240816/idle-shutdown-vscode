import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { buildSnapshot, Snapshot } from './activity';
import { IdleMonitor, MonitorState } from './core/monitor';
import { scanSessions } from './core/sessions';
import { scanTranscriptDirectories } from './core/transcripts';
import { ancestorPids, listProcesses, ProcessRow, watchedDescendants } from './core/processes';
import { DEFAULT_IGNORED_WORKSPACE_FOLDERS, isIgnoredWorkspacePath } from './core/workspaces';
import { runPoweroff } from './core/power';
import { HistoryOutcome, HistoryStore } from './history';
import { setLocalization, t } from './i18n';
import { PanelView } from './panel';
import { writeStatusTooltip } from './tooltip';
import { buildStatusModel, formatClock, StatusModel } from './viewModel';

interface Settings {
  quietSeconds: number;
  graceSeconds: number;
  maxSessionAgeHours: number;
  copilotHome: string;
  agentProcesses: string[];
  transcriptDirectories: string[];
  watchWorkspaceChanges: boolean;
  ignoredWorkspaceFolders: string[];
  openInNewWindow: boolean;
}

interface Attempt {
  armedAt: number;
}

function readSettings(): Settings {
  const config = vscode.workspace.getConfiguration('idleShutdown');
  return {
    quietSeconds: config.get<number>('quietSeconds', 300),
    graceSeconds: config.get<number>('graceSeconds', 10),
    maxSessionAgeHours: config.get<number>('maxSessionAgeHours', 12),
    copilotHome: config.get<string>('copilotHome', ''),
    agentProcesses: config.get<string[]>('agentProcesses', [
      'copilot-runtime',
      'copilot-agent',
      'claude',
      'opencode',
      'codex',
      'gemini',
      'aider',
      'cursor-agent',
    ]),
    transcriptDirectories: config.get<string[]>('transcriptDirectories', [
      '~/.claude/projects',
      '~/.codex/sessions',
      '~/.gemini/tmp',
      '~/.local/share/opencode',
      '~/Library/Application Support/opencode',
      '%APPDATA%\\opencode',
      '%LOCALAPPDATA%\\opencode',
    ]),
    watchWorkspaceChanges: config.get<boolean>('watchWorkspaceChanges', true),
    ignoredWorkspaceFolders: config.get<string[]>(
      'ignoredWorkspaceFolders',
      DEFAULT_IGNORED_WORKSPACE_FOLDERS,
    ),
    openInNewWindow: config.get<boolean>('openInNewWindow', true),
  };
}

function renderTooltip(model: StatusModel): vscode.MarkdownString {
  const markdown = new vscode.MarkdownString();
  markdown.isTrusted = true;
  writeStatusTooltip(model, {
    markdown: (value) => markdown.appendMarkdown(value),
    text: (value) => markdown.appendText(value),
  });
  return markdown;
}

function updateStatusBar(
  item: vscode.StatusBarItem,
  state: MonitorState,
  model: StatusModel,
): void {
  item.backgroundColor = undefined;
  item.color = undefined;
  item.command = 'idleShutdown.show';

  if (state.phase === 'off') {
    item.text = `$(power) ${t('status.autoOff')}`;
  } else if (state.phase === 'armed') {
    if (state.items.length > 0) {
      item.text = `$(sync~spin) ${t('status.running', { count: state.items.length })}`;
    } else if (model.warning) {
      item.text = `$(warning) ${formatClock(Math.floor(state.quietSeconds))}`;
      item.backgroundColor = new vscode.ThemeColor('statusBarItem.errorBackground');
      item.color = new vscode.ThemeColor('statusBarItem.errorForeground');
    } else {
      item.text = `$(clock) ${formatClock(Math.floor(state.quietSeconds))}`;
    }
  } else {
    item.text = `$(power) ${t('status.shuttingDown')}`;
    item.backgroundColor = new vscode.ThemeColor('statusBarItem.errorBackground');
    item.color = new vscode.ThemeColor('statusBarItem.errorForeground');
  }

  item.tooltip = renderTooltip(model);
  item.show();
}

export function activate(context: vscode.ExtensionContext): void {
  setLocalization((key) => vscode.l10n.t(key), vscode.env.language);
  let settings = readSettings();
  let snapshotCache: { at: number; value: Snapshot } | undefined;
  const cacheMs = process.platform === 'win32' ? 3000 : 500;

  const storageDir = context.globalStorageUri.fsPath;
  const historyFile = path.join(storageDir, 'history.json');
  fs.mkdirSync(storageDir, { recursive: true });
  const history = new HistoryStore({
    read: () => {
      try {
        return JSON.parse(fs.readFileSync(historyFile, 'utf8'));
      } catch {
        return undefined;
      }
    },
    write: (entries) => {
      const temp = `${historyFile}.tmp`;
      fs.writeFileSync(temp, JSON.stringify(entries));
      fs.renameSync(temp, historyFile);
    },
    now: () => Date.now(),
  });

  let attempt: Attempt | null = null;
  const recordOutcome = (outcome: HistoryOutcome): void => {
    if (!attempt) {
      return;
    }
    const current = attempt;
    attempt = null;
    void history.add({
      id: history.nextId(),
      outcome,
      at: Date.now(),
      armedAt: current.armedAt,
    });
  };

  let workspaceChangedAt = 0;
  const noteWorkspaceChange = (uri?: vscode.Uri): void => {
    if (
      uri &&
      uri.scheme === 'file' &&
      isIgnoredWorkspacePath(uri.path, settings.ignoredWorkspaceFolders)
    ) {
      return;
    }
    workspaceChangedAt = Date.now();
  };
  const watcher = vscode.workspace.createFileSystemWatcher('**/*');
  context.subscriptions.push(
    watcher,
    watcher.onDidCreate((uri) => noteWorkspaceChange(uri)),
    watcher.onDidChange((uri) => noteWorkspaceChange(uri)),
    watcher.onDidDelete((uri) => noteWorkspaceChange(uri)),
    vscode.workspace.onDidChangeTextDocument((event) => {
      const scheme = event.document.uri.scheme;
      if (scheme === 'file' || scheme === 'untitled') {
        noteWorkspaceChange(event.document.uri);
      }
    }),
  );

  const takeSnapshot = async (): Promise<Snapshot> => {
    if (snapshotCache && Date.now() - snapshotCache.at < cacheMs) {
      return snapshotCache.value;
    }

    let sessions: ReturnType<typeof scanSessions> = [];
    try {
      sessions = scanSessions({
        copilotHome: settings.copilotHome || undefined,
        maxAgeSeconds: settings.maxSessionAgeHours * 3600,
      });
    } catch {
      sessions = [];
    }

    let transcripts: ReturnType<typeof scanTranscriptDirectories> = [];
    try {
      transcripts = scanTranscriptDirectories(settings.transcriptDirectories, {
        graceSeconds: settings.graceSeconds,
        platform: process.platform,
      });
    } catch {
      transcripts = [];
    }

    let processes: ProcessRow[] = [];
    if (settings.agentProcesses.some((pattern) => pattern.trim().length > 0)) {
      try {
        const rows = await listProcesses({ platform: process.platform });
        processes = watchedDescendants(rows, settings.agentProcesses, ancestorPids(rows, process.pid));
      } catch {
        processes = [];
      }
    }

    let workspace: { name: string; ageSeconds: number } | null = null;
    if (settings.watchWorkspaceChanges && workspaceChangedAt > 0) {
      const ageSeconds = (Date.now() - workspaceChangedAt) / 1000;
      if (ageSeconds <= settings.graceSeconds) {
        workspace = { name: vscode.workspace.name ?? t('activity.workspaceFallback'), ageSeconds };
      }
    }

    const value = buildSnapshot({ sessions, transcripts, processes, workspace });
    snapshotCache = { at: Date.now(), value };
    return value;
  };

  const status = vscode.window.createStatusBarItem('idleShutdown.status', vscode.StatusBarAlignment.Right, 100);
  status.name = 'Idle Shutdown';
  status.command = 'idleShutdown.show';
  context.subscriptions.push(status);

  const panel = new PanelView(
    context.extensionUri,
    {
      arm: () => void vscode.commands.executeCommand('idleShutdown.arm'),
      disarm: () => void vscode.commands.executeCommand('idleShutdown.disarm'),
      clearHistory: () => void vscode.commands.executeCommand('idleShutdown.clearHistory'),
    },
    () => history.list(),
    () => settings.openInNewWindow,
  );
  context.subscriptions.push(panel);

  let finalMinuteWarned = false;
  const showFinalMinuteWarning = (): void => {
    void vscode.window
      .showWarningMessage(t('warning.poweroffSoon'), { modal: true }, t('action.disarm'))
      .then((choice) => {
        if (choice) {
          void vscode.commands.executeCommand('idleShutdown.disarm');
        }
      });
  };
  const renderState = (state: MonitorState): void => {
    const model = buildStatusModel(state, history.list());
    updateStatusBar(status, state, model);
    if (model.warning) {
      if (!finalMinuteWarned) {
        finalMinuteWarned = true;
        showFinalMinuteWarning();
      }
    } else {
      finalMinuteWarned = false;
    }
    panel.update(state);
  };

  const monitor = new IdleMonitor(
    {
      now: () => Date.now(),
      snapshot: takeSnapshot,
      poweroff: async () => {
        const current = attempt;
        attempt = null;
        let entryId: string | null = null;
        // Record the attempt before running the command: a successful power-off
        // removes this process before any post-command code could run.
        if (current) {
          entryId = history.nextId();
          await history.add({
            id: entryId,
            outcome: 'shutdown',
            at: Date.now(),
            armedAt: current.armedAt,
          });
        }
        const result = await runPoweroff(process.platform);
        if (entryId && !result.ok) {
          await history.update(entryId, { outcome: 'failed', detail: result.detail });
        }
        return result;
      },
    },
    { quietSeconds: settings.quietSeconds },
    {
      onState: renderState,
      onDisarmed: () => {
        recordOutcome('cancelled');
      },
      onPoweroffFailed: (state) => {
        void vscode.window
          .showErrorMessage(
            t('error.poweroffFailed', { error: state.lastError ?? '' }).trim(),
            t('button.details'),
          )
          .then((choice) => {
            if (choice) {
              void vscode.commands.executeCommand('idleShutdown.show');
            }
          });
      },
    },
  );

  const openPanel = async (): Promise<void> => {
    await monitor.tick();
    panel.show(monitor.getState());
  };

  context.subscriptions.push(
    vscode.commands.registerCommand('idleShutdown.show', () => {
      void openPanel();
    }),
    vscode.commands.registerCommand('idleShutdown.arm', () => {
      snapshotCache = undefined;
      if (monitor.getState().phase === 'off') {
        attempt = { armedAt: Date.now() };
      }
      monitor.arm();
      void monitor.tick();
    }),
    vscode.commands.registerCommand('idleShutdown.disarm', () => {
      monitor.disarm();
    }),
    vscode.commands.registerCommand('idleShutdown.clearHistory', async () => {
      await history.clear();
      renderState(monitor.getState());
    }),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (!event.affectsConfiguration('idleShutdown')) {
        return;
      }
      settings = readSettings();
      monitor.setConfig({ quietSeconds: settings.quietSeconds });
      snapshotCache = undefined;
      renderState(monitor.getState());
      if (monitor.getState().phase !== 'off' || panel.isVisible()) {
        void monitor.tick();
      }
    }),
  );

  const timer = setInterval(() => {
    const state = monitor.getState();
    if (state.phase === 'off' && !panel.isVisible()) {
      return;
    }
    void monitor.tick();
  }, 1000);
  context.subscriptions.push({ dispose: () => clearInterval(timer) });

  renderState(monitor.getState());
  void monitor.tick();
}
