export interface BaseEvent {
  event: string;
  timestamp: string;
  model: string;
  conversation_id: string | null;
  generation_id: string | null;
  workspace_roots: string[];
  cursor_version: string | null;
}

export interface SessionStartEvent extends BaseEvent {
  event: 'sessionStart';
  session_id: string | null;
  composer_mode: string | null;
  is_background_agent: boolean;
}

export interface SessionEndEvent extends BaseEvent {
  event: 'sessionEnd';
  session_id: string | null;
  reason: string | null;
  duration_ms: number;
  final_status: string | null;
}

export interface AgentResponseEvent extends BaseEvent {
  event: 'afterAgentResponse';
  estimated_output_tokens: number;
  response_chars: number;
}

export interface ToolUseEvent extends BaseEvent {
  event: 'postToolUse';
  tool_name: string | null;
  tool_use_id: string | null;
  duration_ms: number;
  estimated_input_tokens: number;
  estimated_output_tokens: number;
}

export interface PreCompactEvent extends BaseEvent {
  event: 'preCompact';
  trigger: string;
  context_tokens: number;
  context_window_size: number;
  context_usage_percent: number;
  message_count: number;
}

export interface TabEditEvent extends BaseEvent {
  event: 'afterTabFileEdit';
  file_path: string | null;
  edit_count: number;
  chars_removed: number;
  chars_added: number;
  estimated_tokens: number;
}

export type CursorEvent =
  | SessionStartEvent
  | SessionEndEvent
  | AgentResponseEvent
  | ToolUseEvent
  | PreCompactEvent
  | TabEditEvent
  | BaseEvent;

export interface CostRate {
  input: number;
  output: number;
}

export interface CostRates {
  [modelKey: string]: CostRate;
}

export interface ProjectUsage {
  projectKey: string;
  projectName: string;
  sessions: number;
  agentResponses: number;
  toolCalls: number;
  tabEdits: number;
  estimatedInputTokens: number;
  estimatedOutputTokens: number;
  estimatedCostUsd: number;
  models: { [model: string]: number };
  lastActivity: string;
  firstActivity: string;
}

export interface UsageSummary {
  period: { from: string; to: string };
  projects: ProjectUsage[];
  totalCostUsd: number;
  totalSessions: number;
  generatedAt: string;
}

export interface DateRange {
  from: Date;
  to: Date;
  label: string;
}
