import * as vscode from 'vscode';
import * as path from 'path';
import { UsageSummary, ProjectUsage } from './types';
import { formatCost, formatTokens } from './costCalculator';

export async function exportCSV(summary: UsageSummary): Promise<void> {
  const defaultName = `cursorbill-${formatDateForFilename(new Date())}.csv`;
  const saveUri = await vscode.window.showSaveDialog({
    defaultUri: vscode.Uri.file(path.join(getDownloadsDir(), defaultName)),
    filters: { 'CSV Files': ['csv'], 'All Files': ['*'] },
    title: 'Export CursorBill Report (CSV)',
  });

  if (!saveUri) return;

  const csv = buildCSV(summary);
  await vscode.workspace.fs.writeFile(saveUri, Buffer.from(csv, 'utf8'));
  vscode.window.showInformationMessage(`CursorBill: CSV exported to ${saveUri.fsPath}`);
}

export async function exportJSON(summary: UsageSummary): Promise<void> {
  const defaultName = `cursorbill-${formatDateForFilename(new Date())}.json`;
  const saveUri = await vscode.window.showSaveDialog({
    defaultUri: vscode.Uri.file(path.join(getDownloadsDir(), defaultName)),
    filters: { 'JSON Files': ['json'], 'All Files': ['*'] },
    title: 'Export CursorBill Report (JSON)',
  });

  if (!saveUri) return;

  const json = JSON.stringify(summary, null, 2);
  await vscode.workspace.fs.writeFile(saveUri, Buffer.from(json, 'utf8'));
  vscode.window.showInformationMessage(`CursorBill: JSON exported to ${saveUri.fsPath}`);
}

function buildCSV(summary: UsageSummary): string {
  const lines: string[] = [];

  // Header
  lines.push('CursorBill - AI Cost Report by Project');
  lines.push(`Period,${formatISODate(summary.period.from)} to ${formatISODate(summary.period.to)}`);
  lines.push(`Generated,${formatISODate(summary.generatedAt)}`);
  lines.push(`Total Cost (USD),${summary.totalCostUsd.toFixed(4)}`);
  lines.push('');

  // Project table header
  lines.push([
    'Project',
    'Path / Key',
    'Est. Cost (USD)',
    'Est. Cost (formatted)',
    'Sessions',
    'Agent Responses',
    'Tool Calls',
    'Tab Edits',
    'Est. Input Tokens',
    'Est. Output Tokens',
    'Est. Total Tokens',
    'Primary Model',
    'First Activity',
    'Last Activity',
  ].map(csvEscape).join(','));

  for (const p of summary.projects) {
    const totalTokens = p.estimatedInputTokens + p.estimatedOutputTokens;
    const topModel = getTopModel(p.models);
    lines.push([
      p.projectName,
      p.projectKey,
      p.estimatedCostUsd.toFixed(4),
      formatCost(p.estimatedCostUsd),
      String(p.sessions),
      String(p.agentResponses),
      String(p.toolCalls),
      String(p.tabEdits),
      String(p.estimatedInputTokens),
      String(p.estimatedOutputTokens),
      String(totalTokens),
      topModel || '',
      formatISODate(p.firstActivity),
      formatISODate(p.lastActivity),
    ].map(csvEscape).join(','));
  }

  lines.push('');
  lines.push('Model Breakdown by Project');
  lines.push('');
  lines.push(['Project', 'Model', 'Request Count'].map(csvEscape).join(','));

  for (const p of summary.projects) {
    const sortedModels = Object.entries(p.models).sort((a, b) => b[1] - a[1]);
    for (const [model, count] of sortedModels) {
      lines.push([p.projectName, model, String(count)].map(csvEscape).join(','));
    }
  }

  return lines.join('\r\n');
}

function csvEscape(value: string): string {
  if (value.includes(',') || value.includes('"') || value.includes('\n')) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function getTopModel(models: Record<string, number>): string | null {
  const entries = Object.entries(models);
  if (entries.length === 0) return null;
  return entries.sort((a, b) => b[1] - a[1])[0][0];
}

function formatDateForFilename(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function formatISODate(isoString: string): string {
  if (!isoString) return '';
  try {
    return new Date(isoString).toLocaleString('en-US', {
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', timeZoneName: 'short',
    });
  } catch {
    return isoString;
  }
}

function getDownloadsDir(): string {
  const os = require('os');
  return path.join(os.homedir(), 'Downloads');
}
