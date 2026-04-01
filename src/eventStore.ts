import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { CursorEvent, DateRange } from './types';

export function getDefaultDataPath(): string {
  return path.join(os.homedir(), '.cursorbill', 'events.jsonl');
}

export function resolveDataPath(configuredPath: string | undefined): string {
  if (configuredPath && configuredPath.trim()) {
    return configuredPath.replace(/^~/, os.homedir());
  }
  return getDefaultDataPath();
}

export function readEvents(dataPath: string): CursorEvent[] {
  if (!fs.existsSync(dataPath)) {
    return [];
  }

  const content = fs.readFileSync(dataPath, 'utf8');
  const lines = content.split('\n').filter((l) => l.trim());
  const events: CursorEvent[] = [];

  for (const line of lines) {
    try {
      const event = JSON.parse(line) as CursorEvent;
      if (event.timestamp && event.event) {
        events.push(event);
      }
    } catch {
      // skip malformed lines
    }
  }

  return events;
}

export function filterByDateRange(events: CursorEvent[], range: DateRange): CursorEvent[] {
  const fromMs = range.from.getTime();
  const toMs = range.to.getTime();
  return events.filter((e) => {
    const ts = new Date(e.timestamp).getTime();
    return ts >= fromMs && ts <= toMs;
  });
}

export function getBillingPeriodRange(cycleDay: number): DateRange {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const day = now.getDate();

  let from: Date;
  let to: Date;

  if (day >= cycleDay) {
    from = new Date(year, month, cycleDay, 0, 0, 0, 0);
    to = new Date(year, month + 1, cycleDay - 1, 23, 59, 59, 999);
  } else {
    from = new Date(year, month - 1, cycleDay, 0, 0, 0, 0);
    to = new Date(year, month, cycleDay - 1, 23, 59, 59, 999);
  }

  return {
    from,
    to,
    label: `${from.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${to.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`,
  };
}

export function getCurrentMonthRange(): DateRange {
  const now = new Date();
  const from = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
  const to = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
  return {
    from,
    to,
    label: now.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
  };
}

export function getCurrentWeekRange(): DateRange {
  const now = new Date();
  const day = now.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const from = new Date(now);
  from.setDate(now.getDate() + diffToMonday);
  from.setHours(0, 0, 0, 0);

  const to = new Date(from);
  to.setDate(from.getDate() + 6);
  to.setHours(23, 59, 59, 999);

  return {
    from,
    to,
    label: 'This week',
  };
}

export function getLastMonthRange(): DateRange {
  const now = new Date();
  const from = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0);
  const to = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);

  return {
    from,
    to,
    label: from.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
  };
}

export function getLastWeekRange(): DateRange {
  const currentWeek = getCurrentWeekRange();
  const from = new Date(currentWeek.from);
  from.setDate(from.getDate() - 7);
  from.setHours(0, 0, 0, 0);

  const to = new Date(currentWeek.to);
  to.setDate(to.getDate() - 7);
  to.setHours(23, 59, 59, 999);

  return {
    from,
    to,
    label: 'Last week',
  };
}

export function getEventsByProject(events: CursorEvent[]): Map<string, CursorEvent[]> {
  const map = new Map<string, CursorEvent[]>();

  for (const event of events) {
    const keys = getProjectKeysFromEvent(event);
    for (const key of keys) {
      if (!map.has(key)) {
        map.set(key, []);
      }
      map.get(key)!.push(event);
    }
  }

  return map;
}

export function getProjectKeysFromEvent(event: CursorEvent): string[] {
  if (event.workspace_roots && event.workspace_roots.length > 0) {
    return event.workspace_roots;
  }
  return ['__unknown__'];
}

export function watchEvents(
  dataPath: string,
  onChange: () => void
): fs.FSWatcher | null {
  const dir = path.dirname(dataPath);
  if (!fs.existsSync(dir)) {
    return null;
  }

  try {
    // Watch the directory; the file may not exist yet
    const watcher = fs.watch(dir, (eventType, filename) => {
      if (filename && filename.endsWith('.jsonl')) {
        onChange();
      }
    });
    return watcher;
  } catch {
    return null;
  }
}

export function deleteProjectEvents(dataPath: string, projectKey: string): number {
  if (!fs.existsSync(dataPath)) {
    return 0;
  }

  const content = fs.readFileSync(dataPath, 'utf8');
  const lines = content.split('\n').filter((l) => l.trim());
  const keptLines: string[] = [];
  let deletedCount = 0;

  for (const line of lines) {
    try {
      const event = JSON.parse(line) as CursorEvent;
      const projectKeys = getProjectKeysFromEvent(event);
      if (projectKeys.includes(projectKey)) {
        deletedCount += 1;
        continue;
      }
    } catch {
      // Keep malformed lines rather than destroying data unexpectedly.
    }

    keptLines.push(line);
  }

  const nextContent = keptLines.length > 0 ? `${keptLines.join('\n')}\n` : '';
  fs.writeFileSync(dataPath, nextContent, 'utf8');
  return deletedCount;
}
