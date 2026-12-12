"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogIn } from "lucide-react";
import styles from "./login.module.css";

export default function LoginPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  // onSubmit, not a form action: an action would clear the name after a failed attempt.
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(null);
    const response = await fetch("/api/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: form.get("name"), password: form.get("password") }),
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
          <h2 className={styles.title}>Connexion</h2>
          <label className={styles.field}>
            <span>Nom</span>
            <input name="name" autoComplete="username" required autoFocus />
          </label>
          <label className={styles.field}>
            <span>Mot de passe</span>
            <input name="password" type="password" autoComplete="current-password" required />
          </label>
          {error && (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}
          <button type="submit" className={styles.submit} disabled={pending}>
            <LogIn size={17} aria-hidden />
            {pending ? "Connexion…" : "Se connecter"}
          </button>
          <p className={styles.help}>
            Pas de compte ? Un administrateur l&apos;ajoute avec <code>make app-user NAME=…</code>
          </p>
        </form>
      </main>
    </div>
  );
}
