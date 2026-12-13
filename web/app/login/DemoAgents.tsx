"use client";

import { useEffect, useState } from "react";
import FlowGraph from "@/components/FlowGraph";
import RunTimeline from "@/components/RunTimeline";
import type { Agent, TraceStep } from "@/lib/types";
import styles from "./login.module.css";

// A static demo trace, in the shape /api/ask returns, replayed in a loop. Nothing real is
// served before sign-in. Delegations of turn 1 are asked together and run one after the other.
function step(id: string, agent: Agent, tool: string | null, turn: number, start: number, end: number): TraceStep {
  return { id, parent: null, agent, tool, turn, started_ms: start, ended_ms: end, status: "ok", cost_usd: null, input: "", output: "" };
}
const TRACE: TraceStep[] = [
  step("s1", "orchestrator", null, 1, 0, 1300),
  step("s2", "sql_agent", "ask_sql_agent", 1, 1300, 4100),
  step("s3", "explain_agent", "ask_explain_agent", 1, 4100, 6900),
  step("s4", "decision_agent", "ask_decision_agent", 1, 6900, 10300),
  step("s5", "orchestrator", null, 2, 10300, 11100),
  step("s6", "viz_agent", "ask_viz_agent", 2, 11100, 12300),
  step("s7", "orchestrator", null, 3, 12300, 14000),
];
const END = 14000;
const HOLD = 3500;
const TICK = 100;

/** The trace as it stood at time t: steps not started yet are left out, running ones open. */
function at(t: number): TraceStep[] {
  return TRACE.filter((s) => s.started_ms <= t).map((s) =>
    s.ended_ms !== null && s.ended_ms <= t ? s : { ...s, ended_ms: null, status: "running" as const },
  );
}

export default function DemoAgents() {
  const [t, setT] = useState(0);

  useEffect(() => {
    // Reduced motion: the final state, still.
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = setInterval(() => {
      setT((now) => (reduce ? END : now + TICK > END + HOLD ? 0 : now + TICK));
      if (reduce) clearInterval(timer);
    }, reduce ? 0 : TICK);
    return () => clearInterval(timer);
  }, []);

  const steps = at(Math.min(t, END));
  const running = steps.find((s) => s.status === "running");
  const done = t >= END;

  return (
    <figure className={styles.demo}>
      <div className={styles.demoTop}>
        <figcaption className={styles.question}>
          <span className={styles.asker}>Question</span>
          Analyse les clients indiens à risque élevé : faut-il les relancer ?
        </figcaption>
        <p className={styles.demoLabel}>Illustration, données de démonstration</p>
      </div>
      <p className="visually-hidden">
        L’orchestrateur confie la question à l’agent SQL, puis à l’agent explicabilité, puis à
        l’agent décision, et appelle l’outil Graphiques avant de rédiger la réponse.
      </p>
      <div className={styles.demoBody}>
        <div className={styles.graphScroll}>
          <FlowGraph steps={steps} active={running?.agent ?? null} layout="top" />
        </div>
        <div className={styles.timelineBox}>
          <RunTimeline steps={steps} done={done} elapsedMs={Math.min(t, END)} />
          <p className={styles.sequence}>
            Les délégations du tour 1 sont demandées ensemble, exécutées l’une après l’autre.
          </p>
        </div>
      </div>
    </figure>
  );
}
