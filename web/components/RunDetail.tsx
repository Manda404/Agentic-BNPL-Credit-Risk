"use client";

import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import type { Agent, Note, TraceStep } from "@/lib/types";
import FlowGraph, { sameTurnGroups } from "./FlowGraph";
import { AGENTS, TOOLS, fmt, stepName } from "./labels";
import styles from "./workspace.module.css";

function cost(step: TraceStep, steps: TraceStep[], live: boolean): string {
  if (step.tool?.startsWith("ask_")) {
    const children = steps.filter((s) => s.parent === step.id && s.tool === null);
    if (live || children.some((s) => s.cost_usd === null)) return live ? "connu à la fin" : "non mesuré";
    return `${fmt.cost(children.reduce((sum, s) => sum + (s.cost_usd ?? 0), 0))}, ses appels au modèle`;
  }
  if (step.tool) return "aucun appel au modèle";
  if (step.cost_usd === null) return live ? "connu à la fin" : "non mesuré";
  return fmt.cost(step.cost_usd);
}

function summaryOf(steps: TraceStep[], groups: TraceStep[][]): string {
  const top = steps.filter((s) => s.parent === null && s.tool);
  if (top.length === 0) return "L’orchestrateur a répondu sans appeler d’agent.";
  const parts = top.map((s) => AGENTS[s.agent] ?? s.agent);
  const order = groups.length
    ? ` Les délégations demandées au même tour ont été exécutées l’une après l’autre.`
    : "";
  return `L’orchestrateur a appelé, dans l’ordre : ${parts.join(", ")}.${order}`;
}

