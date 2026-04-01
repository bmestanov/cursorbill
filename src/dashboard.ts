import * as vscode from 'vscode';
import * as path from 'path';
import { UsageSummary, DateRange } from './types';
import { formatCost, formatTokens } from './costCalculator';
import { exportCSV, exportJSON } from './exporter';

export type DashboardPeriod = 'billing' | 'month' | '30days' | 'alltime';

export interface DashboardState {
  summary: UsageSummary | null;
  period: DashboardPeriod;
  hooksInstalled: boolean;
}

export class CursorBillDashboard {
  private static readonly VIEW_TYPE = 'cursorbillDashboard';
  private static instance: CursorBillDashboard | undefined;

  private panel: vscode.WebviewPanel;
  private state: DashboardState;
  private onPeriodChange: (period: DashboardPeriod) => void;

  private constructor(
    panel: vscode.WebviewPanel,
    initialState: DashboardState,
    onPeriodChange: (period: DashboardPeriod) => void
  ) {
    this.panel = panel;
    this.state = initialState;
    this.onPeriodChange = onPeriodChange;

    this.panel.webview.onDidReceiveMessage((msg) => this.handleMessage(msg));
    this.panel.onDidDispose(() => {
      CursorBillDashboard.instance = undefined;
    });

    this.render();
  }

  static open(
    context: vscode.ExtensionContext,
    initialState: DashboardState,
    onPeriodChange: (period: DashboardPeriod) => void
  ): CursorBillDashboard {
    if (CursorBillDashboard.instance) {
      CursorBillDashboard.instance.panel.reveal();
      CursorBillDashboard.instance.setState(initialState);
      return CursorBillDashboard.instance;
    }

    const panel = vscode.window.createWebviewPanel(
      CursorBillDashboard.VIEW_TYPE,
      'CursorBill Dashboard',
      vscode.ViewColumn.One,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [vscode.Uri.file(path.join(context.extensionPath, 'media'))],
      }
    );

    CursorBillDashboard.instance = new CursorBillDashboard(panel, initialState, onPeriodChange);
    return CursorBillDashboard.instance;
  }

  setState(state: DashboardState): void {
    this.state = state;
    this.render();
  }

  private handleMessage(msg: { command: string; [key: string]: unknown }): void {
    switch (msg.command) {
      case 'setPeriod':
        this.onPeriodChange(msg.period as DashboardPeriod);
        break;
      case 'exportCSV':
        if (this.state.summary) exportCSV(this.state.summary);
        break;
      case 'exportJSON':
        if (this.state.summary) exportJSON(this.state.summary);
        break;
      case 'setupHooks':
        vscode.commands.executeCommand('cursorbill.setupHooks');
        break;
      case 'refresh':
        vscode.commands.executeCommand('cursorbill.refresh');
        break;
      case 'deleteProject':
        vscode.commands.executeCommand(
          'cursorbill.deleteProject',
          msg.projectKey as string,
          msg.projectName as string | undefined
        );
        break;
    }
  }

  private render(): void {
    this.panel.webview.html = buildHtml(this.state);
  }

  dispose(): void {
    this.panel.dispose();
  }
}

