#!/usr/bin/env node
/**
 * CursorBill Hook Script
 *
 * Installed globally at ~/.cursorbill/hook.js
 * Referenced in ~/.cursor/hooks.json for all relevant hook events.
 *
 * Reads JSON from stdin, appends a structured event to ~/.cursorbill/events.jsonl
 * Exits 0 always (non-blocking, fail-open).
 */

'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');

const DATA_DIR = path.join(os.homedir(), '.cursorbill');
const EVENTS_FILE = path.join(DATA_DIR, 'events.jsonl');

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function readStdin() {
  return new Promise((resolve) => {
    let data = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => { data += chunk; });
    process.stdin.on('end', () => resolve(data));
    process.stdin.on('error', () => resolve(''));
    // Timeout: if stdin doesn't close in 5s, resolve with what we have
    setTimeout(() => resolve(data), 5000);
  });
}

function estimateTokens(text) {
  if (!text || typeof text !== 'string') return 0;
  // ~4 chars per token is a common approximation
  return Math.ceil(text.length / 4);
}

function getWorkspaceRoots(input) {
  if (Array.isArray(input.workspace_roots) && input.workspace_roots.length > 0) {
    return input.workspace_roots;
  }

  if (process.env.CURSOR_PROJECT_DIR) {
    return [process.env.CURSOR_PROJECT_DIR];
  }

  return [];
}

function buildEvent(hookName, input) {
  const base = {
    event: hookName,
    timestamp: new Date().toISOString(),
    model: input.model || 'unknown',
    conversation_id: input.conversation_id || null,
    generation_id: input.generation_id || null,
    workspace_roots: getWorkspaceRoots(input),
    cursor_version: input.cursor_version || null,
  };

  switch (hookName) {
    case 'sessionStart':
      return {
        ...base,
        session_id: input.session_id || null,
        composer_mode: input.composer_mode || null,
        is_background_agent: input.is_background_agent || false,
      };

    case 'sessionEnd':
      return {
        ...base,
        session_id: input.session_id || null,
        reason: input.reason || null,
        duration_ms: input.duration_ms || 0,
        final_status: input.final_status || null,
      };

    case 'afterAgentResponse': {
      const responseText = input.text || '';
      return {
        ...base,
        estimated_output_tokens: estimateTokens(responseText),
        response_chars: responseText.length,
      };
    }

    case 'postToolUse': {
      const toolInput = typeof input.tool_input === 'object'
        ? JSON.stringify(input.tool_input)
        : String(input.tool_input || '');
      const toolOutput = typeof input.tool_output === 'string'
        ? input.tool_output
        : JSON.stringify(input.tool_output || '');
      return {
        ...base,
        tool_name: input.tool_name || null,
        tool_use_id: input.tool_use_id || null,
        duration_ms: input.duration || 0,
        estimated_input_tokens: estimateTokens(toolInput),
        estimated_output_tokens: estimateTokens(toolOutput),
      };
    }

    case 'preCompact':
      return {
        ...base,
        trigger: input.trigger || 'auto',
        context_tokens: input.context_tokens || 0,
        context_window_size: input.context_window_size || 0,
        context_usage_percent: input.context_usage_percent || 0,
        message_count: input.message_count || 0,
      };

    case 'afterTabFileEdit': {
      const oldStr = input.edits ? input.edits.map((e) => e.old_string || '').join('') : '';
      const newStr = input.edits ? input.edits.map((e) => e.new_string || '').join('') : '';
      return {
        ...base,
        file_path: input.file_path || null,
        edit_count: input.edits ? input.edits.length : 0,
        chars_removed: oldStr.length,
        chars_added: newStr.length,
        estimated_tokens: estimateTokens(newStr),
      };
    }

    default:
      return base;
  }
}

async function main() {
  try {
    ensureDataDir();
    const raw = await readStdin();

    let input = {};
    if (raw.trim()) {
      try {
        input = JSON.parse(raw);
      } catch {
        // malformed JSON -- still record with what we have from env
      }
    }

    const hookName = input.hook_event_name
      || process.env.CURSOR_HOOK_EVENT
      || 'unknown';

    const event = buildEvent(hookName, input);
    const line = JSON.stringify(event) + '\n';

    fs.appendFileSync(EVENTS_FILE, line, 'utf8');
  } catch {
    // Never let the hook crash Cursor
  }

  // Respond with empty JSON object (expected by Cursor for command hooks)
  process.stdout.write('{}');
  process.exit(0);
}

main();
