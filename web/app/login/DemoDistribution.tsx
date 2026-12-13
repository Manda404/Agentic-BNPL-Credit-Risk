"use client";

import { useEffect, useState } from "react";
import styles from "./login.module.css";

// Demo data only: two smooth densities and made-up applications. Nothing real is served
// before sign-in.
const W = 440;
const H = 150;
const THRESHOLD = 0.276;
const MAX_DOTS = 28;
// The marker visits these applications in turn; 106 matches the typed demo answer.
const APPLICATIONS = [
  { id: 106, pd: 0.587 },
  { id: 58, pd: 0.142 },
  { id: 24, pd: 0.431 },
  { id: 311, pd: 0.231 },
];

function density(x: number, mean: number, spread: number, weight: number) {
  return weight * Math.exp(-((x - mean) ** 2) / (2 * spread ** 2));
}
const repaid = (x: number) => density(x, 0.19, 0.09, 1);
const defaulted = (x: number) => density(x, 0.52, 0.14, 0.62);
const top = (x: number) => Math.max(repaid(x), defaulted(x));

const px = (x: number) => 8 + x * (W - 16);
const py = (y: number) => H - 6 - y * (H - 24);
const decimal = (x: number) => x.toFixed(3).replace(".", ",");

function area(f: (x: number) => number) {
  const points = Array.from({ length: 81 }, (_, i) => i / 80).map((x) => `${px(x).toFixed(1)},${py(f(x)).toFixed(1)}`);
  return {
    line: `M${points.join("L")}`,
    fill: `M${px(0)},${py(0)}L${points.join("L")}L${px(1)},${py(0)}Z`,
  };
}
const REPAID = area(repaid);
const DEFAULTED = area(defaulted);

/** One draw from the mixture of the two curves (Box-Muller), kept inside [0.01, 0.99]. */
function sample() {
  const bad = Math.random() < 0.3;
  const z = Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
  const x = bad ? 0.52 + 0.14 * z : 0.19 + 0.09 * z;
  return Math.min(0.99, Math.max(0.01, x));
}

type Dot = { id: number; x: number; row: number };

export default function DemoDistribution() {
  const [index, setIndex] = useState(0);
  const [dots, setDots] = useState<Dot[]>([]);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let id = 0;
    const rain = window.setInterval(() => {
      id += 1;
      const dot = { id, x: sample(), row: id % 3 };
      setDots((all) => [...all.slice(-(MAX_DOTS - 1)), dot]);
    }, 450);
    const move = window.setInterval(() => setIndex((i) => (i + 1) % APPLICATIONS.length), 3200);
    return () => {
      window.clearInterval(rain);
      window.clearInterval(move);
    };
  }, []);

  const application = APPLICATIONS[index];
  const above = application.pd > THRESHOLD;
  const ax = px(application.pd);
  const ay = py(top(application.pd));
  // Keep the label inside the chart when the marker is on the right.
  const flip = application.pd > 0.7;
  // Near the threshold the label goes under the point, clear of « seuil 0,276 ».
  const below = application.pd < 0.4;

  return (
    <figure className={styles.card}>
      <figcaption className={styles.cardTitle}>Distribution des probabilités de défaut</figcaption>
      <svg
        className={styles.chart}
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="Deux courbes : les prêts remboursés groupés vers 0,2, les défauts vers 0,5. Seuil à 0,276. Les demandes au-dessus du seuil sont jugées à risque."
      >
        <line x1={px(0)} x2={px(1)} y1={py(0)} y2={py(0)} className={styles.axis} />
        <path d={REPAID.fill} fill="var(--blue)" fillOpacity={0.17} className={styles.fadeIn} />
        <path d={REPAID.line} pathLength={1} fill="none" stroke="var(--blue)" strokeWidth={1.5} className={styles.draw} />
        <path d={DEFAULTED.fill} fill="var(--risk)" fillOpacity={0.17} className={styles.fadeIn} />
        <path
          d={DEFAULTED.line}
          pathLength={1}
          fill="none"
          stroke="var(--risk)"
          strokeWidth={1.5}
          className={styles.draw}
          style={{ animationDelay: "250ms" }}
        />

        {dots.map((dot) => (
          <circle
            key={dot.id}
            cx={px(dot.x)}
            cy={py(0) - 4 - dot.row * 4}
            r={2}
            fill={dot.x > THRESHOLD ? "var(--risk)" : "var(--blue)"}
            className={styles.drop}
          />
        ))}

        <line
          x1={px(THRESHOLD)}
          x2={px(THRESHOLD)}
          y1={10}
          y2={py(0)}
          stroke="var(--threshold)"
          strokeWidth={1.5}
          strokeDasharray="4 4"
          className={styles.lower}
        />
        <text x={px(THRESHOLD) + 6} y={18} className={styles.chartLabel} fill="var(--threshold)">
          seuil 0,276
        </text>

        <g className={styles.marker} style={{ transform: `translate(${ax}px, ${ay}px)` }}>
          <circle r={6} fill={above ? "var(--risk)" : "var(--accent)"} className={styles.halo} />
          <circle r={4.5} fill={above ? "var(--risk)" : "var(--accent)"} />
          <text
            x={flip ? -10 : 10}
            y={below ? 18 : -8}
            textAnchor={flip ? "end" : "start"}
            className={styles.chartLabel}
            fill={above ? "var(--risk)" : "var(--accent)"}
          >
            demande {application.id} · {decimal(application.pd)}
          </text>
        </g>
      </svg>
      <ul className={styles.legend} aria-hidden>
        <li>
          <span style={{ background: "var(--blue)" }} /> Prêts remboursés
        </li>
        <li>
          <span style={{ background: "var(--risk)" }} /> Défauts
        </li>
        <li>
          <span className={styles.legendDash} /> Seuil de décision
        </li>
      </ul>
    </figure>
  );
}
