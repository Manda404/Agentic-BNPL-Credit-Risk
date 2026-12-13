import type { Note } from "@/lib/types";
import { fmt } from "./labels";
import styles from "./workspace.module.css";

const ACTIONS: Record<string, string> = {
  accept: "accepter",
  approve: "accepter",
  reject: "refuser",
  counter_offer: "contre-offre",
  manual_review: "revue manuelle",
};

/** The proposed decision, from the note that gave the PD and threshold. Shown only
 * when such a note exists. */
export default function DecisionCard({ note }: { note: Note }) {
  const { pd = 0, threshold = 0, recommended_action, risk_band, application_id } = note.data ?? {};
  const risky = pd >= threshold;
  const gap = pd - threshold;
  return (
    <section className={styles.decision} data-risky={risky || undefined} aria-labelledby="decision-title">
      <div className={styles.decisionHead}>
        <h3 id="decision-title" className={styles.cardTitle}>
          Décision proposée
        </h3>
        <span className={styles.badge}>{risky ? "À risque" : "Acceptable"}</span>
      </div>
      <p className={styles.pd}>
        <span className="num">{fmt.pd(pd)}</span>
        <span className={styles.pdLabel}>
          probabilité de défaut
          {application_id !== undefined && (
            <>
              , demande <span className="num">{application_id}</span>
            </>
          )}
        </span>
      </p>
      <p className={styles.gapLine}>
        <span className="num">{fmt.signed(gap)}</span> {gap >= 0 ? "au-dessus" : "en dessous"} du seuil{" "}
        <span className="num">{fmt.pd(threshold)}</span>
      </p>
      <div
        className={styles.gauge}
        role="img"
        aria-label={`Probabilité ${fmt.pd(pd)} sur une échelle de 0 à 1, seuil à ${fmt.pd(threshold)}`}
      >
        <span className={styles.gaugeFill} style={{ width: `${Math.min(100, pd * 100)}%` }} />
        <span className={styles.gaugeThreshold} style={{ left: `${threshold * 100}%` }} />
      </div>
      <div className={styles.gaugeScale} aria-hidden>
        <span className="num">0</span>
        <span className="num">1</span>
      </div>
      <p className={styles.decisionFoot}>
        {recommended_action && <>Action recommandée : {ACTIONS[recommended_action] ?? recommended_action}. </>}
        {risk_band && <>Classe {risk_band}. </>}
        Source{" "}
        <button type="button" className={styles.pastilleButton} data-note={note.number} data-kind="figure">
          {note.number}
          <span className="visually-hidden">, note {note.number}</span>
        </button>
      </p>
    </section>
  );
}
