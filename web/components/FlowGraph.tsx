import type { Agent, TraceStep } from "@/lib/types";
import { AGENTS } from "./labels";
import styles from "./workspace.module.css";

// The five real agents, at fixed places: the orchestrator on the left, the specialists in
// a column on the right, the chart under the orchestrator. Hand-made SVG (DESIGN.md).
const NODES: Record<Agent, { x: number; y: number; w: number; h: number }> = {
  orchestrator: { x: 16, y: 98, w: 168, h: 56 },
  make_chart: { x: 16, y: 206, w: 168, h: 44 },
  sql_agent: { x: 356, y: 14, w: 176, h: 44 },
  explain_agent: { x: 356, y: 104, w: 176, h: 44 },
  decision_agent: { x: 356, y: 194, w: 176, h: 44 },
};
const SPECIALISTS: Agent[] = ["sql_agent", "explain_agent", "decision_agent"];

/** Delegations asked in the same orchestrator turn: shown side by side, but they ran
 * one after the other (the backend runs tool calls in sequence). */
export function sameTurnGroups(steps: TraceStep[]): TraceStep[][] {
  const byTurn = new Map<number, TraceStep[]>();
  for (const s of steps) {
    if (s.parent === null && s.tool?.startsWith("ask_")) byTurn.set(s.turn, [...(byTurn.get(s.turn) ?? []), s]);
  }
  return [...byTurn.values()].filter((group) => group.length > 1);
}

export default function FlowGraph({ steps, active }: { steps: TraceStep[]; active: Agent | null }) {
  const top = steps.filter((s) => s.parent === null && s.tool);
  const calls = (agent: Agent) => top.filter((s) => s.agent === agent).length;
  const groups = sameTurnGroups(steps);
  const o = NODES.orchestrator;

  return (
    <svg className={styles.graph} viewBox="0 0 560 262" aria-hidden="true">
      <defs>
        <marker id="arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0,0L8,4L0,8Z" fill="currentColor" />
        </marker>
      </defs>

      {SPECIALISTS.map((agent) => {
        const n = NODES[agent];
        const count = calls(agent);
        const y = n.y + n.h / 2;
        const x1 = o.x + o.w;
        const y1 = o.y + o.h / 2;
        return (
          <g key={agent} className={styles.edge} data-called={count > 0 || undefined}>
            <path d={`M${x1},${y1} C${x1 + 90},${y1} ${n.x - 90},${y} ${n.x - 4},${y}`} fill="none" markerEnd="url(#arrow)" />
            {count > 0 && (
              <text x={(x1 + n.x) / 2} y={(y1 + y) / 2 - 6} textAnchor="middle" className={styles.edgeLabel}>
                ×{count}
              </text>
            )}
          </g>
        );
      })}
      {(() => {
        const n = NODES.make_chart;
        const count = calls("make_chart");
        return (
          <g className={styles.edge} data-called={count > 0 || undefined}>
            <path d={`M${o.x + 60},${o.y + o.h} L${n.x + 60},${n.y - 4}`} fill="none" markerEnd="url(#arrow)" />
            {count > 0 && (
              <text x={o.x + 72} y={(o.y + o.h + n.y) / 2 + 4} className={styles.edgeLabel}>
                ×{count}
              </text>
            )}
          </g>
        );
      })()}

      {groups.map((group, i) => {
        const nodes = group.map((s) => NODES[s.agent]);
        const top = Math.min(...nodes.map((n) => n.y));
        const bottom = Math.max(...nodes.map((n) => n.y + n.h));
        const x = 542 + i * 8;
        return (
          <g key={i} className={styles.bracket}>
            <path d={`M${x - 4},${top} H${x} V${bottom} H${x - 4}`} fill="none" />
            <text x={x + 4} y={(top + bottom) / 2 + 4} className={styles.edgeLabel}>
              {group[0].turn}
            </text>
          </g>
        );
      })}

      {(Object.keys(NODES) as Agent[]).map((agent) => {
        const n = NODES[agent];
        const called = agent === "orchestrator" || calls(agent) > 0;
        return (
          <g key={agent} className={styles.node} data-called={called || undefined} data-active={active === agent || undefined}>
            <rect x={n.x} y={n.y} width={n.w} height={n.h} rx={10} />
            <text x={n.x + 14} y={n.y + n.h / 2 + (called ? 5 : -2)} className={styles.nodeLabel}>
              {AGENTS[agent]}
            </text>
            {!called && (
              <text x={n.x + 14} y={n.y + n.h / 2 + 13} className={styles.nodeNote}>
                non appelé
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
