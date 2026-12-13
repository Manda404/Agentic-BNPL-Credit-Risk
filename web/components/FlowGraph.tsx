import type { Agent, TraceStep } from "@/lib/types";
import { AGENTS } from "./labels";
import styles from "./workspace.module.css";

type Box = { x: number; y: number; w: number; h: number };
type Layout = "side" | "top";

// The five real agents, at fixed places. Hand-made SVG (DESIGN.md).
// side: the orchestrator on the left, the specialists in a column on the right, the chart
// tool under the orchestrator (the detailed view).
// top: the orchestrator above, the four it calls in a row (the sign-in demo).
const LAYOUTS: Record<Layout, { width: number; height: number; nodes: Record<Agent, Box> }> = {
  side: {
    width: 560,
    height: 262,
    nodes: {
      orchestrator: { x: 16, y: 98, w: 168, h: 56 },
      make_chart: { x: 16, y: 206, w: 168, h: 44 },
      sql_agent: { x: 356, y: 14, w: 176, h: 44 },
      explain_agent: { x: 356, y: 104, w: 176, h: 44 },
      decision_agent: { x: 356, y: 194, w: 176, h: 44 },
    },
  },
  top: {
    width: 540,
    height: 236,
    nodes: {
      orchestrator: { x: 185, y: 10, w: 170, h: 58 },
      sql_agent: { x: 4, y: 142, w: 124, h: 54 },
      explain_agent: { x: 140, y: 142, w: 124, h: 54 },
      decision_agent: { x: 276, y: 142, w: 124, h: 54 },
      make_chart: { x: 412, y: 142, w: 124, h: 54 },
    },
  },
};
// In the narrow top row, the short names (the sign-in demo).
const SHORT: Partial<Record<Agent, string>> = { explain_agent: "Explicabilité", decision_agent: "Décision" };
const CALLED: Agent[] = ["sql_agent", "explain_agent", "decision_agent", "make_chart"];

/** Delegations asked in the same orchestrator turn: shown side by side, but they ran
 * one after the other (the backend runs tool calls in sequence). */
export function sameTurnGroups(steps: TraceStep[]): TraceStep[][] {
  const byTurn = new Map<number, TraceStep[]>();
  for (const s of steps) {
    if (s.parent === null && s.tool?.startsWith("ask_")) byTurn.set(s.turn, [...(byTurn.get(s.turn) ?? []), s]);
  }
  return [...byTurn.values()].filter((group) => group.length > 1);
}

type State = "waiting" | "running" | "ok" | "error";

/** Where an agent stands, from its top-level steps. */
function stateOf(agent: Agent, top: TraceStep[]): State {
  // The orchestrator waits on the agents it called: it is at work while any step runs.
  if (agent === "orchestrator" && top.some((s) => s.status === "running")) return "running";
  const own = top.filter((s) => s.agent === agent);
  if (own.length === 0) return "waiting";
  if (own.some((s) => s.status === "running")) return "running";
  if (own.some((s) => s.status === "error")) return "error";
  return "ok";
}

const NOTE: Record<State, string> = { waiting: "non appelé", running: "en cours", ok: "✓ terminé", error: "en erreur" };

