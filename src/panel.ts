import * as vscode from 'vscode';
import { MonitorState } from './core/monitor';
import { HistoryEntry } from './history';
import { buildStatusModel, StatusModel } from './viewModel';
import { renderPanelHtml } from './webview/html';
import { isPanelViewType, PANEL_VIEW_TYPE } from './webview/panelViewType';

export interface PanelActions {
  arm(): void;
  disarm(): void;
  clearHistory(): void;
}

const MOVE_TO_NEW_WINDOW = 'workbench.action.moveEditorToNewWindow';

export class PanelView implements vscode.Disposable {
  private panel: vscode.WebviewPanel | undefined;
  private disposables: vscode.Disposable[] = [];
  private lastModel: StatusModel | undefined;

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly actions: PanelActions,
    private readonly getHistory: () => HistoryEntry[],
    private readonly shouldPopOut: () => boolean,
  ) {}

  isVisible(): boolean {
    return this.panel?.visible === true;
  }

  show(state: MonitorState): void {
    this.lastModel = buildStatusModel(state, this.getHistory(), process.platform);
    if (this.panel) {
      this.panel.reveal();
      this.postModel();
      return;
    }

    const mediaRoot = vscode.Uri.joinPath(this.extensionUri, 'media');
    const panel = vscode.window.createWebviewPanel(
      PANEL_VIEW_TYPE,
      'Idle Shutdown',
      vscode.ViewColumn.Active,
      {
        enableScripts: true,
        localResourceRoots: [mediaRoot],
        retainContextWhenHidden: false,
      },
    );
    this.panel = panel;

    const webview = panel.webview;
    webview.html = renderPanelHtml(this.lastModel, {
      cspSource: webview.cspSource,
      scriptUri: webview.asWebviewUri(vscode.Uri.joinPath(mediaRoot, 'panel.js')).toString(),
      styleUri: webview.asWebviewUri(vscode.Uri.joinPath(mediaRoot, 'panel.css')).toString(),
      locale: vscode.env.language,
    });

    panel.onDidDispose(
      () => {
        if (this.panel === panel) {
          this.panel = undefined;
        }
      },
      null,
      this.disposables,
    );
    webview.onDidReceiveMessage(
      (message: unknown) => {
        if (!message || typeof message !== 'object') {
          return;
        }
        const type = (message as { type?: unknown }).type;
        if (type === 'ready') {
          this.postModel();
        } else if (type === 'arm') {
          this.actions.arm();
        } else if (type === 'disarm') {
          this.actions.disarm();
        } else if (type === 'clearHistory') {
          this.actions.clearHistory();
        }
      },
      null,
      this.disposables,
    );

    if (this.shouldPopOut()) {
      void this.moveToOwnWindow(panel);
    }
  }

  update(state: MonitorState): void {
    if (!this.panel) {
      return;
    }
    this.lastModel = buildStatusModel(state, this.getHistory(), process.platform);
    this.postModel();
  }

  dispose(): void {
    this.panel?.dispose();
    this.panel = undefined;
    for (const disposable of this.disposables.splice(0)) {
      disposable.dispose();
    }
  }

  private postModel(): void {
    if (this.panel && this.lastModel) {
      void this.panel.webview.postMessage({ type: 'state', model: this.lastModel });
    }
  }

  /**
   * Moves the panel into its own window. Waits until the panel is the active
   * editor so the command can only ever move this webview, never the user's
   * previously focused file.
   */
  private async moveToOwnWindow(panel: vscode.WebviewPanel): Promise<void> {
    try {
      let active = false;
      const deadline = Date.now() + 3000;
      while (Date.now() < deadline) {
        if (this.panel !== panel) {
          return;
        }
        const tab = vscode.window.tabGroups.activeTabGroup.activeTab;
        const viewType = tab && tab.input ? (tab.input as { viewType?: string }).viewType : undefined;
        if (isPanelViewType(viewType)) {
          active = true;
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      if (!active || this.panel !== panel) {
        return;
      }
      await vscode.commands.executeCommand(MOVE_TO_NEW_WINDOW);
    } catch {
      // If pop-out windows are unavailable the panel stays in the editor area.
    }
  }
}
