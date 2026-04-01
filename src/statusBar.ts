import * as vscode from 'vscode';
import { ProjectUsage, UsageSummary } from './types';
import { formatCost, formatTokens } from './costCalculator';

export class CursorBillStatusBar {
  private item: vscode.StatusBarItem;

  constructor(context: vscode.ExtensionContext) {
    this.item = vscode.window.createStatusBarItem(
      vscode.StatusBarAlignment.Right,
      99
    );
    this.item.command = 'cursorbill.openDashboard';
    this.item.name = 'CursorBill';
    this.item.show();
    context.subscriptions.push(this.item);
    this.setLoading();
  }

  setLoading(): void {
    this.item.text = '$(sync~spin) CursorBill';
    this.item.tooltip = 'CursorBill: Loading usage data...';
    this.item.color = undefined;
  }

  setNoData(): void {
    this.item.text = '$(credit-card) CursorBill';
    const tooltip = new vscode.MarkdownString();
    tooltip.isTrusted = true;
    tooltip.appendMarkdown('**CursorBill** — No data yet\n\n');
    tooltip.appendMarkdown('Run **CursorBill: Setup Hooks** to start tracking.');
    this.item.tooltip = tooltip;
    this.item.color = undefined;
  }

  setError(message: string): void {
    this.item.text = '$(warning) CursorBill';
    this.item.tooltip = `CursorBill error: ${message}`;
    this.item.color = undefined;
  }

  update(summary: UsageSummary, currentProjectKey: string | null): void {
    if (summary.projects.length === 0) {
      this.setNoData();
      return;
    }

    const currentProject = currentProjectKey
      ? summary.projects.find((p) => p.projectKey === currentProjectKey)
      : null;

    const displayProject = currentProject || summary.projects[0];
    const costText = formatCost(displayProject.estimatedCostUsd);
    const monthLabel = formatMonthYear(summary.period.from);

    this.item.text = `$(credit-card) Project Cost (${monthLabel}): ${costText}`;
    this.item.color = undefined;
    this.item.tooltip = buildTooltip(summary, currentProject, displayProject);
  }

  dispose(): void {
    this.item.dispose();
  }
}

function buildTooltip(
  summary: UsageSummary,
  currentProject: ProjectUsage | null | undefined,
  displayProject: ProjectUsage
): vscode.MarkdownString {
  const md = new vscode.MarkdownString();
  md.isTrusted = true;
  md.supportHtml = true;

  md.appendMarkdown(`## CursorBill — ${summary.period ? formatPeriodLabel(summary.period.from, summary.period.to) : ''}\n\n`);

  md.appendMarkdown(`**Total this period: ${formatCost(summary.totalCostUsd)}**\n\n`);
  md.appendMarkdown(`---\n\n`);
  md.appendMarkdown(`### By Project\n\n`);

  const topProjects = summary.projects.slice(0, 8);
  for (const p of topProjects) {
    const isCurrent = p.projectKey === (currentProject?.projectKey);
    const marker = isCurrent ? '▶ ' : '  ';
    const pct = summary.totalCostUsd > 0
      ? ` (${Math.round((p.estimatedCostUsd / summary.totalCostUsd) * 100)}%)`
      : '';
    md.appendMarkdown(
      `${marker}**${truncate(p.projectName, 30)}**: ${formatCost(p.estimatedCostUsd)}${pct}  \n`
    );
  }

  if (summary.projects.length > 8) {
    md.appendMarkdown(`\n_...and ${summary.projects.length - 8} more_\n`);
  }

  md.appendMarkdown(`\n---\n\n`);
  md.appendMarkdown(`**${truncate(displayProject.projectName, 30)}** details:\n\n`);
  md.appendMarkdown(`- Sessions: ${displayProject.sessions}\n`);
  md.appendMarkdown(`- Agent responses: ${displayProject.agentResponses}\n`);
  md.appendMarkdown(`- Tool calls: ${displayProject.toolCalls}\n`);
  md.appendMarkdown(`- Tab edits: ${displayProject.tabEdits}\n`);
  md.appendMarkdown(`- Est. tokens: ${formatTokens(displayProject.estimatedInputTokens + displayProject.estimatedOutputTokens)}\n`);

  const topModel = getTopModel(displayProject.models);
  if (topModel) {
    md.appendMarkdown(`- Primary model: \`${topModel}\`\n`);
  }

  md.appendMarkdown(`\n_Click to open dashboard_`);

  return md;
}

function getTopModel(models: Record<string, number>): string | null {
  const entries = Object.entries(models);
  if (entries.length === 0) return null;
  return entries.sort((a, b) => b[1] - a[1])[0][0];
}

function truncate(str: string, maxLen: number): string {
  if (str.length <= maxLen) return str;
  return str.slice(0, maxLen - 1) + '…';
}

function formatPeriodLabel(from: string, to: string): string {
  const f = new Date(from);
  const t = new Date(to);
  const opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' };
  return `${f.toLocaleDateString('en-US', opts)} – ${t.toLocaleDateString('en-US', { ...opts, year: 'numeric' })}`;
}

function formatMonthYear(isoDate: string): string {
  return new Date(isoDate).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });
}
