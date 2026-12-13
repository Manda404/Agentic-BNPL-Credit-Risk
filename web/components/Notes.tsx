"use client";

import { motion } from "motion/react";
import { CircleAlert, FlaskConical, Workflow } from "lucide-react";
import type { Note, Table } from "@/lib/types";
import { AGENTS, TOOLS, callRanks, places } from "./labels";
import styles from "./workspace.module.css";

const number = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 4 });
const count = new Intl.NumberFormat("fr-FR");

function cell(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "number") return number.format(value);
  return String(value);
}

function NoteTable({ table }: { table: Table }) {
  const shown = table.rows.slice(0, 50);
  return (
    <details className={styles.fold}>
      <summary>
        Tableau, {count.format(table.total_rows)} ligne{table.total_rows > 1 ? "s" : ""}
      </summary>
      <div className={styles.noteTable}>
        <table>
          <thead>
            <tr>
              {table.columns.map((c) => (
                <th key={c} scope="col" translate="no">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((row, i) => (
              <tr key={i}>
                {row.map((v, j) => (
                  <td key={j} data-number={typeof v === "number" || undefined}>
                    {cell(v)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {table.rows.length > shown.length && (
          <p className={styles.more}>Les {shown.length} premières lignes sont affichées.</p>
        )}
      </div>
    </details>
  );
}

/** One numbered note per tool call. Hover and focus are handled by the shell (data-note). */
export default function Notes({ notes, onOpenStep }: { notes: Note[]; onOpenStep: (step: string) => void }) {
  if (notes.length === 0) {
    return <p className={styles.notesEmpty}>Aucun outil n’a été appelé pour cette réponse.</p>;
  }
  const ranks = callRanks(notes);
  return (
    <ol className={styles.notes}>
      {notes.map((n, i) => (
        <motion.li
          key={n.number}
          id={`note-${n.number}`}
          className={styles.note}
          data-note={n.number}
          data-error={n.error ? true : undefined}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.2, delay: 0.06 + i * 0.03 }}
        >
          <button
            type="button"
            className={styles.noteCall}
            data-note={n.number}
            data-kind="note"
            aria-label={`Note ${n.number} : montrer ses chiffres dans la réponse`}
          >
            {n.number}
          </button>
          <div className={styles.noteBody}>
            <div className={styles.noteHead}>
              <p className={styles.noteAgent}>
                {AGENTS[n.agent] ?? n.agent}
                {ranks.has(n.number) && (
                  <span className={styles.noteRank}>
                    , {n.tool === "run_select" ? "recherche" : "appel"}{" "}
                    <span className="num">{ranks.get(n.number)!.rank}</span> sur{" "}
                    <span className="num">{ranks.get(n.number)!.total}</span>
                  </span>
                )}
              </p>
              {n.step && (
                <button
                  type="button"
                  className={styles.stepLink}
                  onClick={() => onOpenStep(n.step!)}
                  title="Voir l’étape qui a produit cette note"
                >
                  <Workflow size={12} aria-hidden />
                  Étape <span className="num">{n.step.slice(1)}</span>
                </button>
              )}
            </div>
            <p className={styles.noteTool}>
              {TOOLS[n.tool] ?? n.tool}{" "}
              <span className="num" translate="no">
                {n.tool}
              </span>
            </p>
            {places(n.source) && <p className={styles.notePlace}>dans {places(n.source)}</p>}
            {n.source && (
              <p className={styles.noteMeta} translate="no">
                {n.source}
              </p>
            )}
            {n.model_version && (
              <p className={styles.noteMeta}>
                Modèle <span translate="no">{n.model_version}</span>
              </p>
            )}
            {n.error && (
              <p className={styles.noteError}>
                <CircleAlert size={14} aria-hidden /> L’appel a échoué : {n.error}
              </p>
            )}
            {n.simulated && (
              <p className={styles.simulated}>
                <FlaskConical size={14} aria-hidden /> Effet simulé : une illustration, pas une mesure
              </p>
            )}
            {n.remarks.length > 0 && (
              <ul className={styles.remarks}>
                {n.remarks.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            )}
            {n.chart && (
              // eslint-disable-next-line @next/next/no-img-element -- PNG proxied by our own route (8 × 4,5 in)
              <img
                className={styles.noteChart}
                src={n.chart}
                width={800}
                height={450}
                loading="lazy"
                alt={`Graphique de la note ${n.number}`}
              />
            )}
            {n.sql && (
              <details className={styles.fold}>
                <summary>Requête SQL</summary>
                <pre className={styles.code} translate="no">
                  {n.sql}
                </pre>
              </details>
            )}
            {n.table && <NoteTable table={n.table} />}
            {Object.keys(n.arguments).length > 0 && !n.sql && (
              <details className={styles.fold}>
                <summary>Paramètres de l’appel</summary>
                <pre className={styles.code} translate="no">
                  {JSON.stringify(n.arguments, null, 2)}
                </pre>
              </details>
            )}
          </div>
        </motion.li>
      ))}
    </ol>
  );
}
