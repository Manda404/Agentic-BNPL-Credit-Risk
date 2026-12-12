"use client";

import { useEffect, useRef } from "react";
import { CircleAlert, FlaskConical } from "lucide-react";
import type { Note, Table } from "@/lib/types";
import { AGENTS, TOOLS } from "./labels";
import styles from "./workspace.module.css";

type Props = {
  notes: Note[];
  activeNote: number | null;
  revealNote: number | null;
  onNote: (note: number | null) => void;
};

function cell(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "number") return value.toLocaleString("fr-FR", { maximumFractionDigits: 4 });
  return String(value);
}

function NoteTable({ table }: { table: Table }) {
  const shown = table.rows.slice(0, 50);
  return (
    <details className={styles.fold}>
      <summary>
        Tableau · {table.total_rows.toLocaleString("fr-FR")} ligne{table.total_rows > 1 ? "s" : ""}
      </summary>
      <div className={styles.noteTable}>
        <table>
          <thead>
            <tr>
              {table.columns.map((c) => (
                <th key={c} scope="col">{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((row, i) => (
              <tr key={i}>
                {row.map((v, j) => (
                  <td key={j} data-number={typeof v === "number" || undefined}>{cell(v)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {table.rows.length > shown.length && (
          <p className={styles.more}>{shown.length} premières lignes affichées.</p>
        )}
      </div>
    </details>
  );
}

/** One numbered note per tool call, with the same furniture in the same place. */
export default function Notes({ notes, activeNote, revealNote, onNote }: Props) {
  const refs = useRef<Record<number, HTMLElement | null>>({});

  useEffect(() => {
    if (revealNote !== null) refs.current[revealNote]?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [revealNote]);

  if (notes.length === 0) {
    return <p className={styles.notesEmpty}>Aucun outil n&apos;a été appelé pour cette réponse.</p>;
  }

  return (
    <ol className={styles.notes}>
      {notes.map((n) => (
        <li
          key={n.number}
          id={`note-${n.number}`}
          ref={(el) => {
            refs.current[n.number] = el;
          }}
          className={styles.note}
          data-active={activeNote === n.number || undefined}
          data-error={n.error ? true : undefined}
          onMouseEnter={() => onNote(n.number)}
          onMouseLeave={() => onNote(null)}
        >
          <span className={styles.noteNumber}>{n.number}</span>
          <div className={styles.noteBody}>
            <p className={styles.noteTitle}>
              {AGENTS[n.agent] ?? n.agent} · {TOOLS[n.tool] ?? n.tool}
            </p>
            {(n.source || n.model_version) && (
              <p className={styles.noteMeta}>
                {n.source}
                {n.source && n.model_version && " · "}
                {n.model_version && <>modèle {n.model_version}</>}
              </p>
            )}
            {n.error && (
              <p className={styles.noteError}>
                <CircleAlert size={14} aria-hidden /> Échec de l&apos;appel : {n.error}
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
              // eslint-disable-next-line @next/next/no-img-element -- served by our own route, already sized
              <img className={styles.noteChart} src={n.chart} alt={`Graphique de la note ${n.number}`} />
            )}
            {n.sql && (
              <details className={styles.fold}>
                <summary>Requête SQL</summary>
                <pre className={styles.sql}>{n.sql}</pre>
              </details>
            )}
            {n.table && <NoteTable table={n.table} />}
            {Object.keys(n.arguments).length > 0 && !n.sql && (
              <details className={styles.fold}>
                <summary>Paramètres de l&apos;appel</summary>
                <pre className={styles.sql}>{JSON.stringify(n.arguments, null, 2)}</pre>
              </details>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}
