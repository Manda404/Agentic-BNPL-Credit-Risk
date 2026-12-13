"use client";

import { useEffect, useState } from "react";
import type { Portfolio } from "@/lib/types";
import { fmt } from "./labels";
import styles from "./workspace.module.css";

const monthName = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });
const month = (m: string) => monthName.format(new Date(`${m}-01T00:00:00Z`));

/** Months apart, e.g. "2023-06" to "2024-07" is 13. */
function gap(a: string, b: string) {
  const [ya, ma] = a.split("-").map(Number);
  const [yb, mb] = b.split("-").map(Number);
  return (yb - ya) * 12 + (mb - ma);
}

/** A 12-month line; broken where a month is missing or has no value. Decorative: the
 * figure it supports is written next to it. */
function Sparkline({ months, values }: { months: string[]; values: (number | null)[] }) {
  const W = 120;
  const H = 32;
  const known = values.filter((v): v is number => v !== null);
  if (known.length === 0) return null;
  const lo = Math.min(...known);
  const hi = Math.max(...known);
  const x = (i: number) => (months.length === 1 ? W / 2 : 2 + (i / (months.length - 1)) * (W - 4));
  const y = (v: number) => (hi === lo ? H / 2 : H - 3 - ((v - lo) / (hi - lo)) * (H - 6));
  const segments: string[][] = [];
  values.forEach((v, i) => {
    const breaks = v === null || (i > 0 && gap(months[i - 1], months[i]) > 1) || values[i - 1] === null;
    if (v === null) return;
    if (breaks || segments.length === 0) segments.push([]);
    segments[segments.length - 1].push(`${x(i).toFixed(1)},${y(v).toFixed(1)}`);
  });
  const last = values.length - 1 - [...values].reverse().findIndex((v) => v !== null);
  return (
    <svg className={styles.spark} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      {segments.map((points, i) =>
        points.length > 1 ? (
          <polyline key={i} points={points.join(" ")} fill="none" />
        ) : (
          <circle key={i} cx={points[0].split(",")[0]} cy={points[0].split(",")[1]} r={1.5} className={styles.sparkDot} />
        ),
      )}
      <circle cx={x(last)} cy={y(values[last]!)} r={3} className={styles.sparkNow} />
    </svg>
  );
}

function lastKnown(values: (number | null)[]) {
  for (let i = values.length - 1; i >= 0; i--) if (values[i] !== null) return i;
  return -1;
}

function Tile({
  title,
  value,
  detail,
  months,
  values,
}: {
  title: string;
  value: string | null;
  detail: string;
  months: string[];
  values: (number | null)[];
}) {
  return (
    <li className={styles.tile}>
      <p className={styles.tileTitle}>{title}</p>
      {value === null ? (
        <>
          <p className={styles.tileEmpty}>Indisponible</p>
          <p className={styles.tileDetail}>{detail}</p>
        </>
      ) : (
        <>
          <div className={styles.tileRow}>
            <p className={`${styles.tileValue} num`}>{value}</p>
            <Sparkline months={months} values={values} />
          </div>
          <p className={styles.tileDetail}>{detail}</p>
        </>
      )}
    </li>
  );
}

/** Three indicators from GET /api/portfolio, only figures the database gave. */
export default function PortfolioTiles() {
  const [state, setState] = useState<{ data?: Portfolio; error?: string } | null>(null);
  useEffect(() => {
    fetch("/api/portfolio")
      .then(async (r) => {
        const body = await r.json().catch(() => ({}));
        setState(r.ok ? { data: body } : { error: typeof body.detail === "string" ? body.detail : `Erreur ${r.status}.` });
      })
      .catch(() => setState({ error: "Le serveur web ne répond pas." }));
  }, []);

  if (!state) {
    return (
      <ul className={styles.tiles} aria-busy="true" aria-label="Indicateurs du portefeuille">
        {[0, 1, 2].map((i) => (
          <li key={i} className={styles.tile}>
            <span className={styles.skeletonLine} style={{ width: "60%" }} />
            <span className={styles.skeletonBlock} />
          </li>
        ))}
      </ul>
    );
  }
  const d = state.data;
  if (!d) {
    const reason = state.error ?? "";
    return (
      <ul className={styles.tiles} aria-label="Indicateurs du portefeuille">
        <Tile title="Demandes du mois" value={null} detail={reason} months={[]} values={[]} />
        <Tile title="Taux d’acceptation au seuil" value={null} detail={reason} months={[]} values={[]} />
        <Tile title="Taux de défaut observé" value={null} detail={reason} months={[]} values={[]} />
      </ul>
    );
  }
  const n = d.months.length - 1;
  const a = lastKnown(d.acceptance_rate);
  const f = lastKnown(d.default_rate);
  const hole = d.months.some((m, i) => i > 0 && gap(d.months[i - 1], m) > 1);
  const span = `${month(d.months[0])} à ${month(d.months[n])}${hole ? ", avec des mois manquants" : ""}`;
  return (
    <ul className={styles.tiles} aria-label={`Indicateurs du portefeuille, courbes de ${span}`}>
      <Tile
        title="Demandes du mois"
        value={n >= 0 ? fmt.count(d.applications[n]) : null}
        detail={n >= 0 ? `${month(d.months[n])}` : "Aucune demande dans la base."}
        months={d.months}
        values={d.applications}
      />
      <Tile
        title="Taux d’acceptation au seuil"
        value={a >= 0 ? fmt.percent(d.acceptance_rate[a]!) : null}
        detail={
          a >= 0
            ? `dont ${fmt.percent(d.review_rate[a] ?? 0)} en revue, sur ${fmt.count(d.scored[a])} demandes notées en ${month(d.months[a])}`
            : "Aucune demande notée par le modèle : lancez make db-score."
        }
        months={d.months}
        values={d.acceptance_rate}
      />
      <Tile
        title="Taux de défaut observé"
        value={f >= 0 ? fmt.percent(d.default_rate[f]!) : null}
        detail={
          f >= 0
            ? `sur ${fmt.count(d.matured[f])} prêts échus, ${month(d.months[f])}`
            : "Aucun prêt échu : le taux n’est pas encore observable."
        }
        months={d.months}
        values={d.default_rate}
      />
    </ul>
  );
}
