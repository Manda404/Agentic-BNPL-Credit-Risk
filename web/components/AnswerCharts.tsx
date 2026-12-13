"use client";

import type { Note } from "@/lib/types";
import { Chart } from "./Chart";
import { NoteTable } from "./Notes";
import styles from "./workspace.module.css";

/** The visualisation agent's charts, large, under the answer: each with the agent's
 * summary, the values it draws, and its note. A redrawn chart is shown once, as redrawn. */
export default function AnswerCharts({ notes }: { notes: Note[] }) {
  // A chart redrawn from the same result under the same title replaces the earlier one
  // (the agent redraws what it finds unreadable); both stay in the notes.
  const latest = new Map<string, Note>();
  for (const n of notes) if (n.chart && !n.error) latest.set(`${n.source}|${n.data?.chart?.title}`, n);
  const charts = [...latest.values()];
  if (charts.length === 0) return null;
  return (
    <section className={styles.answerCharts} aria-label="Graphiques de l’agent visualisation">
      {charts.map((n) => (
        <div key={n.number} className={styles.answerChart}>
          <Chart src={n.chart!} label={`Graphique de la note ${n.number}`} size="large" />
          {n.data?.chart?.summary && <p className={styles.chartSummary}>{n.data.chart.summary}</p>}
          <div className={styles.chartActions}>
            {n.table && <NoteTable table={n.table} label="Voir les valeurs" />}
            <button
              type="button"
              className={styles.chartNote}
              data-note={n.number}
              data-kind="figure"
              aria-label={`Note ${n.number} : sa source, dans la colonne de droite`}
            >
              Note <span className="num">{n.number}</span>
            </button>
          </div>
        </div>
      ))}
    </section>
  );
}
