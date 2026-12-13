"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LogIn, UserPlus } from "lucide-react";
import styles from "./login.module.css";

type FieldError = { field: "name" | "password" | "confirm" | null; message: string };

export default function LoginForm() {
  const router = useRouter();
  const [error, setError] = useState<FieldError | null>(null);
  const [pending, setPending] = useState(false);
  const [creating, setCreating] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  // Focus the name only with a mouse or trackpad: on phones it would pop the keyboard.
  useEffect(() => {
    if (matchMedia("(pointer: fine)").matches) form.current?.querySelector<HTMLInputElement>("#name")?.focus();
  }, []);

  function fail(field: FieldError["field"], message: string) {
    setError({ field, message });
    requestAnimationFrame(() =>
      form.current?.querySelector<HTMLElement>(field ? `#${field}` : "#form-error")?.focus(),
    );
  }

  // onSubmit, not a form action: an action would clear the name after a failed attempt.
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (creating && data.get("password") !== data.get("confirm")) {
      fail("confirm", "Les deux mots de passe sont différents. Retapez la confirmation.");
      return;
    }
    setPending(true);
    setError(null);
    const response = await fetch("/api/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: data.get("name"), password: data.get("password"), create: creating }),
    }).catch(() => null);
    if (!response) {
      setPending(false);
      fail(null, "Le serveur web ne répond pas. Vérifiez votre connexion, puis réessayez.");
      return;
    }
    if (response.ok) {
      router.replace("/");
      return;
    }
    const body = await response.json().catch(() => ({}));
    const detail = typeof body.detail === "string" ? body.detail : "Connexion impossible. Réessayez.";
    setPending(false);
    if (response.status === 409) fail("name", detail);
    else if (response.status === 401 || /mot de passe/i.test(detail)) fail("password", detail);
    else if (response.status === 400) fail("name", detail);
    else fail(null, detail);
  }

  function describe(field: FieldError["field"], extra?: string) {
    const ids = [extra, error?.field === field ? "form-error" : undefined].filter(Boolean);
    return ids.length ? ids.join(" ") : undefined;
  }

  return (
    <form ref={form} onSubmit={submit} className={styles.form}>
      <h1 className={styles.title}>{creating ? "Créer un compte" : "Connexion"}</h1>
      <p className={styles.intro}>
        {creating
          ? "Choisissez votre nom d’analyste : il signera chaque question dans le registre d’audit."
          : "Entrez le nom et le mot de passe de votre compte d’analyste."}
      </p>

      <div className={styles.field}>
        <label htmlFor="name">Nom</label>
        <input
          id="name"
          name="name"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
          aria-invalid={error?.field === "name" || undefined}
          aria-describedby={describe("name")}
        />
      </div>
      <div className={styles.field}>
        <label htmlFor="password">Mot de passe</label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete={creating ? "new-password" : "current-password"}
          minLength={creating ? 12 : undefined}
          required
          aria-invalid={error?.field === "password" || undefined}
          aria-describedby={describe("password", creating ? "password-rule" : undefined)}
        />
        {creating && (
          <p id="password-rule" className={styles.rule}>
            12 caractères au moins.
          </p>
        )}
      </div>
      {creating && (
        <div className={styles.field}>
          <label htmlFor="confirm">Confirmer le mot de passe</label>
          <input
            id="confirm"
            name="confirm"
            type="password"
            autoComplete="new-password"
            required
            aria-invalid={error?.field === "confirm" || undefined}
            aria-describedby={describe("confirm")}
          />
        </div>
      )}

      <p id="form-error" className={styles.error} role="alert" tabIndex={-1} hidden={!error}>
        {error?.message}
      </p>

      <button type="submit" className={styles.submit} disabled={pending} aria-busy={pending}>
        {pending ? (
          <span className={styles.spinner} aria-hidden />
        ) : creating ? (
          <UserPlus size={17} aria-hidden />
        ) : (
          <LogIn size={17} aria-hidden />
        )}
        {pending ? "Un instant…" : creating ? "Créer le compte et entrer" : "Se connecter"}
      </button>

      <p className={styles.switchLine}>
        {creating ? "Vous avez déjà un compte ?" : "Pas encore de compte ?"}{" "}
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
  );
}
