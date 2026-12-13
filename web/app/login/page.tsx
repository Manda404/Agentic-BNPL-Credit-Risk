import Logo from "@/components/Logo";
import ThemeToggle from "@/components/ThemeToggle";
import { Check } from "lucide-react";
import DemoAgents from "./DemoAgents";
import LoginForm from "./LoginForm";
import styles from "./login.module.css";

const GUARDS = [
  "Aucun chiffre sans outil",
  "Base en lecture seule",
  "L’agent recommande, vous validez",
  "Chaque étape journalisée",
];

/** Server-rendered page: only the form and the agents demo run on the client. */
export default function LoginPage() {
  return (
    <div className={styles.page}>
      <main id="contenu" className={styles.left}>
        <header className={styles.top}>
          <span className={styles.brand}>
            <Logo size={40} />
            <span className={styles.brandText}>
              <span className={styles.brandName} lang="en">
                BNPL Risk Platform
              </span>
              <span className={styles.brandLine}>Plateforme agentique de gestion du risque crédit</span>
            </span>
          </span>
          <ThemeToggle className={styles.themeButton} />
        </header>

        <div className={styles.hero}>
          <p className={styles.kicker}>
            <span className={styles.live} aria-hidden />4 agents · risque de crédit BNPL
          </p>
          <h1 className={styles.title}>Vos agents analysent. Vous décidez.</h1>
          <p className={styles.sub}>
            Confiez l’analyse à vos agents : ils interrogent les données, évaluent chaque demande et
            justifient leurs résultats. La décision reste la vôtre, avec les preuves sous les yeux.
          </p>
          <LoginForm />
          <ul className={styles.guards} aria-label="Garde-fous">
            {GUARDS.map((guard) => (
              <li key={guard}>
                <Check size={15} strokeWidth={2.5} aria-hidden />
                {guard}
              </li>
            ))}
          </ul>
        </div>

      </main>

      <section className={styles.right} aria-labelledby="demo-title">
        <h2 id="demo-title" className="visually-hidden">
          Illustration, sur des données de démonstration
        </h2>
        <div className={styles.cards}>
          <DemoAgents />
          <p className={styles.demoLabel}>Illustration, données de démonstration</p>
        </div>
      </section>
    </div>
  );
}
