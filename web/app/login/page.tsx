"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogIn, UserPlus } from "lucide-react";
import styles from "./login.module.css";

export default function LoginPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [creating, setCreating] = useState(false);

  // onSubmit, not a form action: an action would clear the name after a failed attempt.
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (creating && form.get("password") !== form.get("confirm")) {
      setError("Les deux mots de passe sont différents.");
      return;
    }
    setPending(true);
    setError(null);
    const response = await fetch("/api/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: form.get("name"), password: form.get("password"), create: creating }),
    }).catch(() => null);
    if (!response) {
      setError("Le serveur web ne répond pas. Réessayez.");
      setPending(false);
      return;
    }
    if (response.ok) {
      router.replace("/");
      return;
    }
    const body = await response.json().catch(() => ({}));
    setError(typeof body.detail === "string" ? body.detail : "Connexion impossible. Réessayez.");
    setPending(false);
  }

  return (
    <div className={styles.page}>
      <section className={styles.cover} aria-label="Copilote crédit">
        <h1 className={styles.brand}>Copilote crédit</h1>
        <p className={styles.lead}>
          Posez vos questions sur les clients, les demandes, le risque et les campagnes de relance.
        </p>
        <dl className={styles.facts}>
          <div>
            <dt>Chaque chiffre</dt>
            <dd>renvoie à la note qui le source : agent, requête, version du modèle.</dd>
          </div>
          <div>
            <dt>Chaque question</dt>
            <dd>est journalisée sous votre nom dans le registre d&apos;audit.</dd>
          </div>
          <div>
            <dt>Chaque décision</dt>
            <dd>reste la vôtre : les agents recommandent et préparent des brouillons.</dd>
          </div>
        </dl>
      </section>

      <main className={styles.formSide}>
        <form onSubmit={submit} className={styles.form}>
          <h2 className={styles.title}>{creating ? "Créer un compte" : "Connexion"}</h2>
          <label className={styles.field}>
            <span>Nom</span>
            <input name="name" autoComplete="username" required autoFocus />
          </label>
          <label className={styles.field}>
            <span>Mot de passe</span>
            <input
              name="password"
              type="password"
              autoComplete={creating ? "new-password" : "current-password"}
              minLength={creating ? 12 : undefined}
              aria-describedby={creating ? "password-rule" : undefined}
              required
            />
            {creating && (
              <small id="password-rule" className={styles.rule}>
                12 caractères au moins.
              </small>
            )}
          </label>
          {creating && (
            <label className={styles.field}>
              <span>Confirmer le mot de passe</span>
              <input name="confirm" type="password" autoComplete="new-password" required />
            </label>
          )}
          {error && (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}
          <button type="submit" className={styles.submit} disabled={pending}>
            {creating ? <UserPlus size={17} aria-hidden /> : <LogIn size={17} aria-hidden />}
            {pending ? "Un instant…" : creating ? "Créer le compte et entrer" : "Se connecter"}
          </button>
          <p className={styles.help}>
            {creating ? "Déjà un compte ?" : "Pas encore de compte ?"}{" "}
            <button
              type="button"
              className={styles.switch}
              onClick={() => {
                setCreating(!creating);
                setError(null);
              }}
            >
              {creating ? "Se connecter" : "Créer un compte"}
            </button>
          </p>
        </form>
      </main>
    </div>
  );
}
