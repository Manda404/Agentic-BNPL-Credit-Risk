"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { MotionConfig, motion } from "motion/react";
import {
  CircleCheck,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  RotateCcw,
  SendHorizontal,
  TriangleAlert,
  X,
} from "lucide-react";
import type { Turn } from "@/lib/types";
import Answer from "./Answer";
import Monogram from "./Monogram";
import Notes from "./Notes";
import ThemeToggle from "./ThemeToggle";
import { EXAMPLES } from "./labels";
import styles from "./workspace.module.css";

type Failure = { title: string; detail: string; question?: string };

const SRC_MIN = 300;
const SRC_MAX = 420;
const cost = new Intl.NumberFormat("fr-FR", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 4,
  maximumFractionDigits: 4,
});

// Figure ↔ note highlight: the shell carries data-active-note; these rules light every
// element with the same data-note. Static CSS, so hovering re-renders nothing.
const HIGHLIGHT = Array.from({ length: 60 }, (_, i) => i + 1)
  .map(
    (n) =>
      `[data-active-note="${n}"] [data-note="${n}"]{--hl-bg:var(--note-wash);--pill-bg:var(--note);--pill-fg:var(--on-ink);--fig-line:var(--note)}`,
  )
  .join("");

// Panel preferences live in localStorage and on <html> (set before paint by layout.tsx).
const PREF_EVENT = "bnpl-pref";
function subscribePrefs(callback: () => void) {
  window.addEventListener(PREF_EVENT, callback);
  return () => window.removeEventListener(PREF_EVENT, callback);
}
function usePref(key: string): string | null {
  return useSyncExternalStore(subscribePrefs, () => localStorage.getItem(key), () => null);
}
function setPref(key: "rail" | "sources" | "sourcesWidth", value: string) {
  localStorage.setItem(key, value);
  const root = document.documentElement;
  if (key === "sourcesWidth") root.style.setProperty("--src-user-w", `${value}px`);
  else root.dataset[key] = value;
  window.dispatchEvent(new Event(PREF_EVENT));
}

function subscribeWidth(callback: () => void) {
  const queries = [matchMedia("(min-width: 1440px)"), matchMedia("(min-width: 1280px)")];
  queries.forEach((q) => q.addEventListener("change", callback));
  return () => queries.forEach((q) => q.removeEventListener("change", callback));
}
/** "wide" ≥ 1440, "desk" 1280–1439, "narrow" below (Sources become a drawer). */
function useWidth(): "wide" | "desk" | "narrow" {
  return useSyncExternalStore(
    subscribeWidth,
    () => (innerWidth >= 1440 ? "wide" : innerWidth >= 1280 ? "desk" : "narrow"),
    () => "wide",
  );
}

const smooth = () => (matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");

function failureOf(status: number, body: { detail?: unknown }, question: string): Failure {
  const detail = typeof body.detail === "string" ? body.detail : "";
  if (status === 503)
    return {
      title: "Le service des agents ne répond pas",
      detail:
        "Il est arrêté ou en train de redémarrer. Réessayez dans un instant ; s’il reste indisponible, il doit être relancé (make web-api).",
      question,
    };
  if (status === 502)
    return {
      title: "Les agents n’ont pas pu répondre",
      detail: `${detail} Reformulez la question ou réessayez.`.trim(),
      question,
    };
  if (status === 422)
    return {
      title: "La question n’a pas été envoyée",
      detail: "Elle est vide ou dépasse 2 000 caractères. Raccourcissez-la, puis renvoyez-la.",
    };
  return {
    title: "La question n’a pas été envoyée",
    detail: detail || `Le serveur a répondu ${status}. Réessayez.`,
    question,
  };
}

function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(since);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.round((now - since) / 1000));
  return (
    <>
      <span aria-hidden>Les agents travaillent depuis {seconds} s</span>
      {/* Announced every 10 s, not every second. */}
      <span className="visually-hidden" role="status">
        {seconds >= 10 ? `Les agents travaillent depuis ${Math.floor(seconds / 10) * 10} secondes.` : ""}
      </span>
    </>
  );
}

