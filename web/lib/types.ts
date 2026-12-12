export type Table = { columns: string[]; rows: unknown[][]; total_rows: number };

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
};

export type Turn = {
  question: string;
  answer: string;
  unsupported: string[];
  stop_reason: string | null;
  cost_usd: number | null;
  notes: Note[];
};