function buildHtml(state: DashboardState): string {
  const { summary, period, hooksInstalled } = state;

  const nonce = Math.random().toString(36).slice(2);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';">
  <title>CursorBill Dashboard</title>
  <style nonce="${nonce}">
    :root {
      --spacing-xs: 4px;
      --spacing-sm: 8px;
      --spacing-md: 16px;
      --spacing-lg: 24px;
      --spacing-xl: 32px;
      --border-radius: 6px;
    }

    * { box-sizing: border-box; margin: 0; padding: 0; }

    body {
      font-family: var(--vscode-font-family);
      font-size: var(--vscode-font-size);
      color: var(--vscode-foreground);
      background: var(--vscode-editor-background);
      padding: var(--spacing-lg);
      line-height: 1.5;
    }

    h1 { font-size: 1.4em; font-weight: 600; margin-bottom: var(--spacing-md); }
    h2 { font-size: 1.1em; font-weight: 600; margin-bottom: var(--spacing-sm); }
    h3 { font-size: 0.95em; font-weight: 600; margin-bottom: var(--spacing-xs); }

    .header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: var(--spacing-lg);
      flex-wrap: wrap;
      gap: var(--spacing-sm);
    }

    .header-title { display: flex; align-items: center; gap: var(--spacing-sm); }
    .header-title h1 { margin: 0; }

    .period-label {
      font-size: 0.85em;
      color: var(--vscode-descriptionForeground);
      margin-top: 2px;
    }

    .btn {
      background: var(--vscode-button-background);
      color: var(--vscode-button-foreground);
      border: none;
      padding: 5px 12px;
      border-radius: var(--border-radius);
      cursor: pointer;
      font-size: 0.85em;
      font-family: inherit;
    }
    .btn:hover { background: var(--vscode-button-hoverBackground); }
    .btn-secondary {
      background: var(--vscode-button-secondaryBackground);
      color: var(--vscode-button-secondaryForeground);
    }
    .btn-secondary:hover { background: var(--vscode-button-secondaryHoverBackground); }

    .btn-group { display: flex; gap: var(--spacing-xs); flex-wrap: wrap; }

    .period-tabs {
      display: flex;
      gap: 2px;
      background: var(--vscode-tab-inactiveBackground);
      padding: 2px;
      border-radius: var(--border-radius);
    }
    .period-tab {
      background: transparent;
      border: none;
      color: var(--vscode-tab-inactiveForeground);
      padding: 4px 10px;
      border-radius: 4px;
      cursor: pointer;
      font-size: 0.85em;
      font-family: inherit;
    }
    .period-tab.active {
      background: var(--vscode-tab-activeBackground);
      color: var(--vscode-tab-activeForeground);
    }
    .period-tab:hover:not(.active) {
      background: var(--vscode-tab-hoverBackground);
    }

    .summary-cards {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: var(--spacing-md);
      margin-bottom: var(--spacing-xl);
    }

    .card {
      background: var(--vscode-editor-inactiveSelectionBackground);
      border: 1px solid var(--vscode-panel-border);
      border-radius: var(--border-radius);
      padding: var(--spacing-md);
    }

    .card-label {
      font-size: 0.78em;
      color: var(--vscode-descriptionForeground);
      text-transform: uppercase;
      letter-spacing: 0.05em;
      margin-bottom: var(--spacing-xs);
    }

    .card-value {
      font-size: 1.6em;
      font-weight: 700;
      color: var(--vscode-foreground);
    }

    .card-sub {
      font-size: 0.8em;
      color: var(--vscode-descriptionForeground);
      margin-top: 2px;
    }

    .projects-section { margin-bottom: var(--spacing-xl); }

    .project-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 0.9em;
    }

    .project-table th {
      text-align: left;
      padding: var(--spacing-sm) var(--spacing-md);
      border-bottom: 2px solid var(--vscode-panel-border);
      color: var(--vscode-descriptionForeground);
      font-weight: 600;
      font-size: 0.8em;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }

    .project-table td {
      padding: var(--spacing-sm) var(--spacing-md);
      border-bottom: 1px solid var(--vscode-panel-border);
      vertical-align: middle;
    }

    .project-table tr:hover td {
      background: var(--vscode-list-hoverBackground);
    }

    .project-name { font-weight: 500; }
    .project-path {
      font-size: 0.78em;
      color: var(--vscode-descriptionForeground);
      margin-top: 2px;
      font-family: var(--vscode-editor-font-family, monospace);
    }

    .cost-cell { font-weight: 700; text-align: right; }

    .bar-container {
      width: 100%;
      background: var(--vscode-progressBar-background);
      border-radius: 3px;
      height: 6px;
      overflow: hidden;
      margin-top: 4px;
    }
    .bar-fill {
      height: 100%;
      border-radius: 3px;
      background: var(--vscode-progressBar-background);
      transition: width 0.3s ease;
    }
    .bar-fill.high   { background: var(--vscode-charts-red,    #f14c4c); }
    .bar-fill.medium { background: var(--vscode-charts-yellow, #cca700); }
    .bar-fill.low    { background: var(--vscode-charts-green,  #73c991); }

    .badge {
      display: inline-block;
      padding: 1px 7px;
      border-radius: 10px;
      font-size: 0.75em;
      background: var(--vscode-badge-background);
      color: var(--vscode-badge-foreground);
    }

    .setup-banner {
      background: var(--vscode-inputValidation-warningBackground);
      border: 1px solid var(--vscode-inputValidation-warningBorder);
      border-radius: var(--border-radius);
      padding: var(--spacing-md);
      margin-bottom: var(--spacing-xl);
    }

    .setup-banner h2 { margin-bottom: var(--spacing-sm); }
    .setup-banner p { margin-bottom: var(--spacing-md); color: var(--vscode-foreground); }

    .empty-state {
      text-align: center;
      padding: var(--spacing-xl);
      color: var(--vscode-descriptionForeground);
    }

    .empty-state p { margin-bottom: var(--spacing-md); }

    .model-tags { display: flex; flex-wrap: wrap; gap: 4px; }

    .section-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: var(--spacing-sm);
    }

    .pct-text {
      font-size: 0.85em;
      color: var(--vscode-descriptionForeground);
      text-align: right;
    }

    .num-cell { text-align: right; }
    .token-cell { text-align: right; font-size: 0.85em; }
    .actions-cell { text-align: right; white-space: nowrap; }
    .btn-danger {
      background: transparent;
      color: var(--vscode-errorForeground);
      border: 1px solid var(--vscode-errorForeground);
      padding: 4px 8px;
    }
    .btn-danger:hover {
      background: var(--vscode-list-hoverBackground);
    }

    .footer {
      margin-top: var(--spacing-xl);
      font-size: 0.78em;
      color: var(--vscode-descriptionForeground);
      display: flex;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: var(--spacing-xs);
    }

    .disclaimer {
      background: var(--vscode-textBlockQuote-background);
      border-left: 3px solid var(--vscode-textBlockQuote-border);
      padding: var(--spacing-sm) var(--spacing-md);
      margin-bottom: var(--spacing-xl);
      border-radius: 0 var(--border-radius) var(--border-radius) 0;
      font-size: 0.85em;
      color: var(--vscode-descriptionForeground);
    }
  </style>
</head>
<body>
  <div class="header">
    <div class="header-title">
      <div>
        <h1>💳 CursorBill</h1>
        <div class="period-label">${summary ? getPeriodLabel(summary) : 'No data'}</div>
      </div>
    </div>
    <div class="btn-group">
      <button class="btn btn-secondary" data-action="refresh">⟳ Refresh</button>
      ${summary && summary.projects.length > 0 ? `
      <button class="btn btn-secondary" data-action="exportCSV">⬇ CSV</button>
      <button class="btn btn-secondary" data-action="exportJSON">⬇ JSON</button>
      ` : ''}
    </div>
  </div>

  <div class="period-tabs">
    ${buildPeriodTabs(period)}
  </div>

  ${!hooksInstalled ? buildSetupBanner() : ''}

  ${summary && summary.projects.length > 0 ? buildContent(summary) : buildEmptyState(hooksInstalled)}

  <div class="footer">
    <span>CursorBill v0.1.0 — estimates only, actual Cursor billing may differ</span>
    ${summary ? `<span>Generated ${new Date(summary.generatedAt).toLocaleString()}</span>` : ''}
  </div>

  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();

    document.addEventListener('click', function(e) {
      const btn = e.target.closest('[data-action],[data-period]');
      if (!btn) return;

      const action = btn.getAttribute('data-action');
      const period = btn.getAttribute('data-period');

      if (period) {
        vscode.postMessage({ command: 'setPeriod', period: period });
        return;
      }

      switch (action) {
        case 'exportCSV':   vscode.postMessage({ command: 'exportCSV' });   break;
        case 'exportJSON':  vscode.postMessage({ command: 'exportJSON' });  break;
        case 'setupHooks':  vscode.postMessage({ command: 'setupHooks' });  break;
        case 'refresh':     vscode.postMessage({ command: 'refresh' });     break;
        case 'deleteProject': {
          const projectKey = btn.getAttribute('data-project-key');
          const projectName = btn.getAttribute('data-project-name') || projectKey;
          if (!projectKey) break;
          vscode.postMessage({
            command: 'deleteProject',
            projectKey: projectKey,
            projectName: projectName,
          });
          break;
        }
      }
    });
  </script>
</body>
</html>`;
}

function buildPeriodTabs(active: DashboardPeriod): string {
  const tabs: Array<[DashboardPeriod, string]> = [
    ['billing', 'Billing Period'],
    ['month', 'This Month'],
    ['30days', 'Last 30 Days'],
    ['alltime', 'All Time'],
  ];
  return tabs.map(([id, label]) =>
    `<button class="period-tab ${active === id ? 'active' : ''}" data-period="${id}">${label}</button>`
  ).join('');
}

function buildSetupBanner(): string {
  return `
  <div class="setup-banner">
    <h2>⚠ Hooks not installed</h2>
    <p>CursorBill tracks your AI usage by intercepting Cursor's hook events. Install the hooks to start capturing data.</p>
    <button class="btn" data-action="setupHooks">Setup Hooks Now</button>
  </div>`;
}

function buildEmptyState(hooksInstalled: boolean): string {
  if (hooksInstalled) {
    return `
    <div class="empty-state">
      <p>No usage data found for this period.</p>
      <p>Start using Cursor AI and data will appear here automatically.</p>
      <button class="btn btn-secondary" data-action="refresh">Refresh</button>
    </div>`;
  }
  return `
  <div class="empty-state">
    <p>No usage data yet.</p>
    <button class="btn" data-action="setupHooks">Install Hooks to Start Tracking</button>
  </div>`;
}

function buildContent(summary: UsageSummary): string {
  return `
  <div class="disclaimer">
    Cost estimates are based on token length approximations (1 token ≈ 4 characters) and Cursor's published pricing.
    Actual charges from Cursor may differ — use these as a guide for allocating costs across projects.
  </div>

  ${buildSummaryCards(summary)}
  ${buildProjectTable(summary)}
  `;
}

function buildSummaryCards(summary: UsageSummary): string {
  const totalTokens = summary.projects.reduce(
    (s, p) => s + p.estimatedInputTokens + p.estimatedOutputTokens, 0
  );
  const totalSessions = summary.projects.reduce((s, p) => s + p.sessions, 0);
  const totalResponses = summary.projects.reduce((s, p) => s + p.agentResponses, 0);
  const totalTabEdits = summary.projects.reduce((s, p) => s + p.tabEdits, 0);

  return `
  <div class="summary-cards">
    <div class="card">
      <div class="card-label">Total Cost</div>
      <div class="card-value">${formatCost(summary.totalCostUsd)}</div>
      <div class="card-sub">estimated</div>
    </div>
    <div class="card">
      <div class="card-label">Projects</div>
      <div class="card-value">${summary.projects.length}</div>
      <div class="card-sub">active</div>
    </div>
    <div class="card">
      <div class="card-label">Sessions</div>
      <div class="card-value">${totalSessions}</div>
      <div class="card-sub">AI conversations</div>
    </div>
    <div class="card">
      <div class="card-label">Agent Responses</div>
      <div class="card-value">${totalResponses}</div>
      <div class="card-sub">messages</div>
    </div>
    <div class="card">
      <div class="card-label">Tab Edits</div>
      <div class="card-value">${totalTabEdits}</div>
      <div class="card-sub">accepted</div>
    </div>
    <div class="card">
      <div class="card-label">Est. Tokens</div>
      <div class="card-value">${formatTokens(totalTokens)}</div>
      <div class="card-sub">in + out</div>
    </div>
  </div>`;
}

function buildProjectTable(summary: UsageSummary): string {
  if (summary.projects.length === 0) return '';

  const rows = summary.projects.map((p) => {
    const pct = summary.totalCostUsd > 0
      ? (p.estimatedCostUsd / summary.totalCostUsd) * 100
      : 0;
    const barClass = pct > 50 ? 'high' : pct > 25 ? 'medium' : 'low';
    const totalTokens = p.estimatedInputTokens + p.estimatedOutputTokens;
    const usedModels = getUsedModels(p.models);
    const showPath = p.projectKey !== p.projectName && p.projectKey !== '__unknown__';
    const canDelete = p.projectKey !== '__unknown__';

    return `<tr>
      <td>
        <div class="project-name">${escHtml(p.projectName)}</div>
        ${showPath ? `<div class="project-path">${escHtml(p.projectKey)}</div>` : ''}
      </td>
      <td class="cost-cell">
        ${formatCost(p.estimatedCostUsd)}
        <div class="bar-container">
          <div class="bar-fill ${barClass}" style="width: ${pct.toFixed(1)}%"></div>
        </div>
      </td>
      <td class="pct-text">${pct.toFixed(1)}%</td>
      <td class="num-cell">${p.sessions}</td>
      <td class="num-cell">${p.agentResponses}</td>
      <td class="num-cell">${p.tabEdits}</td>
      <td class="token-cell">${formatTokens(totalTokens)}</td>
      <td>${usedModels.length > 0 ? `<div class="model-tags">${usedModels.map((model) => `<span class="badge">${escHtml(model)}</span>`).join('')}</div>` : ''}</td>
      <td class="actions-cell">${canDelete ? `<button class="btn btn-danger" data-action="deleteProject" data-project-key="${escHtml(p.projectKey)}" data-project-name="${escHtml(p.projectName)}">Delete</button>` : ''}</td>
    </tr>`;
  }).join('');

  return `
  <div class="projects-section">
    <div class="section-header">
      <h2>By Project</h2>
    </div>
    <table class="project-table">
      <thead>
        <tr>
          <th>Project</th>
          <th style="text-align:right">Est. Cost</th>
          <th style="text-align:right">Share</th>
          <th style="text-align:right">Sessions</th>
          <th style="text-align:right">Responses</th>
          <th style="text-align:right">Tab Edits</th>
          <th style="text-align:right">Tokens</th>
          <th>Models</th>
          <th style="text-align:right">Actions</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  </div>`;
}

function getUsedModels(models: Record<string, number>): string[] {
  return Object.entries(models)
    .sort((a, b) => b[1] - a[1])
    .map(([model]) => model);
}

function getPeriodLabel(summary: UsageSummary): string {
  if (!summary.period) return '';
  const f = new Date(summary.period.from);
  const t = new Date(summary.period.to);
  const opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' };
  return `${f.toLocaleDateString('en-US', opts)} – ${t.toLocaleDateString('en-US', { ...opts, year: 'numeric' })}`;
}

function escHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