export default function Workspace({ account }: { account: ReactNode }) {
  const router = useRouter();
  const shell = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const sourcesButton = useRef<HTMLButtonElement>(null);
  const focusAnswer = useRef(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [current, setCurrent] = useState<number | null>(null);
  const [pending, setPending] = useState<{ question: string; since: number } | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [seen, setSeen] = useState<Set<number>>(new Set());
  const [emptyHint, setEmptyHint] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [announce, setAnnounce] = useState("");

  const width = useWidth();
  const railPref = usePref("rail");
  const sourcesPref = usePref("sources");
  const widthPref = usePref("sourcesWidth");
  const railOpen = railPref ? railPref === "open" : width === "wide";
  const sourcesOpen = width === "narrow" ? drawer : sourcesPref !== "closed";
  const sourcesWidth = Number(widthPref) || 380;

  const turn = current === null ? null : turns[current];
  const notes = turn?.notes ?? [];

  function fill(question: string) {
    const field = composer.current;
    if (!field) return;
    field.value = question;
    setEmptyHint(false);
    field.focus();
  }

  async function ask(text: string) {
    const question = text.trim();
    if (pending) return;
    if (!question) {
      setEmptyHint(true);
      composer.current?.focus();
      return;
    }
    setPending({ question, since: Date.now() });
    setFailure(null);
    setCurrent(null);
    setEmptyHint(false);
    setAnnounce("Question envoyée.");
    try {
      const response = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question }),
      });
      if (response.status === 401) return router.replace("/login");
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        const failed = failureOf(response.status, body, question);
        setFailure(failed);
        setAnnounce(failed.title);
        return;
      }
      const answered = body as Turn;
      // One question at a time (pending guard), so `turns` is current here.
      setTurns([...turns, answered]);
      setCurrent(turns.length);
      if (composer.current) composer.current.value = "";
      const missing = answered.unsupported.length;
      setAnnounce(
        missing
          ? `Réponse reçue. Attention : ${missing} chiffre${missing > 1 ? "s" : ""} sans source.`
          : "Réponse reçue.",
      );
      focusAnswer.current = true;
    } catch {
      const failed = {
        title: "Le serveur web ne répond pas",
        detail:
          "Vérifiez votre connexion, puis réessayez. Si cela continue, prévenez la personne qui administre l’outil.",
        question,
      };
      setFailure(failed);
      setAnnounce(failed.title);
    } finally {
      setPending(null);
    }
  }

  async function signOut() {
    await fetch("/api/session", { method: "DELETE" }).catch(() => null);
    router.replace("/login");
  }

  function startOver() {
    setCurrent(null);
    setFailure(null);
    fill("");
  }

  function toggleSources() {
    if (width === "narrow") setDrawer(!drawer);
    else setPref("sources", sourcesOpen ? "closed" : "open");
  }

  function revealNote(n: string) {
    if (width === "narrow") setDrawer(true);
    else if (!sourcesOpen) setPref("sources", "open");
    requestAnimationFrame(() => {
      const note = document.getElementById(`note-${n}`);
      note?.scrollIntoView({ block: "nearest", behavior: smooth() });
      note?.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true });
    });
  }

  function revealFigure(n: string) {
    if (width === "narrow") setDrawer(false);
    const figure = document.querySelector<HTMLButtonElement>(
      `#reponse [data-kind="figure"][data-note="${n}"]`,
    );
    figure?.scrollIntoView({ block: "center", behavior: smooth() });
    figure?.focus({ preventScroll: true });
  }

  // A new answer takes the focus, so keyboard and screen reader users start reading it.
  useEffect(() => {
    if (turn && focusAnswer.current) {
      focusAnswer.current = false;
      heading.current?.focus();
    }
  }, [turn]);

  // N toggles the Sources; Escape closes the drawer.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement;
      if (event.key === "Escape" && drawer) {
        setDrawer(false);
        sourcesButton.current?.focus();
        return;
      }
      if (event.key.toLowerCase() !== "n" || event.metaKey || event.ctrlKey || event.altKey) return;
      if (target.closest("input, textarea, [contenteditable='true']")) return;
      event.preventDefault();
      toggleSources();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function light(target: EventTarget | null) {
    const root = shell.current;
    if (!root) return;
    const n = (target as Element | null)?.closest?.("[data-note]")?.getAttribute("data-note");
    if (n) root.dataset.activeNote = n;
    else delete root.dataset.activeNote;
  }

  function onShellClick(event: React.MouseEvent) {
    const button = (event.target as Element).closest<HTMLElement>("button[data-kind]");
    const n = button?.dataset.note;
    if (!n) return;
    if (button.dataset.kind === "note") revealFigure(n);
    else revealNote(n);
  }

  function startResize(event: React.PointerEvent<HTMLDivElement>) {
    const root = shell.current;
    if (!root) return;
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    root.dataset.resizing = "";
    const right = root.getBoundingClientRect().right;
    let next = sourcesWidth;
    const move = (e: PointerEvent) => {
      next = Math.round(Math.min(SRC_MAX, Math.max(SRC_MIN, right - e.clientX)));
      document.documentElement.style.setProperty("--src-user-w", `${next}px`);
    };
    const up = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", up);
      delete root.dataset.resizing;
      setPref("sourcesWidth", String(next));
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up);
  }

  function resizeByKey(event: React.KeyboardEvent) {
    const steps: Record<string, number> = {
      ArrowLeft: sourcesWidth + 10,
      ArrowRight: sourcesWidth - 10,
      Home: SRC_MIN,
      End: SRC_MAX,
    };
    if (!(event.key in steps)) return;
    event.preventDefault();
    setPref("sourcesWidth", String(Math.min(SRC_MAX, Math.max(SRC_MIN, steps[event.key]))));
  }

  const seenCurrent = current !== null && seen.has(current);
  const RailIcon = railOpen ? PanelLeftClose : PanelLeftOpen;
  const SourcesIcon = sourcesOpen ? PanelRightClose : PanelRightOpen;

  return (
    <MotionConfig reducedMotion="user">
      <style dangerouslySetInnerHTML={{ __html: HIGHLIGHT }} />
      <div
        ref={shell}
        className={styles.shell}
        data-drawer={drawer ? "open" : undefined}
        onPointerOver={(e) => light(e.target)}
        onPointerLeave={() => light(null)}
        onFocus={(e) => light(e.target)}
        onBlur={(e) => light(e.relatedTarget)}
        onClick={onShellClick}
      >
        <p className="visually-hidden" role="status">
          {announce}
        </p>

        <nav className={styles.rail} aria-label="Session">
          <div className={styles.railTop}>
            <span className={styles.brand}>
              <Monogram />
              <span className={styles.brandName}>Copilote crédit</span>
            </span>
            <button
              type="button"
              className={`${styles.iconButton} ${styles.railToggle}`}
              onClick={() => setPref("rail", railOpen ? "closed" : "open")}
              aria-expanded={railOpen}
              title={railOpen ? "Replier le menu" : "Déplier le menu"}
            >
              <RailIcon size={16} aria-hidden />
              <span className="visually-hidden">{railOpen ? "Replier le menu" : "Déplier le menu"}</span>
            </button>
          </div>

          <button type="button" className={styles.newQuestion} onClick={startOver} title="Nouvelle question">
            <Plus size={16} aria-hidden />
            <span className={styles.railText}>Nouvelle question</span>
          </button>

          <div className={styles.railScroll}>
            {turns.length > 0 && (
              <section className={styles.railGroup} aria-labelledby="rail-session">
                <h2 id="rail-session" className={styles.railHeading}>
                  Cette session
                </h2>
                <ul className={styles.railList}>
                  {turns.map((t, i) => (
                    <li key={i}>
                      <button
                        type="button"
                        aria-current={i === current ? "true" : undefined}
                        title={t.question}
                        onClick={() => {
                          setCurrent(i);
                          setFailure(null);
                        }}
                      >
                        {t.question}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <section className={styles.railGroup} aria-labelledby="rail-examples">
              <h2 id="rail-examples" className={styles.railHeading}>
                Exemples
              </h2>
              <ul className={styles.railList}>
                {EXAMPLES.map((e) => (
                  <li key={e.question}>
                    <button type="button" title={e.question} onClick={() => fill(e.question)}>
                      {e.hint}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          </div>

          <div className={styles.railFoot}>
            {account}
            <div className={styles.railActions}>
              <ThemeToggle className={styles.iconButton} />
              <button type="button" className={styles.iconButton} onClick={signOut} title="Se déconnecter">
                <LogOut size={16} aria-hidden />
                <span className="visually-hidden">Se déconnecter</span>
              </button>
            </div>
          </div>
        </nav>

        <main className={styles.main} id="contenu">
          <div className={styles.mainBar}>
            <button
              ref={sourcesButton}
              type="button"
              className={styles.ghostButton}
              onClick={toggleSources}
              aria-expanded={sourcesOpen}
              aria-controls="sources"
            >
              Sources{notes.length > 0 && ` (${notes.length})`}
            </button>
          </div>

          <div className={styles.page} id="reponse">
            {pending ? (
              <section className={styles.view} aria-busy="true" aria-labelledby="pending-question">
                <h1 id="pending-question" className={styles.question}>
                  {pending.question}
                </h1>
                <p className={styles.working}>
                  <span className={styles.spinner} aria-hidden />
                  <Elapsed since={pending.since} />
                </p>
                <p className={styles.workingHint}>
                  Une question qui mobilise plusieurs agents prend une à deux minutes.
                </p>
                <div className={styles.skeleton} aria-hidden>
                  {[92, 100, 84, 96, 60].map((w, i) => (
                    <span key={i} className={styles.skeletonLine} style={{ width: `${w}%` }} />
                  ))}
                </div>
              </section>
            ) : failure ? (
              <section className={styles.view} aria-labelledby="failure-title">
                {failure.question && <p className={styles.failedQuestion}>{failure.question}</p>}
                <div className={styles.failure}>
                  <TriangleAlert size={20} aria-hidden />
                  <div>
                    <h1 id="failure-title" className={styles.failureTitle}>
                      {failure.title}
                    </h1>
                    <p>{failure.detail}</p>
                    <div className={styles.failureActions}>
                      {failure.question && (
                        <button
                          type="button"
                          className={styles.primaryButton}
                          onClick={() => ask(failure.question!)}
                        >
                          <RotateCcw size={15} aria-hidden /> Réessayer
                        </button>
                      )}
                      <button type="button" className={styles.ghostButton} onClick={startOver}>
                        Nouvelle question
                      </button>
                    </div>
                  </div>
                </div>
              </section>
            ) : turn ? (
              <motion.article
                key={current}
                className={styles.view}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, ease: [0.2, 0.8, 0.2, 1] }}
              >
                <h1 ref={heading} tabIndex={-1} className={styles.question}>
                  {turn.question}
                </h1>
                <Answer markdown={turn.answer} />
                <footer className={styles.answerFoot}>
                  {turn.unsupported.length === 0 ? (
                    <p className={styles.check}>
                      <CircleCheck size={15} aria-hidden />
                      Chaque chiffre de cette réponse vient d’un résultat d’outil.
                    </p>
                  ) : (
                    <section
                      className={styles.alarm}
                      id="alarm"
                      tabIndex={-1}
                      data-seen={seenCurrent || undefined}
                      aria-labelledby="alarm-title"
                    >
                      <TriangleAlert size={18} aria-hidden />
                      <div>
                        <h2 id="alarm-title" className={styles.alarmTitle}>
                          {turn.unsupported.length === 1
                            ? "1 chiffre sans source"
                            : `${turn.unsupported.length} chiffres sans source`}
                        </h2>
                        <p>
                          Aucun résultat d’outil ne donne{" "}
                          {turn.unsupported.length === 1 ? "ce chiffre" : "ces chiffres"} :{" "}
                          {turn.unsupported.map((f, i) => (
                            <span key={i}>
                              {i > 0 && ", "}
                              <mark className={styles.unsupportedFigure}>{f}</mark>
                            </span>
                          ))}
                          .{" "}
                          {turn.unsupported.length === 1
                            ? "Vérifiez-le avant de le reprendre."
                            : "Vérifiez-les avant de les reprendre."}
                        </p>
                        {!seenCurrent && (
                          <button
                            type="button"
                            className={styles.alarmButton}
                            onClick={() => {
                              setSeen(new Set(seen).add(current!));
                              // The button disappears: keep the focus on the banner, not on <body>.
                              requestAnimationFrame(() => document.getElementById("alarm")?.focus());
                            }}
                          >
                            J’ai vu
                          </button>
                        )}
                      </div>
                    </section>
                  )}
                  {turn.cost_usd !== null && (
                    <p className={styles.cost}>Coût de la réponse : {cost.format(turn.cost_usd)}</p>
                  )}
                  {turn.stop_reason && turn.stop_reason !== "end_turn" && (
                    <p className={styles.stopped}>
                      La réponse a été interrompue (<span translate="no">{turn.stop_reason}</span>) : elle
                      peut être incomplète.
                    </p>
                  )}
                </footer>
              </motion.article>
            ) : (
              <section className={styles.view} aria-labelledby="empty-title">
                <h1 id="empty-title" className={styles.question}>
                  Que voulez-vous vérifier ?
                </h1>
                <p className={styles.lead}>
                  Les agents interrogent le portefeuille, expliquent un score ou simulent une relance.
                  Chaque chiffre de leur réponse renvoie à sa source, dans la colonne de droite.
                </p>
                <ul className={styles.examples}>
                  {EXAMPLES.map((e) => (
                    <li key={e.question}>
                      <button type="button" onClick={() => fill(e.question)}>
                        <span className={styles.exampleHint}>{e.hint}</span>
                        <span className={styles.exampleText}>{e.question}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>

          <form
            className={styles.composer}
            onSubmit={(e) => {
              e.preventDefault();
              ask(composer.current?.value ?? "");
            }}
          >
            <label htmlFor="question" className="visually-hidden">
              Votre question
            </label>
            <textarea
              id="question"
              name="question"
              ref={composer}
              rows={2}
              maxLength={2000}
              autoComplete="off"
              placeholder="Posez une question sur un client, une demande, un risque ou une campagne…"
              aria-describedby="composer-help"
              aria-invalid={emptyHint || undefined}
              onInput={() => emptyHint && setEmptyHint(false)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  ask(e.currentTarget.value);
                }
              }}
            />
            <div className={styles.composerBar}>
              <p id="composer-help" className={styles.composerHelp} data-warn={emptyHint || undefined}>
                {emptyHint
                  ? "Écrivez une question avant de l’envoyer."
                  : "Entrée pour envoyer, Maj + Entrée pour aller à la ligne."}
              </p>
              <button type="submit" className={styles.primaryButton} disabled={pending !== null}>
                {pending ? "Envoi…" : "Envoyer"}
                <SendHorizontal size={15} aria-hidden />
              </button>
            </div>
          </form>
        </main>

        <aside id="sources" className={styles.sources} aria-labelledby="sources-title">
          {width === "wide" && sourcesOpen && (
            <div
              className={styles.resizer}
              role="separator"
              aria-orientation="vertical"
              aria-label="Largeur des Sources"
              aria-valuemin={SRC_MIN}
              aria-valuemax={SRC_MAX}
              aria-valuenow={sourcesWidth}
              tabIndex={0}
              onPointerDown={startResize}
              onKeyDown={resizeByKey}
            />
          )}
          <div className={styles.sourcesHead}>
            <h2 id="sources-title" className={styles.sourcesTitle}>
              Sources et notes
              {notes.length > 0 && <span className={styles.sourcesCount}>{notes.length}</span>}
            </h2>
            <button
              type="button"
              className={styles.iconButton}
              onClick={toggleSources}
              aria-expanded={sourcesOpen}
              aria-controls="sources"
              title={
                width === "narrow" ? "Fermer les Sources (Échap)" : sourcesOpen ? "Replier les Sources (N)" : "Déplier les Sources (N)"
              }
            >
              {width === "narrow" ? <X size={16} aria-hidden /> : <SourcesIcon size={16} aria-hidden />}
              <span className="visually-hidden">
                {width === "narrow" ? "Fermer les Sources" : sourcesOpen ? "Replier les Sources" : "Déplier les Sources"}
              </span>
            </button>
          </div>

          <div className={styles.strip}>
            {notes.map((n) => (
              <button
                key={n.number}
                type="button"
                className={styles.noteCall}
                data-note={n.number}
                data-kind="strip"
                aria-label={`Ouvrir la note ${n.number}`}
              >
                {n.number}
              </button>
            ))}
          </div>

          <div className={styles.sourcesBody}>
            {pending ? (
              <div className={styles.notesSkeleton} aria-hidden>
                {[0, 1, 2].map((i) => (
                  <div key={i} className={styles.noteSkeleton}>
                    <span className={styles.skeletonPill} />
                    <span>
                      <span className={styles.skeletonLine} style={{ width: "55%" }} />
                      <span className={styles.skeletonLine} style={{ width: "80%" }} />
                    </span>
                  </div>
                ))}
              </div>
            ) : turn ? (
              <Notes key={current} notes={turn.notes} />
            ) : (
              <p className={styles.notesEmpty}>
                Chaque appel d’outil des agents devient une note numérotée : sa source, sa requête SQL,
                son tableau et son graphique. Survolez un chiffre de la réponse pour voir sa note.
              </p>
            )}
          </div>
        </aside>
        {width === "narrow" && drawer && (
          <button
            type="button"
            className={styles.scrim}
            aria-label="Fermer les Sources"
            tabIndex={-1}
            onClick={() => setDrawer(false)}
          />
        )}
      </div>
    </MotionConfig>
  );
}
