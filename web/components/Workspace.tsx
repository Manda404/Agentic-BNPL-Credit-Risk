"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CircleCheck, LogOut, Plus, SendHorizontal, TriangleAlert } from "lucide-react";
import type { Turn } from "@/lib/types";
import Answer from "./Answer";
import Notes from "./Notes";
import { EXAMPLES } from "./labels";
import styles from "./workspace.module.css";

function short(question: string): string {
  return question.length > 42 ? `${question.slice(0, 40).trimEnd()}…` : question;
}

export default function Workspace() {
  const router = useRouter();
  const [user, setUser] = useState<string | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [current, setCurrent] = useState<number | null>(null);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [seen, setSeen] = useState<Set<number>>(new Set());
  const [activeNote, setActiveNote] = useState<number | null>(null);
  const [revealNote, setRevealNote] = useState<number | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    fetch("/api/me")
      .then(async (r) => {
        if (r.status === 401) return router.replace("/login");
        const body = await r.json();
        if (r.ok) setUser(body.user);
        else setError(body.detail);
      })
      .catch(() => setError("Le serveur web ne répond pas."));
  }, [router]);

  useEffect(() => {
    if (pending === null) return;
    const started = Date.now();
    const timer = setInterval(() => setElapsed(Math.round((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [pending]);

  async function ask(question: string) {
    const q = question.trim();
    if (!q || pending !== null) return;
    setPending(q);
    setElapsed(0);
    setError(null);
    setCurrent(null);
    try {
      const r = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q }),
      });
      if (r.status === 401) return router.replace("/login");
      const body = await r.json();
      if (!r.ok) {
        setError(typeof body.detail === "string" ? body.detail : "La question n'a pas pu être traitée.");
        return;
      }
      // One question at a time (pending guard), so `turns` is current here.
      setTurns([...turns, body as Turn]);
      setCurrent(turns.length);
      setDraft("");
    } catch {
      setError("Le serveur web ne répond pas. Vérifiez que npm run dev tourne toujours.");
    } finally {
      setPending(null);
    }
  }

  async function signOut() {
    await fetch("/api/session", { method: "DELETE" });
    router.replace("/login");
  }

  function startOver() {
    setCurrent(null);
    setError(null);
    setDraft("");
    input.current?.focus();
  }

  function onNote(note: number | null, reveal = false) {
    setActiveNote(note);
    if (reveal && note !== null) setRevealNote(note);
  }

  const turn = current === null ? null : turns[current];
  const model = turns
    .flatMap((t) => t.notes)
    .map((n) => n.model_version)
    .findLast(Boolean);

  return (
    <div className={styles.shell}>
      <nav className={styles.rail} aria-label="Session">
        <div className={styles.brand}>
          Copilote crédit
          <span>BNPL{model ? ` · modèle ${model}` : " · analyse du risque"}</span>
        </div>
        <button type="button" className={styles.newQuestion} onClick={startOver}>
          <Plus size={16} aria-hidden /> Nouvelle question
        </button>

        {turns.length > 0 && (
          <section>
            <h2 className={styles.railLabel}>Cette session</h2>
            <ul className={styles.railList}>
              {turns.map((t, i) => (
                <li key={i}>
                  <button
                    type="button"
                    aria-current={i === current || undefined}
                    title={t.question}
                    onClick={() => {
                      setCurrent(i);
                      setError(null);
                    }}
                  >
                    {short(t.question)}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className={styles.railExamples}>
          <h2 className={styles.railLabel}>Exemples</h2>
          <ul className={styles.railList}>
            {EXAMPLES.map((e) => (
              <li key={e.question}>
                <button type="button" title={e.question} onClick={() => setDraft(e.question)}>
                  {e.hint}
                </button>
              </li>
            ))}
          </ul>
        </section>

        <div className={styles.me}>
          {user ? (
            <>
              Connecté : <b>{user}</b>
              <span className={styles.audit}>Chaque question est journalisée dans audit_log.</span>
            </>
          ) : (
            "Connexion…"
          )}
          <button type="button" className={styles.signOut} onClick={signOut}>
            <LogOut size={14} aria-hidden /> Se déconnecter
          </button>
        </div>
      </nav>

      <main className={styles.main}>
        <div className={styles.page} aria-live="polite" aria-busy={pending !== null}>
          {pending !== null ? (
            <>
              <p className="label">Question</p>
              <h1 className={styles.question}>{pending}</h1>
              <p className={styles.working}>
                <span className={styles.pulse} aria-hidden />
                Les agents travaillent… {elapsed} s
              </p>
              <p className={styles.workingHint}>
                Une question qui demande plusieurs agents peut prendre une à deux minutes.
              </p>
            </>
          ) : turn ? (
            <>
              <p className="label">Question</p>
              <h1 className={styles.question}>{turn.question}</h1>
              <Answer markdown={turn.answer} activeNote={activeNote} onNote={onNote} />
              {turn.unsupported.length === 0 ? (
                <p className={styles.check}>
                  <CircleCheck size={15} aria-hidden />
                  Chaque chiffre de cette réponse vient d&apos;un résultat d&apos;outil
                  {turn.cost_usd !== null && (
                    <span className={styles.cost}>
                      · {turn.cost_usd.toLocaleString("fr-FR", { maximumFractionDigits: 4 })} $
                    </span>
                  )}
                </p>
              ) : (
                <div className={styles.alarm} role="alert" data-seen={seen.has(current!) || undefined}>
                  <TriangleAlert size={16} aria-hidden />
                  <div>
                    <p>
                      <b>
                        {turn.unsupported.length === 1
                          ? "Un chiffre n'est rattaché à aucun résultat d'outil"
                          : `${turn.unsupported.length} chiffres ne sont rattachés à aucun résultat d'outil`}
                      </b>{" "}
                      : {turn.unsupported.join(", ")}. Vérifiez-les avant de les reprendre.
                    </p>
                    {!seen.has(current!) && (
                      <button type="button" onClick={() => setSeen((s) => new Set(s).add(current!))}>
                        J&apos;ai vu
                      </button>
                    )}
                  </div>
                </div>
              )}
              {turn.stop_reason && turn.stop_reason !== "end_turn" && (
                <p className={styles.stopped}>
                  Réponse interrompue ({turn.stop_reason}) : elle peut être incomplète.
                </p>
              )}
            </>
          ) : (
            <div className={styles.empty}>
              <p className="label">Nouvelle question</p>
              <h1 className={styles.question}>Que voulez-vous vérifier ?</h1>
              <p className={styles.emptyLead}>
                Les agents interrogent le portefeuille, expliquent un score ou simulent une relance.
                Chaque chiffre de la réponse renvoie à sa note de source.
              </p>
              <ul className={styles.examples}>
                {EXAMPLES.map((e) => (
                  <li key={e.question}>
                    <button type="button" onClick={() => ask(e.question)}>
                      <span>{e.hint}</span>
                      {e.question}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {error && (
            <p className={styles.error} role="alert">
              <TriangleAlert size={16} aria-hidden /> {error}
            </p>
          )}
        </div>

        <form
          className={styles.composer}
          onSubmit={(e) => {
            e.preventDefault();
            ask(draft);
          }}
        >
          <label htmlFor="question" className="visually-hidden">
            Votre question
          </label>
          <textarea
            id="question"
            ref={input}
            rows={2}
            maxLength={2000}
            value={draft}
            placeholder="Posez une question sur un client, une demande, un risque ou une campagne…"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                ask(draft);
              }
            }}
          />
          <button type="submit" disabled={pending !== null || !draft.trim()}>
            Envoyer <SendHorizontal size={15} aria-hidden />
          </button>
        </form>
      </main>

      <aside className={styles.aside} aria-labelledby="notes-title">
        <h2 id="notes-title" className={styles.asideTitle}>
          Sources et notes
        </h2>
        {turn ? (
          <Notes notes={turn.notes} activeNote={activeNote} revealNote={revealNote} onNote={setActiveNote} />
        ) : (
          <p className={styles.notesEmpty}>
            Chaque appel d&apos;outil des agents devient une note numérotée : sa source, sa requête SQL,
            son tableau et son graphique.
          </p>
        )}
      </aside>
    </div>
  );
}
