# CursorBill

Split your Cursor AI costs by project/repo — built for contractors who work across multiple clients.

## Screenshot

![CursorBill dashboard screenshot](assets/dashboard-screenshot.png)

## How it works

CursorBill uses two mechanisms together:

1. **Cursor Hooks** — a tiny Node.js script that Cursor fires on every AI interaction. It records the event (model, workspace path, response size, tool calls) to `~/.cursorbill/events.jsonl`.
2. **VS Code Extension** — reads the events file, estimates token costs per project, and shows them in the status bar and a dashboard.

## Installation

### 1. Install the extension

```
Extensions: Install from VSIX...
```

Select `cursorbill-0.1.0.vsix`.

### 2. Set up the hooks

Run the command palette (`Cmd+Shift+P`):

```
CursorBill: Setup Hooks
```

This copies the hook script to `~/.cursorbill/hook.js` and registers it in `~/.cursor/hooks.json`.

**Restart Cursor** after setup to activate the hooks.

### 3. Use Cursor normally

Start a chat, let the agent run, and CursorBill will automatically track usage per project. Data accumulates in `~/.cursorbill/events.jsonl`.

## Features

- **Status bar**: shows estimated cost for the current project in the billing period
- **Dashboard**: full breakdown by project, with sessions, responses, tool calls, tab edits, and token estimates
- **Export**: CSV or JSON export for invoicing clients
- **Date ranges**: billing period, current month, last 30 days, or all time
- **Project aliases**: map paths to client names (e.g. `/Users/you/work/acme` → `Acme Corp`)

## Settings

| Setting                      | Default                      | Description                                   |
| ---------------------------- | ---------------------------- | --------------------------------------------- |
| `cursorbill.billingCycleDay` | `1`                          | Day of month your Cursor billing cycle starts |
| `cursorbill.dataPath`        | `~/.cursorbill/events.jsonl` | Path to the events data file                  |
| `cursorbill.refreshInterval` | `30`                         | Seconds between automatic refreshes           |
| `cursorbill.projectAliases`  | `{}`                         | Map workspace paths to client names           |
| `cursorbill.costRates`       | (see below)                  | Per-model pricing in USD per million tokens   |

### Cost rates example

```json
{
  "cursorbill.projectAliases": {
    "/Users/you/work/client-a": "Acme Corp — Website",
    "/Users/you/work/client-b": "Beta Inc — API"
  },
  "cursorbill.billingCycleDay": 15
}
```

## Cost estimation accuracy

CursorBill estimates costs from:

- Response text length (`/4` → tokens) for agent responses
- Tool input/output lengths for tool calls
- `preCompact` context token snapshots (exact, when available)

This is a **best-effort estimate**, not the actual Cursor bill. Cursor's actual billing may differ based on:

- Cursor's internal caching and request batching
- Whether usage falls within your subscription's included requests
- Model-specific request vs. token billing

Use these estimates to **allocate a known total bill** proportionally across projects — not to compute exact costs from scratch.

## Commands

| Command                      | Description                                                  |
| ---------------------------- | ------------------------------------------------------------ |
| `CursorBill: Setup Hooks`    | Install the hook script and register in ~/.cursor/hooks.json |
| `CursorBill: Open Dashboard` | Open the project breakdown dashboard                         |
| `CursorBill: Export CSV`     | Export current period data as CSV                            |
| `CursorBill: Export JSON`    | Export current period data as JSON                           |
| `CursorBill: Refresh`        | Force a data refresh                                         |
