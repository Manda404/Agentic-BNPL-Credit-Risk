import styles from "./login.module.css";

// Static demo data: two smooth densities, drawn once on the server. Nothing real is
// served before sign-in.
const W = 440;
const H = 150;
const THRESHOLD = 0.276;
const APPLICATION = 0.587;

function density(x: number, mean: number, spread: number, weight: number) {
  return weight * Math.exp(-((x - mean) ** 2) / (2 * spread ** 2));
}
const repaid = (x: number) => density(x, 0.19, 0.09, 1);
const defaulted = (x: number) => density(x, 0.52, 0.14, 0.62);

const px = (x: number) => 8 + x * (W - 16);
const py = (y: number) => H - 6 - y * (H - 24);

function area(f: (x: number) => number) {
  const points = Array.from({ length: 81 }, (_, i) => i / 80).map((x) => `${px(x).toFixed(1)},${py(f(x)).toFixed(1)}`);
  return {
    line: `M${points.join("L")}`,
    fill: `M${px(0)},${py(0)}L${points.join("L")}L${px(1)},${py(0)}Z`,
  };
}
const REPAID = area(repaid);
const DEFAULTED = area(defaulted);

export default function DemoDistribution() {
  const ax = px(APPLICATION);
  const ay = py(defaulted(APPLICATION));
  return (
    <figure className={styles.card}>
      <figcaption className={styles.cardTitle}>Distribution des probabilités de défaut</figcaption>
      <svg
        className={styles.chart}
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="Deux courbes : les prêts remboursés groupés vers 0,2, les défauts vers 0,5. Seuil à 0,276. La demande 106, à 0,587, est au-dessus du seuil."
      >
        <line x1={px(0)} x2={px(1)} y1={py(0)} y2={py(0)} className={styles.axis} />
        <path d={REPAID.fill} fill="var(--blue)" fillOpacity={0.17} />
        <path d={REPAID.line} fill="none" stroke="var(--blue)" strokeWidth={1.5} />
        <path d={DEFAULTED.fill} fill="var(--risk)" fillOpacity={0.17} />
        <path d={DEFAULTED.line} fill="none" stroke="var(--risk)" strokeWidth={1.5} />
        <line
          x1={px(THRESHOLD)}
          x2={px(THRESHOLD)}
          y1={10}
          y2={py(0)}
          stroke="var(--threshold)"
          strokeWidth={1.5}
          strokeDasharray="4 4"
        />
        <text x={px(THRESHOLD) + 6} y={18} className={styles.chartLabel} fill="var(--threshold)">
          seuil 0,276
        </text>
        <circle cx={ax} cy={ay} r={6} fill="var(--accent)" className={styles.halo} />
        <circle cx={ax} cy={ay} r={4.5} fill="var(--accent)" />
        <text x={ax + 10} y={ay - 8} className={styles.chartLabel} fill="var(--accent)">
          demande 106 · 0,587
        </text>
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
