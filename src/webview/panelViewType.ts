export const PANEL_VIEW_TYPE = 'idleShutdown.panel';

/**
 * VS Code reports a webview tab input with an internal prefix, for example
 * `mainThreadWebview-idleShutdown.panel`, so match the panel type as a suffix
 * as well as exactly (for older or plain view types).
 */
export function isPanelViewType(viewType: string | undefined): boolean {
  if (typeof viewType !== 'string') {
    return false;
  }
  return viewType === PANEL_VIEW_TYPE || viewType.endsWith(`-${PANEL_VIEW_TYPE}`);
}
