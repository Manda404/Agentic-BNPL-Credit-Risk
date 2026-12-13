import Monogram from "@/components/Monogram";
import ThemeToggle from "@/components/ThemeToggle";
import LoginForm from "./LoginForm";
import styles from "./login.module.css";

/** Server-rendered page: only the form runs on the client. */
export default function LoginPage() {
  return (
    <div className={styles.page}>
      <header className={styles.top}>
        <span className={styles.brand}>
          <Monogram size={30} />
          Copilote crédit
        </span>
        <ThemeToggle className={styles.themeButton} />
      </header>

      <main id="contenu" className={styles.main}>
        <LoginForm />

        <section className={styles.specimen} aria-labelledby="specimen-title">
          <h2 id="specimen-title" className={styles.specimenTitle}>
            Chaque chiffre renvoie à sa source
          </h2>
          <p className={styles.specimenLead}>
            Survolez le chiffre : sa note s’éclaire. Exemple de réponse, sur des données de démonstration.
          </p>
          <div className={styles.sample}>
            <p className={styles.sampleText}>
              La demande 106 est à risque : sa probabilité de défaut est de{" "}
              <span className={styles.sampleFigure}>
                0,587<span className={styles.samplePill}>1</span>
              </span>
              , au-dessus du seuil de décision de{" "}
              <span className={styles.sampleFigure}>
                0,276<span className={styles.samplePill}>1</span>
              </span>
              .
            </p>
            <div className={styles.sampleNote}>
              <span className={styles.sampleCall}>1</span>
              <span>
                <span className={styles.sampleAgent}>Agent explicabilité</span>
                <span className={styles.sampleMeta}>Explication d’une demande</span>
                <span className={styles.sampleMeta}>
                  Modèle <span translate="no">2026-12-08_222133</span>
                </span>
              </span>
            </div>
          </div>
          <ul className={styles.facts}>
            <li>Chaque question est journalisée à votre nom.</li>
            <li>Les agents recommandent et préparent des brouillons ; la décision reste la vôtre.</li>
          </ul>
        </section>
      </main>
    </div>
  );
}