export default function FlowGraph({
  steps,
  active,
  layout = "side",
}: {
  steps: TraceStep[];
  active: Agent | null;
  layout?: Layout;
}) {
  const { width, height, nodes } = LAYOUTS[layout];
  const top = steps.filter((s) => s.parent === null);
  const calls = (agent: Agent) => top.filter((s) => s.agent === agent && s.tool).length;
  const groups = sameTurnGroups(steps);
  const o = nodes.orchestrator;
  const centered = layout === "top";

  function edge(agent: Agent) {
    const n = nodes[agent];
    if (layout === "top") {
      const x1 = o.x + o.w / 2;
      const y1 = o.y + o.h;
      const x2 = n.x + n.w / 2;
      return {
        d: `M${x1},${y1} C${x1},${y1 + 44} ${x2},${n.y - 44} ${x2},${n.y - 4}`,
        label: { x: x2 + 8, y: n.y - 14, anchor: "start" as const },
      };
    }
    if (agent === "make_chart") {
      return {
        d: `M${o.x + 60},${o.y + o.h} L${n.x + 60},${n.y - 4}`,
        label: { x: o.x + 72, y: (o.y + o.h + n.y) / 2 + 4, anchor: "start" as const },
      };
    }
    const y = n.y + n.h / 2;
    const x1 = o.x + o.w;
    const y1 = o.y + o.h / 2;
    return {
      d: `M${x1},${y1} C${x1 + 90},${y1} ${n.x - 90},${y} ${n.x - 4},${y}`,
      label: { x: (x1 + n.x) / 2, y: (y1 + y) / 2 - 6, anchor: "middle" as const },
    };
  }

  return (
    <svg className={styles.graph} data-layout={layout} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <defs>
        <marker id={`arrow-${layout}`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0,0L8,4L0,8Z" fill="currentColor" />
        </marker>
      </defs>

      {CALLED.map((agent) => {
        const count = calls(agent);
        const { d, label } = edge(agent);
        return (
          <g
            key={agent}
            className={styles.edge}
            data-called={count > 0 || undefined}
            data-active={active === agent || undefined}
            data-running={stateOf(agent, top) === "running" || undefined}
          >
            <path d={d} fill="none" markerEnd={`url(#arrow-${layout})`} />
            {count > 0 && (
              <text x={label.x} y={label.y} textAnchor={label.anchor} className={styles.edgeLabel}>
                ×{count}
              </text>
            )}
          </g>
        );
      })}

      {groups.map((group, i) => {
        const boxes = group.map((s) => nodes[s.agent]);
        if (layout === "top") {
          // A bracket under the row: asked together, run one after the other.
          const left = Math.min(...boxes.map((n) => n.x));
          const right = Math.max(...boxes.map((n) => n.x + n.w));
          const y = Math.max(...boxes.map((n) => n.y + n.h)) + 10 + i * 8;
          return (
            <g key={i} className={styles.bracket}>
              <path d={`M${left},${y - 4} V${y} H${right} V${y - 4}`} fill="none" />
              <text x={(left + right) / 2} y={y + 16} textAnchor="middle" className={styles.edgeLabel}>
                tour {group[0].turn}
              </text>
            </g>
          );
        }
        const topY = Math.min(...boxes.map((n) => n.y));
        const bottom = Math.max(...boxes.map((n) => n.y + n.h));
        const x = 542 + i * 8;
        return (
          <g key={i} className={styles.bracket}>
            <path d={`M${x - 4},${topY} H${x} V${bottom} H${x - 4}`} fill="none" />
            <text x={x + 4} y={(topY + bottom) / 2 + 4} className={styles.edgeLabel}>
              {group[0].turn}
            </text>
          </g>
        );
      })}

      {(Object.keys(nodes) as Agent[]).map((agent) => {
        const n = nodes[agent];
        const state = stateOf(agent, top);
        const tool = agent === "make_chart";
        // The orchestrator is always there; its note only says when it is working or done.
        const note = agent === "orchestrator" && state === "waiting" ? null : tool && state === "waiting" ? "outil, non appelé" : NOTE[state];
        const x = centered ? n.x + n.w / 2 : n.x + 14;
        const cy = n.y + n.h / 2;
        return (
          <g
            key={agent}
            className={styles.node}
            data-called={state !== "waiting" || agent === "orchestrator" || undefined}
            data-state={state}
            data-tool={tool || undefined}
            data-active={active === agent || undefined}
          >
            <rect x={n.x} y={n.y} width={n.w} height={n.h} rx={10} />
            <text x={x} y={note ? cy - 4 : cy + 5} textAnchor={centered ? "middle" : "start"} className={styles.nodeLabel}>
              {(centered && SHORT[agent]) || AGENTS[agent]}
            </text>
            {note && (
              <text x={x} y={cy + (centered ? 15 : 13)} textAnchor={centered ? "middle" : "start"} className={styles.nodeNote}>
                {note}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
