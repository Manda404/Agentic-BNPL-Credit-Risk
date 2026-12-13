import { Check, Workflow, X } from "lucide-react";
import type { TraceStep } from "@/lib/types";
import { AGENTS, fmt } from "./labels";
import styles from "./workspace.module.css";

type Item = { key: string; label: string; state: "waiting" | "running" | "ok" | "error"; ms: number | null };

const STATE_TEXT = { waiting: "en attente", running: "en cours", ok: "terminé", error: "en erreur" };

/** The compact view: one item per agent called, plus the orchestrator reading the
 * question and writing the answer. Its other turns are in the detailed view. */
function items(steps: TraceStep[], done: boolean, elapsedMs: number): Item[] {
  const top = steps.filter((s) => s.parent === null);
  if (top.length === 0) return [{ key: "wait", label: "Orchestrateur", state: "waiting", ms: null }];
  const shown: Item[] = [];
  top.forEach((step, i) => {
    const last = i === top.length - 1;
    let label: string;
    if (step.tool) label = AGENTS[step.agent] ?? step.agent;
    else if (i === 0) label = "Lecture de la question";
    else if (last) label = done ? "Rédaction" : "Orchestrateur";
    else return;
    const running = step.status === "running";
    shown.push({
      key: step.id,
      label,
      state: step.status,
      // A step cut short by an error has no end: no duration rather than a false 0 s.
      ms: running ? Math.max(0, elapsedMs - step.started_ms) : step.ended_ms === null ? null : step.ended_ms - step.started_ms,
    });
  });
  return shown;
}

export default function RunTimeline({
  steps,
  done,
  elapsedMs = 0,
  onOpen,
}: {
  steps: TraceStep[];
  done: boolean;
  elapsedMs?: number;
  /** Without it, no button: the sign-in demo has no detailed view. */
  onOpen?: () => void;
}) {
  return (
    <div className={styles.run}>
      <ol className={styles.timeline} aria-label="Déroulé des agents">
        {items(steps, done, elapsedMs).map((item) => (
          <li key={item.key} className={styles.tick} data-state={item.state}>
            <span className={styles.tickMark} aria-hidden>
              {item.state === "ok" && <Check size={11} strokeWidth={3} />}
              {item.state === "error" && <X size={11} strokeWidth={3} />}
            </span>
            <span className={styles.tickLabel}>{item.label}</span>
            {item.ms !== null && <span className={`${styles.tickTime} num`}>{fmt.duration(item.ms)}</span>}
            <span className="visually-hidden">, {STATE_TEXT[item.state]}</span>
          </li>
        ))}
      </ol>
      {onOpen && (
        <button type="button" className={styles.ghostButton} onClick={onOpen}>
          <Workflow size={15} aria-hidden />
          Voir le déroulé
        </button>
      )}
    </div>
  );
}
