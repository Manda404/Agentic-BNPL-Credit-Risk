import Logo from "@/components/Logo";
import ThemeToggle from "@/components/ThemeToggle";
import { Check } from "lucide-react";
import DemoAgents from "./DemoAgents";
import LoginForm from "./LoginForm";
import { LoginModeProvider, ModeSwitch } from "./LoginMode";
import styles from "./login.module.css";

const GUARDS = [
  {
    title: "Aucun chiffre sans outil",
    text: "Chaque nombre de la réponse vient d’une requête ou du modèle, et sa source s’ouvre en un clic.",
  },
  { title: "Base en lecture seule", text: "Les agents lisent les données, sans jamais pouvoir les modifier." },
  {
    title: "L’agent recommande, vous validez",
    text: "Les agents proposent une décision chiffrée ; rien ne part sans votre accord.",
  },
  {
    title: "Chaque étape journalisée",
    text: "Chaque question et chaque outil appelé sont enregistrés à votre nom.",
  },
];

/** Server-rendered page: only the form, the mode switch and the agents demo run on the client. */
export default function LoginPage() {
  return (
    <div className={styles.page}>
      <LoginModeProvider>
        <div className={styles.shell}>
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
            <span className={styles.topActions}>
              <ModeSwitch className={styles.switch} />
              <ThemeToggle className={styles.themeButton} />
            </span>
          </header>

          <main id="contenu" className={styles.main}>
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
            </div>

            <section className={styles.panel} aria-labelledby="demo-title">
              <h2 id="demo-title" className="visually-hidden">
                Illustration, sur des données de démonstration
              </h2>
              <DemoAgents />
            </section>

            <ul className={styles.guards} aria-label="Garde-fous">
              {GUARDS.map((guard) => (
                <li key={guard.title}>
                  <Check size={16} strokeWidth={2.5} aria-hidden />
                  <span>
                    <strong className={styles.guardTitle}>{guard.title}</strong>
                    <span className={styles.guardText}>{guard.text}</span>
                  </span>
                </li>
              ))}
            </ul>
          </main>
        </div>
      </LoginModeProvider>
    </div>
  );
}
