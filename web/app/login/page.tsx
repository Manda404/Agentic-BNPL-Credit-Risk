import Logo from "@/components/Logo";
import ThemeToggle from "@/components/ThemeToggle";
import DemoAnswer from "./DemoAnswer";
import DemoDistribution from "./DemoDistribution";
import LoginForm from "./LoginForm";
import styles from "./login.module.css";

/** Server-rendered page: only the form and the demo sentence run on the client. */
export default function LoginPage() {
  return (
    <div className={styles.page}>
      <main id="contenu" className={styles.left}>
        <header className={styles.top}>
          <span className={styles.brand}>
            <Logo size={30} />
            Copilote crédit
          </span>
          <ThemeToggle className={styles.themeButton} />
        </header>

        <div className={styles.hero}>
          <p className={styles.kicker}>Analyse du risque BNPL</p>
          <h1 className={styles.title}>Chaque chiffre a une source.</h1>
          <p className={styles.sub}>
            Posez une question sur une demande, un client ou le portefeuille. Les agents répondent, et
            chaque chiffre renvoie à la requête ou au modèle qui l’a produit.
          </p>
          <LoginForm />
        </div>

        <p className={styles.notice}>
          Chaque question est journalisée à votre nom. Les agents recommandent ; la décision reste la
          vôtre.
        </p>
      </main>

      <section className={styles.right} aria-labelledby="demo-title">
        <h2 id="demo-title" className="visually-hidden">
          Illustration, sur des données de démonstration
        </h2>
        <div className={styles.cards}>
          <DemoDistribution />
          <DemoAnswer />
          <p className={styles.demoLabel}>Illustration, données de démonstration</p>
        </div>
      </section>
    </div>
  );
}
