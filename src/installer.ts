import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

const CURSORBILL_DIR = path.join(os.homedir(), '.cursorbill');
const CURSOR_DIR = path.join(os.homedir(), '.cursor');
const HOOKS_JSON_PATH = path.join(CURSOR_DIR, 'hooks.json');
const HOOK_SCRIPT_DEST = path.join(CURSORBILL_DIR, 'hook.js');

const HOOK_EVENTS = [
  'sessionStart',
  'sessionEnd',
  'afterAgentResponse',
  'postToolUse',
  'preCompact',
  'afterTabFileEdit',
];

interface HooksJson {
  version: number;
  hooks: Record<string, HookEntry[]>;
}

interface HookEntry {
  command: string;
  [key: string]: unknown;
}

export async function setupHooks(extensionPath: string): Promise<void> {
  const hookScriptSource = path.join(extensionPath, 'hook', 'hook.js');

  // Verify the bundled hook script exists
  if (!fs.existsSync(hookScriptSource)) {
    vscode.window.showErrorMessage(
      'CursorBill: Could not find hook.js in the extension bundle. Please reinstall the extension.'
    );
    return;
  }

  try {
    // 1. Ensure ~/.cursorbill/ exists
    if (!fs.existsSync(CURSORBILL_DIR)) {
      fs.mkdirSync(CURSORBILL_DIR, { recursive: true });
    }

    // 2. Copy hook.js to ~/.cursorbill/hook.js
    fs.copyFileSync(hookScriptSource, HOOK_SCRIPT_DEST);

    // 3. Ensure ~/.cursor/ exists
    if (!fs.existsSync(CURSOR_DIR)) {
      fs.mkdirSync(CURSOR_DIR, { recursive: true });
    }

    // 4. Read or create hooks.json
    let hooksJson: HooksJson = { version: 1, hooks: {} };
    if (fs.existsSync(HOOKS_JSON_PATH)) {
      try {
        const existing = JSON.parse(fs.readFileSync(HOOKS_JSON_PATH, 'utf8'));
        if (existing && typeof existing === 'object') {
          hooksJson = existing;
        }
      } catch {
        // Backup the broken file and start fresh
        const backupPath = HOOKS_JSON_PATH + '.backup.' + Date.now();
        fs.copyFileSync(HOOKS_JSON_PATH, backupPath);
        vscode.window.showWarningMessage(
          `CursorBill: Existing hooks.json was invalid. Backed up to ${backupPath}.`
        );
      }
    }

    if (!hooksJson.hooks) {
      hooksJson.hooks = {};
    }

    // 5. Merge CursorBill hooks (add if not already present)
    let addedCount = 0;
    for (const eventName of HOOK_EVENTS) {
      if (!hooksJson.hooks[eventName]) {
        hooksJson.hooks[eventName] = [];
      }

      const hookCommand = `node "${HOOK_SCRIPT_DEST}"`;
      const alreadyPresent = hooksJson.hooks[eventName].some(
        (entry) => entry.command === hookCommand || entry.command.includes('cursorbill')
      );

      if (!alreadyPresent) {
        hooksJson.hooks[eventName].push({ command: hookCommand });
        addedCount++;
      }
    }

    // 6. Write updated hooks.json
    fs.writeFileSync(HOOKS_JSON_PATH, JSON.stringify(hooksJson, null, 2), 'utf8');

    const message = addedCount > 0
      ? `CursorBill: Hooks installed! Added ${addedCount} hook event(s) to ~/.cursor/hooks.json. Restart Cursor to activate.`
      : `CursorBill: Hooks already installed. Hook script updated at ${HOOK_SCRIPT_DEST}.`;

    const action = await vscode.window.showInformationMessage(
      message,
      'View hooks.json',
      'Open Dashboard'
    );

    if (action === 'View hooks.json') {
      const doc = await vscode.workspace.openTextDocument(
        vscode.Uri.file(HOOKS_JSON_PATH)
      );
      await vscode.window.showTextDocument(doc);
    } else if (action === 'Open Dashboard') {
      await vscode.commands.executeCommand('cursorbill.openDashboard');
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    vscode.window.showErrorMessage(`CursorBill: Setup failed — ${msg}`);
  }
}

export function isHooksInstalled(): boolean {
  if (!fs.existsSync(HOOKS_JSON_PATH)) return false;
  if (!fs.existsSync(HOOK_SCRIPT_DEST)) return false;

  try {
    const hooksJson = JSON.parse(fs.readFileSync(HOOKS_JSON_PATH, 'utf8')) as HooksJson;
    return HOOK_EVENTS.some((eventName) => {
      const entries = hooksJson.hooks?.[eventName] || [];
      return entries.some((e) => e.command.includes('cursorbill'));
    });
  } catch {
    return false;
  }
}
