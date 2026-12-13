import type { Note } from "@/lib/types";
import { FEATURES, fmt } from "./labels";
import styles from "./workspace.module.css";

const value = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });
const show = (v: unknown) => (typeof v === "number" ? value.format(v) : String(v ?? "—"));

type Row = { label: string; detail?: string; from: number; to: number; kind: "base" | "up" | "down" | "end" };

/** From the base value to the model's score, in log-odds: what each feature added. The PD
 * itself is in the decision card next to it (a waterfall adds up in log-odds, not in PD). */
export default function ShapWaterfall({ note }: { note: Note }) {
  const data = note.data!;
  const base = data.base_value!;
  const rows: Row[] = [{ label: "Valeur de base", from: base, to: base, kind: "base" }];
  let at = base;
  for (const c of data.shap_contributions ?? []) {
    rows.push({
      label: FEATURES[c.feature] ?? c.feature,
      detail: show(c.feature_value),
      from: at,
      to: at + c.contribution,
      kind: c.contribution >= 0 ? "up" : "down",
    });
    at += c.contribution;
  }
  const other = data.other_contribution ?? 0;
  rows.push({ label: "Autres variables", from: at, to: at + other, kind: other >= 0 ? "up" : "down" });
  at += other;
  rows.push({ label: "Score du modèle", from: at, to: at, kind: "end" });

  const values = rows.flatMap((r) => [r.from, r.to]);
  const pad = 0.08 * (Math.max(...values) - Math.min(...values) || 1);
  const min = Math.min(...values, 0) - pad;
  const max = Math.max(...values, 0) + pad;
  const x = (v: number) => ((v - min) / (max - min)) * 100;
  const ticks = [min + pad, 0, max - pad].filter((t, i, all) => all.findIndex((u) => Math.abs(u - t) < (max - min) / 8) === i);

  return (
    <section className={styles.shap} aria-labelledby="shap-title">
      <div className={styles.decisionHead}>
        <h3 id="shap-title" className={styles.cardTitle}>
          Ce qui a fait le score
        </h3>
        <button type="button" className={styles.pastilleButton} data-note={note.number} data-kind="figure">
          {note.number}
          <span className="visually-hidden">, source : note {note.number}</span>
        </button>
      </div>
      <div className={styles.shapRows} aria-hidden>
        {rows.map((r, i) => (
          <div key={i} className={styles.shapRow} data-kind={r.kind}>
            <span className={styles.shapLabel}>
              {r.label}
              {r.detail && <span className="num"> {r.detail}</span>}
            </span>
            <span className={styles.shapTrack}>
              <span className={styles.shapZero} style={{ left: `${x(0)}%` }} />
              {r.kind === "base" || r.kind === "end" ? (
                <span className={styles.shapMark} style={{ left: `${x(r.to)}%` }} />
              ) : (
                <span
                  className={styles.shapBar}
                  style={{ left: `${x(Math.min(r.from, r.to))}%`, width: `max(2px, ${Math.abs(x(r.to) - x(r.from))}%)` }}
                />
              )}
            </span>
            <span className={`${styles.shapValue} num`}>
              {r.kind === "base" || r.kind === "end" ? fmt.signed(r.to).replace("+", "") : fmt.signed(r.to - r.from)}
            </span>
          </div>
        ))}
      </div>
      <div className={styles.shapAxis} aria-hidden>
        <span className={styles.shapAxisTicks}>
          {ticks.map((t) => (
            <span key={t} className="num" style={{ left: `${x(t)}%` }}>
              {value.format(t)}
            </span>
          ))}
        </span>
        <span className={styles.shapAxisLabel}>contribution (log-odds)</span>
      </div>
      <table className="visually-hidden">
        <caption>Contributions au score, en log-odds</caption>
        <thead>
          <tr>
            <th scope="col">Variable</th>
            <th scope="col">Valeur</th>
            <th scope="col">Contribution</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              <th scope="row">{r.label}</th>
              <td>{r.detail ?? ""}</td>
              <td>{r.kind === "base" || r.kind === "end" ? fmt.signed(r.to) : fmt.signed(r.to - r.from)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