/** The detailed view: workflow graph, waterfall timeline, and the selected step. */
export default function RunDetail({
  open,
  onClose,
  steps,
  notes,
  selected,
  onSelect,
  live,
  elapsedMs,
}: {
  open: boolean;
  onClose: () => void;
  steps: TraceStep[];
  notes: Note[];
  selected: string | null;
  onSelect: (id: string) => void;
  live: boolean;
  elapsedMs: number;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  // A step chosen from a note is scrolled into view.
  useEffect(() => {
    if (open && selected) document.getElementById(`step-${selected}`)?.scrollIntoView({ block: "nearest" });
  }, [open, selected]);

  const total = Math.max(1, elapsedMs, ...steps.map((s) => s.ended_ms ?? s.started_ms));
  const end = (s: TraceStep) => (s.status === "running" ? Math.max(s.started_ms, elapsedMs) : (s.ended_ms ?? s.started_ms));
  const step = steps.find((s) => s.id === selected) ?? null;
  const running = [...steps].reverse().find((s) => s.status === "running");
  const active: Agent | null = (step ?? running)?.agent ?? null;
  const groups = sameTurnGroups(steps);
  const produced = step ? notes.filter((n) => n.step === step.id || n.step?.startsWith(`${step.id}.`)) : [];
  const toolsCalled = step ? steps.filter((s) => s.parent === step.id && s.tool) : [];

  function moveSelection(event: React.KeyboardEvent) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const index = steps.findIndex((s) => s.id === selected);
    const next = steps[Math.min(steps.length - 1, Math.max(0, index + (event.key === "ArrowDown" ? 1 : -1)))];
    if (next) {
      onSelect(next.id);
      document.getElementById(`step-${next.id}`)?.focus();
    }
  }

  return (
    <dialog ref={dialog} className={styles.panel} onClose={onClose} aria-labelledby="run-title">
      <div className={styles.panelHead}>
        <h2 id="run-title" className={styles.panelTitle}>
          Déroulé de la réponse
        </h2>
        <button type="button" className={styles.iconButton} onClick={onClose} title="Fermer (Échap)">
          <X size={16} aria-hidden />
          <span className="visually-hidden">Fermer le déroulé</span>
        </button>
      </div>

      <div className={styles.panelBody}>
        <section aria-labelledby="graph-title">
          <h3 id="graph-title" className={styles.panelSection}>
            Agents appelés
          </h3>
          <p className="visually-hidden">{summaryOf(steps, groups)}</p>
          <div className={styles.graphScroll}>
            <FlowGraph steps={steps} active={active} />
          </div>
          {groups.map((group) => (
            <p key={group[0].turn} className={styles.graphNote}>
              Tour <span className="num">{group[0].turn}</span> : {group.map((s) => AGENTS[s.agent]).join(" puis ")}, demandés
              ensemble, exécutés l’une après l’autre.
            </p>
          ))}
        </section>

        <section aria-labelledby="waterfall-title">
          <h3 id="waterfall-title" className={styles.panelSection}>
            Chronologie <span className="num">{fmt.duration(total)}</span>
          </h3>
          {steps.length === 0 ? (
            <p className={styles.graphNote}>Les étapes s’afficheront dès que l’orchestrateur commence.</p>
          ) : (
            <ul className={styles.waterfall} role="listbox" aria-label="Étapes" onKeyDown={moveSelection}>
              {steps.map((s) => (
                <li
                  key={s.id}
                  id={`step-${s.id}`}
                  role="option"
                  aria-selected={s.id === selected}
                  tabIndex={s.id === selected || (!selected && s === steps[0]) ? 0 : -1}
                  className={styles.wfRow}
                  data-depth={s.parent ? 1 : 0}
                  data-state={s.status}
                  onClick={() => onSelect(s.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelect(s.id);
                    }
                  }}
                >
                  <span className={styles.wfLabel}>{stepName(s)}</span>
                  <span className={styles.wfTrack} aria-hidden>
                    <span
                      className={styles.wfBar}
                      style={{
                        left: `${(s.started_ms / total) * 100}%`,
                        width: `max(3px, ${((end(s) - s.started_ms) / total) * 100}%)`,
                      }}
                    />
                  </span>
                  <span className={`${styles.wfTime} num`}>{fmt.duration(end(s) - s.started_ms)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {step && (
          <section className={styles.stepDetail} aria-labelledby="step-title">
            <h3 id="step-title" className={styles.panelSection}>
              {stepName(step)} <span className="num">{step.id.slice(1)}</span>
            </h3>
            <dl className={styles.facts}>
              <dt>Agent</dt>
              <dd>{AGENTS[step.agent] ?? step.agent}</dd>
              <dt>Durée</dt>
              <dd className="num">{fmt.duration(end(step) - step.started_ms)}</dd>
              <dt>Coût</dt>
              <dd className="num">{cost(step, steps, live)}</dd>
              {step.input && (
                <>
                  <dt>Entrée</dt>
                  <dd className={styles.summary}>{step.input}</dd>
                </>
              )}
              {toolsCalled.length > 0 && (
                <>
                  <dt>Outils appelés</dt>
                  <dd>{toolsCalled.map((s) => TOOLS[s.tool!] ?? s.tool).join(", ")}</dd>
                </>
              )}
              {step.output && (
                <>
                  <dt>Sortie</dt>
                  <dd className={styles.summary}>{step.output}</dd>
                </>
              )}
              {!step.input && !step.output && (
                <>
                  <dt>Contenu</dt>
                  <dd>
                    {live
                      ? "Entrée et sortie résumées arrivent avec la réponse."
                      : step.tool
                        ? "Aucun contenu."
                        : "Un tour de modèle : il lit les résultats et décide de la suite."}
                  </dd>
                </>
              )}
            </dl>
            {produced.map((n) =>
              n.sql ? (
                <pre key={n.number} className={styles.code} translate="no">
                  {n.sql}
                </pre>
              ) : null,
            )}
            {produced.length > 0 && (
              <p className={styles.graphNote}>
                Notes produites :{" "}
                {produced.map((n) => (
                  <span key={n.number} className={styles.pastille} data-note={n.number}>
                    {n.number}
                  </span>
                ))}
              </p>
            )}
          </section>
        )}
      </div>
    </dialog>
  );
}
