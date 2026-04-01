import {
  CursorEvent,
  CostRate,
  CostRates,
  ProjectUsage,
  UsageSummary,
  DateRange,
  AgentResponseEvent,
  ToolUseEvent,
  PreCompactEvent,
  TabEditEvent,
  SessionStartEvent,
} from './types';
import { getProjectKeysFromEvent } from './eventStore';

export const DEFAULT_COST_RATES: CostRates = {
  'claude-4-5-sonnet': { input: 3.0, output: 15.0 },
  'claude-opus-4-5': { input: 5.0, output: 25.0 },
  'claude-opus-4-6': { input: 5.0, output: 25.0 },
  'claude-3-5-sonnet': { input: 3.0, output: 15.0 },
  'claude-3-opus': { input: 15.0, output: 75.0 },
  'gemini-2-5-flash': { input: 0.3, output: 2.5 },
  'gemini-3-pro': { input: 2.0, output: 12.0 },
  'gpt-4o': { input: 2.5, output: 10.0 },
  'gpt-4o-mini': { input: 0.15, output: 0.6 },
  'default': { input: 1.25, output: 6.0 },
};

export function getRateForModel(model: string, rates: CostRates): CostRate {
  if (!model || model === 'unknown') {
    return rates['default'] || DEFAULT_COST_RATES['default'];
  }

  const normalizedModel = model.toLowerCase().replace(/[^a-z0-9]/g, '-');

  // Try exact match first
  if (rates[normalizedModel]) {
    return rates[normalizedModel];
  }

  // Try prefix match (e.g., "claude-4-5" matches "claude-4-5-sonnet")
  for (const key of Object.keys(rates)) {
    if (key === 'default') continue;
    if (normalizedModel.includes(key) || key.includes(normalizedModel)) {
      return rates[key];
    }
  }

  return rates['default'] || DEFAULT_COST_RATES['default'];
}

export function tokensToUsd(tokens: number, ratePerMillion: number): number {
  return (tokens / 1_000_000) * ratePerMillion;
}

export function calculateEventCost(event: CursorEvent, rates: CostRates): {
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
} {
  const rate = getRateForModel(event.model, rates);

  switch (event.event) {
    case 'afterAgentResponse': {
      const e = event as AgentResponseEvent;
      const outputTokens = e.estimated_output_tokens;
      return {
        inputTokens: 0,
        outputTokens,
        costUsd: tokensToUsd(outputTokens, rate.output),
      };
    }

    case 'postToolUse': {
      const e = event as ToolUseEvent;
      return {
        inputTokens: e.estimated_input_tokens,
        outputTokens: e.estimated_output_tokens,
        costUsd:
          tokensToUsd(e.estimated_input_tokens, rate.input) +
          tokensToUsd(e.estimated_output_tokens, rate.output),
      };
    }

    case 'afterTabFileEdit': {
      const e = event as TabEditEvent;
      const tokens = e.estimated_tokens;
      return {
        inputTokens: 0,
        outputTokens: tokens,
        costUsd: tokensToUsd(tokens, rate.output),
      };
    }

    case 'preCompact': {
      // Context tokens represent the full context at compaction, not a new cost event.
      // We don't add cost for preCompact -- it's informational.
      return { inputTokens: 0, outputTokens: 0, costUsd: 0 };
    }

    default:
      return { inputTokens: 0, outputTokens: 0, costUsd: 0 };
  }
}

export function computeUsageSummary(
  events: CursorEvent[],
  range: DateRange,
  rates: CostRates,
  resolveProjectName: (key: string) => string
): UsageSummary {
  const projectMap = new Map<string, ProjectUsage>();

  const getOrCreate = (key: string): ProjectUsage => {
    if (!projectMap.has(key)) {
      projectMap.set(key, {
        projectKey: key,
        projectName: resolveProjectName(key),
        sessions: 0,
        agentResponses: 0,
        toolCalls: 0,
        tabEdits: 0,
        estimatedInputTokens: 0,
        estimatedOutputTokens: 0,
        estimatedCostUsd: 0,
        models: {},
        lastActivity: '',
        firstActivity: '',
      });
    }
    return projectMap.get(key)!;
  };

  for (const event of events) {
    const projectKeys = getProjectKeysFromEvent(event);
    const { inputTokens, outputTokens, costUsd } = calculateEventCost(event, rates);

    for (const key of projectKeys) {
      const usage = getOrCreate(key);

      // Update activity range
      if (!usage.firstActivity || event.timestamp < usage.firstActivity) {
        usage.firstActivity = event.timestamp;
      }
      if (!usage.lastActivity || event.timestamp > usage.lastActivity) {
        usage.lastActivity = event.timestamp;
      }

      // Track model usage
      if (event.model && event.model !== 'unknown') {
        usage.models[event.model] = (usage.models[event.model] || 0) + 1;
      }

      // Accumulate tokens and costs
      usage.estimatedInputTokens += inputTokens;
      usage.estimatedOutputTokens += outputTokens;
      usage.estimatedCostUsd += costUsd;

      // Count event types
      switch (event.event) {
        case 'sessionStart':
          usage.sessions += 1;
          break;
        case 'afterAgentResponse':
          usage.agentResponses += 1;
          break;
        case 'postToolUse':
          usage.toolCalls += 1;
          break;
        case 'afterTabFileEdit':
          usage.tabEdits += 1;
          break;
      }
    }
  }

  const projects = Array.from(projectMap.values()).sort(
    (a, b) => b.estimatedCostUsd - a.estimatedCostUsd
  );

  const totalCostUsd = projects.reduce((sum, p) => sum + p.estimatedCostUsd, 0);
  const totalSessions = projects.reduce((sum, p) => sum + p.sessions, 0);

  return {
    period: {
      from: range.from.toISOString(),
      to: range.to.toISOString(),
    },
    projects,
    totalCostUsd,
    totalSessions,
    generatedAt: new Date().toISOString(),
  };
}

export function formatCost(usd: number): string {
  if (usd < 0.01) return '<$0.01';
  return `$${usd.toFixed(2)}`;
}

export function formatTokens(tokens: number): string {
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(1)}M`;
  if (tokens >= 1_000) return `${(tokens / 1_000).toFixed(1)}K`;
  return String(tokens);
}
