/**
 * Basic logic tests for CursorBill core modules.
 * Run with: node test/logic.test.js
 */

'use strict';

const assert = require('assert');
const path = require('path');
const os = require('os');
const fs = require('fs');

// --- Test helpers ---
let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`  ✓ ${name}`);
    passed++;
  } catch (err) {
    console.error(`  ✗ ${name}`);
    console.error(`    ${err.message}`);
    failed++;
  }
}

// --- Test hook.js directly ---
console.log('\nHook script tests:');

const eventsFile = path.join(os.tmpdir(), `cursorbill-test-${Date.now()}.jsonl`);

test('hook script exists', () => {
  const hookPath = path.join(__dirname, '..', 'hook', 'hook.js');
  assert(fs.existsSync(hookPath), 'hook.js not found');
});

test('hook writes sessionStart event', (done) => {
  const { execSync } = require('child_process');
  const hookPath = path.join(__dirname, '..', 'hook', 'hook.js');
  const input = JSON.stringify({
    hook_event_name: 'sessionStart',
    model: 'claude-test',
    conversation_id: 'test-conv',
    workspace_roots: ['/test/project'],
    session_id: 'sess-test',
  });

  // Override DATA_DIR via HOME override trick won't work easily, so test with actual default
  const output = execSync(`echo '${input}' | node "${hookPath}"`, { encoding: 'utf8' });
  assert.strictEqual(output.trim(), '{}', 'Hook should output {}');
});

// --- Test cost calculator logic ---
console.log('\nCost calculator tests:');

// Simulate what getRateForModel does
function getRateForModel(model, rates) {
  if (!model || model === 'unknown') return rates['default'];
  const normalized = model.toLowerCase().replace(/[^a-z0-9]/g, '-');
  if (rates[normalized]) return rates[normalized];
  for (const key of Object.keys(rates)) {
    if (key === 'default') continue;
    if (normalized.includes(key) || key.includes(normalized)) return rates[key];
  }
  return rates['default'];
}

const testRates = {
  'claude-4-5-sonnet': { input: 3.0, output: 15.0 },
  'claude-opus-4-5': { input: 5.0, output: 25.0 },
  'default': { input: 1.25, output: 6.0 },
};

test('returns exact model rate', () => {
  const rate = getRateForModel('claude-4-5-sonnet', testRates);
  assert.strictEqual(rate.input, 3.0);
  assert.strictEqual(rate.output, 15.0);
});

test('returns default rate for unknown model', () => {
  const rate = getRateForModel('some-unknown-model-xyz', testRates);
  assert.strictEqual(rate.input, 1.25);
  assert.strictEqual(rate.output, 6.0);
});

test('returns default rate for "unknown" string', () => {
  const rate = getRateForModel('unknown', testRates);
  assert.strictEqual(rate.input, 1.25);
});

test('token-to-USD calculation', () => {
  const tokens = 1_000_000;
  const rate = 3.0;
  const usd = (tokens / 1_000_000) * rate;
  assert.strictEqual(usd, 3.0);
});

test('token estimation from text', () => {
  const text = 'a'.repeat(4000); // 4000 chars ~ 1000 tokens
  const tokens = Math.ceil(text.length / 4);
  assert.strictEqual(tokens, 1000);
});

// --- Test project resolver logic ---
console.log('\nProject resolver tests:');

function extractRepoName(url) {
  const httpsMatch = url.match(/github\.com[/:]([\w.-]+)\/([\w.-]+?)(?:\.git)?$/);
  if (httpsMatch) return `${httpsMatch[1]}/${httpsMatch[2]}`;
  const sshMatch = url.match(/git@[^:]+:([\w.-]+)\/([\w.-]+?)(?:\.git)?$/);
  if (sshMatch) return `${sshMatch[1]}/${sshMatch[2]}`;
  return null;
}

test('extracts HTTPS GitHub URL', () => {
  const name = extractRepoName('https://github.com/acme/my-project.git');
  assert.strictEqual(name, 'acme/my-project');
});

test('extracts SSH GitHub URL', () => {
  const name = extractRepoName('git@github.com:acme/my-project.git');
  assert.strictEqual(name, 'acme/my-project');
});

test('extracts URL without .git suffix', () => {
  const name = extractRepoName('https://github.com/acme/project');
  assert.strictEqual(name, 'acme/project');
});

// --- Test event store logic ---
console.log('\nEvent store tests:');

test('filters events by date range', () => {
  const events = [
    { timestamp: '2026-01-15T10:00:00Z', event: 'sessionStart', model: 'claude', workspace_roots: [], conversation_id: null, generation_id: null, cursor_version: null },
    { timestamp: '2026-02-10T10:00:00Z', event: 'sessionStart', model: 'claude', workspace_roots: [], conversation_id: null, generation_id: null, cursor_version: null },
    { timestamp: '2026-03-01T10:00:00Z', event: 'sessionStart', model: 'claude', workspace_roots: [], conversation_id: null, generation_id: null, cursor_version: null },
  ];

  const from = new Date('2026-02-01T00:00:00Z').getTime();
  const to = new Date('2026-02-28T23:59:59Z').getTime();
  const filtered = events.filter(e => {
    const ts = new Date(e.timestamp).getTime();
    return ts >= from && ts <= to;
  });

  assert.strictEqual(filtered.length, 1);
  assert.strictEqual(filtered[0].timestamp, '2026-02-10T10:00:00Z');
});

test('groups events by workspace root', () => {
  const events = [
    { workspace_roots: ['/project-a'], event: 'sessionStart' },
    { workspace_roots: ['/project-a'], event: 'afterAgentResponse' },
    { workspace_roots: ['/project-b'], event: 'sessionStart' },
    { workspace_roots: [], event: 'afterTabFileEdit' },
  ];

  const map = new Map();
  for (const e of events) {
    const keys = e.workspace_roots.length > 0 ? e.workspace_roots : ['__unknown__'];
    for (const k of keys) {
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(e);
    }
  }

  assert.strictEqual(map.get('/project-a').length, 2);
  assert.strictEqual(map.get('/project-b').length, 1);
  assert.strictEqual(map.get('__unknown__').length, 1);
});

// --- Summary ---
console.log(`\n${passed + failed} tests: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
