import * as vscode from 'vscode';
import * as fs from 'fs';
import {
  readEvents,
  resolveDataPath,
  filterByDateRange,
  getBillingPeriodRange,
  getCurrentMonthRange,
  getLast30DaysRange,
  getAllTimeRange,
  watchEvents,
  deleteProjectEvents,
} from './eventStore';
import {
  computeUsageSummary,
  DEFAULT_COST_RATES,
} from './costCalculator';
import { resolveProjectName, getCurrentWorkspaceRoots } from './projectResolver';
import { CursorBillStatusBar } from './statusBar';
import { CursorBillDashboard, DashboardPeriod } from './dashboard';
import { setupHooks, isHooksInstalled } from './installer';
import { exportCSV, exportJSON } from './exporter';
import { CostRates, DateRange, UsageSummary } from './types';

let statusBar: CursorBillStatusBar | undefined;
let activeDashboard: CursorBillDashboard | undefined;
let refreshTimer: ReturnType<typeof setInterval> | undefined;
let fileWatcher: fs.FSWatcher | null = null;
let currentPeriod: DashboardPeriod = 'month';
let lastSummary: UsageSummary | null = null;
let extensionContext: vscode.ExtensionContext | undefined;

export function activate(context: vscode.ExtensionContext): void {
  extensionContext = context;
  statusBar = new CursorBillStatusBar(context);

  // Refresh when window regains focus
  context.subscriptions.push(
    vscode.window.onDidChangeWindowState((state) => {
      if (state.focused) refresh();
    })
  );

  // Refresh when workspace changes
  context.subscriptions.push(
    vscode.workspace.onDidChangeWorkspaceFolders(() => refresh())
  );

  // Refresh when settings change
  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration('cursorbill')) {
        setupFileWatcher(context);
        refresh();
      }
    })
  );

  // Register commands
  context.subscriptions.push(
    vscode.commands.registerCommand('cursorbill.setupHooks', async () => {
      await setupHooks(context.extensionPath);
      refresh();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('cursorbill.openDashboard', () => {
      activeDashboard = CursorBillDashboard.open(
        context,
        {
          summary: lastSummary,
          period: currentPeriod,
          hooksInstalled: isHooksInstalled(),
        },
        (period) => {
          currentPeriod = period;
          refresh(true);
        }
      );
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('cursorbill.exportCSV', async () => {
      if (!lastSummary) {
        vscode.window.showWarningMessage('CursorBill: No data to export. Use Cursor AI first.');
        return;
      }
      await exportCSV(lastSummary);
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('cursorbill.exportJSON', async () => {
      if (!lastSummary) {
        vscode.window.showWarningMessage('CursorBill: No data to export. Use Cursor AI first.');
        return;
      }
      await exportJSON(lastSummary);
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('cursorbill.refresh', () => {
      refresh();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand(
      'cursorbill.deleteProject',
      async (projectKey: string, projectName?: string) => {
        if (!projectKey) {
          vscode.window.showWarningMessage('CursorBill: Missing project key.');
          return;
        }

        const label = projectName || projectKey;
        const confirmation = await vscode.window.showWarningMessage(
          `Delete all local CursorBill history for "${label}"? This removes matching events from ~/.cursorbill/events.jsonl and cannot be undone.`,
          { modal: true },
          'Delete Project',
          'Cancel'
        );

        if (confirmation !== 'Delete Project') {
          return;
        }

        const config = getConfig();
        const deletedCount = deleteProjectEvents(config.dataPath, projectKey);

        if (deletedCount === 0) {
          vscode.window.showInformationMessage(
            `CursorBill: No events found for ${label}.`
          );
          return;
        }

        vscode.window.showInformationMessage(
          `CursorBill: Deleted ${deletedCount} event(s) for ${label}.`
        );
        refresh(true);
      }
    )
  );

  // Warn if hooks not installed (once per session, on first activation)
  if (!isHooksInstalled()) {
    vscode.window.showInformationMessage(
      'CursorBill: Hooks are not installed. Run "CursorBill: Setup Hooks" to start tracking.',
      'Setup Hooks',
      'Later'
    ).then((action) => {
      if (action === 'Setup Hooks') {
        vscode.commands.executeCommand('cursorbill.setupHooks');
      }
    });
  }

  setupFileWatcher(context);
  setupRefreshTimer(context);
  refresh();
}

function getConfig() {
  const cfg = vscode.workspace.getConfiguration('cursorbill');
  return {
    dataPath: resolveDataPath(cfg.get<string>('dataPath')),
    refreshInterval: cfg.get<number>('refreshInterval') ?? 30,
    costRates: { ...DEFAULT_COST_RATES, ...cfg.get<CostRates>('costRates') },
    projectAliases: cfg.get<Record<string, string>>('projectAliases') ?? {},
    billingCycleDay: cfg.get<number>('billingCycleDay') ?? 1,
  };
}

function getDateRange(period: DashboardPeriod, allEvents: ReturnType<typeof readEvents>): DateRange {
  switch (period) {
    case 'billing': return getBillingPeriodRange(getConfig().billingCycleDay);
    case 'month': return getCurrentMonthRange();
    case '30days': return getLast30DaysRange();
    case 'alltime': return getAllTimeRange(allEvents);
  }
}

function refresh(updateDashboard = true): void {
  if (!statusBar) return;

  const config = getConfig();

  try {
    const allEvents = readEvents(config.dataPath);
    const range = getDateRange(currentPeriod, allEvents);
    const filtered = filterByDateRange(allEvents, range);

    const aliases = config.projectAliases;
    const summary = computeUsageSummary(
      filtered,
      range,
      config.costRates,
      (key) => resolveProjectName(key, aliases)
    );

    lastSummary = summary;

    // Determine current project for status bar highlight
    const currentRoots = getCurrentWorkspaceRoots();
    const currentProjectKey = currentRoots.length > 0 ? currentRoots[0] : null;

    statusBar.update(summary, currentProjectKey);

    if (updateDashboard && activeDashboard) {
      activeDashboard.setState({
        summary,
        period: currentPeriod,
        hooksInstalled: isHooksInstalled(),
      });
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    statusBar.setError(msg);
  }
}

function setupFileWatcher(context: vscode.ExtensionContext): void {
  if (fileWatcher) {
    fileWatcher.close();
    fileWatcher = null;
  }

  const { dataPath } = getConfig();
  fileWatcher = watchEvents(dataPath, () => refresh(true));

  if (fileWatcher) {
    context.subscriptions.push({ dispose: () => fileWatcher?.close() });
  }
}

function setupRefreshTimer(context: vscode.ExtensionContext): void {
  if (refreshTimer) {
    clearInterval(refreshTimer);
  }

  const { refreshInterval } = getConfig();
  refreshTimer = setInterval(() => refresh(false), refreshInterval * 1000);

  context.subscriptions.push({
    dispose: () => {
      if (refreshTimer) clearInterval(refreshTimer);
    },
  });
}

export function deactivate(): void {
  if (fileWatcher) {
    fileWatcher.close();
  }
  if (refreshTimer) {
    clearInterval(refreshTimer);
  }
}
