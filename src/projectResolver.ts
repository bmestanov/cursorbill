import * as path from 'path';
import * as fs from 'fs';
import * as vscode from 'vscode';

export const UNKNOWN_PROJECT = '__unknown__';
export const UNKNOWN_PROJECT_LABEL = 'Unknown Project';

/**
 * Returns a human-readable name for a workspace root path.
 * Priority:
 * 1. User-configured alias from cursorbill.projectAliases
 * 2. Git remote origin name (owner/repo)
 * 3. Directory basename
 */
export function resolveProjectName(
  workspaceRoot: string,
  aliases: Record<string, string>
): string {
  if (workspaceRoot === UNKNOWN_PROJECT) {
    return UNKNOWN_PROJECT_LABEL;
  }

  // 1. Check user aliases (exact match or normalized match)
  const normalized = normalizeKey(workspaceRoot);
  for (const [aliasKey, aliasName] of Object.entries(aliases)) {
    if (normalizeKey(aliasKey) === normalized) {
      return aliasName;
    }
  }

  // 2. Try git remote origin
  const gitRemote = tryGetGitRemoteName(workspaceRoot);
  if (gitRemote) {
    return gitRemote;
  }

  // 3. Fall back to directory basename
  return path.basename(workspaceRoot) || workspaceRoot;
}

function normalizeKey(key: string): string {
  return key.replace(/\\/g, '/').replace(/\/$/, '').toLowerCase();
}

function tryGetGitRemoteName(workspaceRoot: string): string | null {
  try {
    const gitConfigPath = path.join(workspaceRoot, '.git', 'config');
    if (!fs.existsSync(gitConfigPath)) {
      return null;
    }

    const configContent = fs.readFileSync(gitConfigPath, 'utf8');
    const remoteMatch = configContent.match(/\[remote "origin"\][^\[]*url\s*=\s*([^\n]+)/);
    if (!remoteMatch) {
      return null;
    }

    const url = remoteMatch[1].trim();
    return extractRepoName(url);
  } catch {
    return null;
  }
}

function extractRepoName(url: string): string | null {
  // HTTPS: https://github.com/owner/repo.git
  const httpsMatch = url.match(/github\.com[/:]([\w.-]+)\/([\w.-]+?)(?:\.git)?$/);
  if (httpsMatch) {
    return `${httpsMatch[1]}/${httpsMatch[2]}`;
  }

  // SSH: git@github.com:owner/repo.git
  const sshMatch = url.match(/git@[^:]+:([\w.-]+)\/([\w.-]+?)(?:\.git)?$/);
  if (sshMatch) {
    return `${sshMatch[1]}/${sshMatch[2]}`;
  }

  // Generic: extract last two path segments
  const parts = url.replace(/\.git$/, '').split(/[/:]/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[parts.length - 2]}/${parts[parts.length - 1]}`;
  }

  return null;
}

/**
 * Returns the current workspace root path(s) from VS Code.
 */
export function getCurrentWorkspaceRoots(): string[] {
  const folders = vscode.workspace.workspaceFolders;
  if (!folders || folders.length === 0) {
    return [];
  }
  return folders.map((f) => f.uri.fsPath);
}

/**
 * Returns unique project keys observed in the data, sorted by frequency.
 */
export function getAllProjectKeys(events: { workspace_roots: string[] }[]): string[] {
  const counts = new Map<string, number>();
  for (const event of events) {
    const roots = event.workspace_roots.length > 0 ? event.workspace_roots : [UNKNOWN_PROJECT];
    for (const root of roots) {
      counts.set(root, (counts.get(root) || 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([key]) => key);
}
