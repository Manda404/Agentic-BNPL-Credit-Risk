// Ask a question live (server-sent events from /api/ask/stream), falling back to the plain
// /api/ask when the stream cannot be used.
import type { TraceStep } from "./types";

export type Reply = { status: number; body: Record<string, unknown> };

export type StepEvent =
  | { event: "step_started"; step: TraceStep }
  | { event: "step_ended"; id: string; ended_ms: number; status: "ok" | "error" };

const SILENCE_MS = 20_000; // the backend pings every 15 s: past this, the stream is dead

async function plain(question: string, conversation: number | null, signal: AbortSignal): Promise<Reply> {
  const response = await fetch("/api/ask", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question, conversation_id: conversation }),
    signal,
  });
  return { status: response.status, body: await response.json().catch(() => ({})) };
}

/**
 * The answer to `question` in `conversation` (null: a new one), with each step passed to `onStep` as it starts and ends.
 * Falls back to /api/ask (and calls `onFallback`) when the stream cannot open, stays
 * silent for 20 s, or ends without an answer. A 401 or 422 is returned, not retried.
 */
export async function ask(
  question: string,
  conversation: number | null,
  onStep: (event: StepEvent) => void,
  onFallback: () => void,
  signal: AbortSignal,
): Promise<Reply> {
  const stream = new AbortController();
  signal.addEventListener("abort", () => stream.abort());
  let watchdog: ReturnType<typeof setTimeout> | undefined;
  const arm = () => {
    clearTimeout(watchdog);
    watchdog = setTimeout(() => stream.abort(), SILENCE_MS);
  };
  try {
    arm();
    const response = await fetch("/api/ask/stream", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question, conversation_id: conversation }),
      signal: stream.signal,
    });
    if (response.status === 401 || response.status === 422) {
      return { status: response.status, body: await response.json().catch(() => ({})) };
    }
    if (response.ok && response.body) {
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        arm();
        buffer += value;
        let end;
        while ((end = buffer.indexOf("\n\n")) >= 0) {
          const block = buffer.slice(0, end);
          buffer = buffer.slice(end + 2);
          const name = block.match(/^event: (.+)$/m)?.[1];
          const data = block.match(/^data: (.+)$/m)?.[1];
          if (!name || !data) continue; // a ping
          const payload = JSON.parse(data);
          if (name === "answer") return { status: 200, body: payload };
          if (name === "error") return { status: 502, body: payload };
          if (name === "step_started") {
            onStep({
              event: "step_started",
              step: { ...payload, ended_ms: null, status: "running", cost_usd: null, input: "", output: "" },
            });
          } else if (name === "step_ended") {
            onStep({ event: "step_ended", id: payload.id, ended_ms: payload.ended_ms, status: payload.status });
          }
        }
      }
    }
  } catch (error) {
    if (signal.aborted) throw error;
  } finally {
    clearTimeout(watchdog);
  }
  if (signal.aborted) throw new DOMException("Aborted", "AbortError");
  onFallback();
  return plain(question, conversation, signal);
}
