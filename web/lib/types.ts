export type Table = { columns: string[]; rows: unknown[][]; total_rows: number };

export type ShapContribution = {
  rank: number;
  feature: string;
  feature_value: unknown;
  contribution: number;
};

/** What the app draws from a tool's result (decision card, SHAP waterfall). */
export type NoteData = {
  application_id?: number;
  pd?: number;
  threshold?: number;
  model_decision?: string;
  recommended_action?: string;
  risk_band?: string;
  base_value?: number;
  other_contribution?: number;
  shap_contributions?: ShapContribution[];
  chart?: { kind: string; title: string | null; summary: string | null };
};

export type Note = {
  number: number;
  agent: string;
  tool: string;
  arguments: Record<string, unknown>;
  source: string | null;
  model_version: string | null;
  sql: string | null;
  table: Table | null;
  chart: string | null;
  error: string | null;
  remarks: string[];
  simulated: boolean;
  step: string | null;
  data: NoteData | null;
};

export type Agent =
  | "orchestrator"
  | "sql_agent"
  | "explain_agent"
  | "decision_agent"
  | "viz_agent"
  | "monitoring_agent"
  | "compliance_agent";

/** One step of how an answer was made: a model turn (tool null) or a tool call. */
export type TraceStep = {
  id: string;
  parent: string | null;
  agent: Agent;
  tool: string | null;
  turn: number;
  started_ms: number;
  ended_ms: number | null;
  status: "running" | "ok" | "error";
  cost_usd: number | null;
  input: string;
  output: string;
};

export type Turn = {
  question: string;
  answer: string;
  unsupported: string[];
  stop_reason: string | null;
  cost_usd: number | null;
  notes: Note[];
  trace: TraceStep[];
  conversation_id?: number | null; // set on a fresh reply, not on a kept one
  saved?: boolean; // false: shown, but not kept in the conversation
};

/** A kept conversation, as the rail lists it. */
export type ConversationSummary = { id: number; title: string; updated_at: string; turns: number };

export type Portfolio = {
  months: string[];
  applications: number[];
  scored: number[];
  acceptance_rate: (number | null)[];
  review_rate: (number | null)[];
  matured: number[];
  default_rate: (number | null)[];
};
