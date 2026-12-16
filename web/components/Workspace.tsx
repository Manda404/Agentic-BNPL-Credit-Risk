"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { MotionConfig, motion } from "motion/react";
import {
  ArrowUp,
  CircleCheck,
  FileSearch,
  LayoutDashboard,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react";
import { ask as askAgents, type StepEvent } from "@/lib/ask";
import type { ConversationSummary, Note, TraceStep, Turn } from "@/lib/types";
import Answer from "./Answer";
import CommandPalette, { type Command } from "./CommandPalette";
import AnswerCharts from "./AnswerCharts";
import DecisionCard from "./DecisionCard";
import Logo from "./Logo";
import Notes from "./Notes";
import PortfolioTiles from "./PortfolioTiles";
import RunDetail from "./RunDetail";
import RunTimeline from "./RunTimeline";
import ShapWaterfall from "./ShapWaterfall";
import ThemeToggle from "./ThemeToggle";
import { EXAMPLES, fmt } from "./labels";
import styles from "./workspace.module.css";

type Failure = { title: string; detail: string; question?: string; steps: TraceStep[] };
type Pending = { question: string; since: number; steps: TraceStep[]; fallback: boolean };

const SRC_MIN = 300;
const SRC_MAX = 420;

// Figure ↔ note highlight: the shell carries data-active-note; these rules light every
// element with the same data-note in the selected turn, the Sources and the dialogs (each
// turn numbers its notes from 1). Static CSS, so hovering re-renders nothing.
const HIGHLIGHT = Array.from({ length: 60 }, (_, i) => i + 1)
  .map(
    (n) =>
      `[data-active-note="${n}"] :is(#sources,[data-selected],dialog) [data-note="${n}"]{--hl-bg:var(--note-on);--hl-line:var(--accent);--pill-bg:var(--accent);--pill-fg:var(--on-accent);--fig-line:var(--accent)}`,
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

/** Milliseconds since `since`, ticking while `since` is set. */
function useElapsed(since: number | null): number {
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (since === null) return;
    const tick = () => setNow(Date.now());
    const timer = setInterval(tick, 250);
    return () => clearInterval(timer);
  }, [since]);
  return since === null ? 0 : Math.max(0, now - since);
}

const smooth = () => (matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");

/** Bring a card of the conversation to the top of the answer column. Only that column
 * scrolls: scrollIntoView would also move the whole page inside the window. */
function scrollToCard(id: string) {
  const page = document.getElementById("reponse");
  const card = document.getElementById(id);
  if (!page || !card) return;
  const top = card.getBoundingClientRect().top - page.getBoundingClientRect().top + page.scrollTop;
  page.scrollTo({ top: Math.max(0, top - 24), behavior: smooth() });
}

function failureOf(status: number, body: { detail?: unknown }, question: string, steps: TraceStep[]): Failure {
  const detail = typeof body.detail === "string" ? body.detail : "";
  if (status === 503)
    return {
      title: "Le service des agents ne répond pas",
      detail:
        "Il est arrêté ou en train de redémarrer. Réessayez dans un instant ; s’il reste indisponible, il doit être relancé (make web-api-dev).",
      question,
      steps,
    };
  if (status === 502)
    return { title: "Les agents n’ont pas pu répondre", detail: `${detail} Reformulez la question ou réessayez.`.trim(), question, steps };
  if (status === 422)
    return {
      title: "La question n’a pas été envoyée",
      detail: "Elle est vide ou dépasse 2 000 caractères. Raccourcissez-la, puis renvoyez-la.",
      steps,
    };
  return { title: "La question n’a pas été envoyée", detail: detail || `Le serveur a répondu ${status}. Réessayez.`, question, steps };
}

/** Steps still running when the question failed are shown as stopped by the error. */
const stopped = (steps: TraceStep[]) => steps.map((s) => (s.status === "running" ? { ...s, status: "error" as const } : s));

function applyStep(steps: TraceStep[], event: StepEvent): TraceStep[] {
  if (event.event === "step_started") return [...steps, event.step];
  return steps.map((s) => (s.id === event.id ? { ...s, ended_ms: event.ended_ms, status: event.status } : s));
}

/** The notes that feed the decision card and the waterfall, when the answer has them.
 * The values must be numbers: a column dictionary also has pd and threshold keys. */
function decisionNote(notes: Note[]) {
  const scored = notes.filter((n) => typeof n.data?.pd === "number" && typeof n.data?.threshold === "number");
  return scored.find((n) => n.data?.recommended_action) ?? scored[0];
}
const shapNote = (notes: Note[]) => notes.find((n) => typeof n.data?.base_value === "number" && Array.isArray(n.data?.shap_contributions) && n.data.shap_contributions.length);

export default function Workspace({ account }: { account: ReactNode }) {
  const router = useRouter();
  const shell = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const sourcesButton = useRef<HTMLButtonElement>(null);
  const searchButton = useRef<HTMLButtonElement>(null);
  const focusAnswer = useRef(false);
  const inflight = useRef<AbortController | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]); // the conversation, oldest first
  const [conversationId, setConversationId] = useState<number | null>(null);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [listFailed, setListFailed] = useState(false);
  const [listVersion, setListVersion] = useState(0); // bumped to reload the list
  const loadConversations = () => setListVersion((v) => v + 1);
  const [current, setCurrent] = useState<number | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [seen, setSeen] = useState<Set<number>>(new Set());
  const [emptyHint, setEmptyHint] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [announce, setAnnounce] = useState("");
  const [palette, setPalette] = useState<{ initial: string } | null>(null);
  const [detail, setDetail] = useState<{ step: string | null; turn: number | null } | null>(null);

  const width = useWidth();
  const railPref = usePref("rail");
  const sourcesPref = usePref("sources");
  const widthPref = usePref("sourcesWidth");
  const railOpen = railPref ? railPref === "open" : width === "wide";
  const sourcesOpen = width === "narrow" ? drawer : sourcesPref !== "closed";
  const sourcesWidth = Number(widthPref) || 320;
  const elapsed = useElapsed(pending?.since ?? null);

  const turn = current === null ? null : turns[current];
  const notes = turn?.notes ?? [];
  const home = !pending && !failure && turns.length === 0;
  const detailTurn = detail?.turn != null ? turns[detail.turn] : null;
  const runSteps = detailTurn?.trace ?? pending?.steps ?? failure?.steps ?? turn?.trace ?? [];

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
    const controller = new AbortController();
    inflight.current = controller;
    let steps: TraceStep[] = [];
    setPending({ question, since: Date.now(), steps, fallback: false });
    setFailure(null);
    setEmptyHint(false);
    setAnnounce("Question envoyée.");
    requestAnimationFrame(() => scrollToCard("pending"));
    try {
      const reply = await askAgents(
        question,
        conversationId,
        (event) => {
          steps = applyStep(steps, event);
          setPending((p) => p && { ...p, steps });
        },
        () => setPending((p) => p && { ...p, fallback: true }),
        controller.signal,
      );
      if (reply.status === 401) return router.replace("/login");
      if (reply.status !== 200) {
        const failed = failureOf(reply.status, reply.body, question, stopped(steps));
        setFailure(failed);
        setAnnounce(failed.title);
        return;
      }
      const answered = reply.body as unknown as Turn;
      // One question at a time (pending guard), so `turns` is current here.
      setTurns([...turns, answered]);
      setCurrent(turns.length);
      setConversationId(answered.conversation_id ?? conversationId);
      loadConversations();
      if (composer.current) composer.current.value = "";
      const missing = answered.unsupported.length;
      setAnnounce(
        missing ? `Réponse reçue. Attention : ${missing} chiffre${missing > 1 ? "s" : ""} sans source.` : "Réponse reçue.",
      );
      focusAnswer.current = true;
    } catch {
      if (controller.signal.aborted) return;
      const failed = {
        title: "Le serveur web ne répond pas",
        detail: "Vérifiez votre connexion, puis réessayez. Si cela continue, prévenez la personne qui administre l’outil.",
        question,
        steps: stopped(steps),
      };
      setFailure(failed);
      setAnnounce(failed.title);
    } finally {
      if (inflight.current === controller) inflight.current = null;
      setPending(null);
    }
  }

  // Leaving the page stops the agents' work (the stream's abort reaches the backend).
  useEffect(() => () => inflight.current?.abort(), []);

  async function signOut() {
    inflight.current?.abort();
    await fetch("/api/session", { method: "DELETE" }).catch(() => null);
    router.replace("/login");
  }

  /** A new, empty conversation; the current one stays kept on the server. */
  function startOver() {
    inflight.current?.abort();
    setTurns([]);
    setConversationId(null);
    setCurrent(null);
    setSeen(new Set());
    setFailure(null);
    fill("");
  }

  function goHome() {
    document.getElementById("reponse")?.scrollTo({ top: 0, behavior: smooth() });
  }

  // The analyst's kept conversations, the last active first: loaded on arrival, and again
  // (listVersion) after an answer or a deletion.
  useEffect(() => {
    let live = true;
    fetch("/api/conversations")
      .then(async (response) => {
        if (!live) return;
        if (response.status === 401) return router.replace("/login");
        if (!response.ok) return setListFailed(true);
        const list = (await response.json()) as ConversationSummary[];
        if (!live) return;
        setConversations(list);
        setListFailed(false);
      })
      .catch(() => live && setListFailed(true));
    return () => {
      live = false;
    };
  }, [router, listVersion]);

  /** Reopen a kept conversation where it stopped; a question asked next continues it. */
  async function openConversation(id: number) {
    if (id === conversationId && !pending) return;
    inflight.current?.abort();
    const response = await fetch(`/api/conversations/${id}`).catch(() => null);
    if (response?.status === 401) return router.replace("/login");
    if (!response?.ok) {
      setAnnounce(response?.status === 404 ? "Cette conversation n’existe plus." : "La conversation n’a pas pu être ouverte. Réessayez.");
      if (response?.status === 404) loadConversations();
      return;
    }
    const opened = (await response.json()) as { turns: Turn[] };
    setTurns(opened.turns);
    setConversationId(id);
    setSeen(new Set());
    setFailure(null);
    setCurrent(opened.turns.length ? opened.turns.length - 1 : null);
    setAnnounce("Conversation ouverte.");
    focusAnswer.current = true;
  }

  /** Delete a conversation and its replies, after confirmation; audit_log keeps its rows. */
  async function deleteConversation(c: ConversationSummary) {
    const sure = confirm(
      `Supprimer la conversation « ${c.title} » ?\n\nSes questions et réponses seront effacées. Le journal d’audit garde la trace des appels des agents.`,
    );
    if (!sure) return;
    const response = await fetch(`/api/conversations/${c.id}`, { method: "DELETE" }).catch(() => null);
    if (response?.status === 401) return router.replace("/login");
    if (!response || (!response.ok && response.status !== 404)) {
      setAnnounce("La conversation n’a pas pu être supprimée. Réessayez.");
      return;
    }
    if (c.id === conversationId) startOver();
    setAnnounce("Conversation supprimée.");
    loadConversations();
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
    const figure = document.querySelector<HTMLButtonElement>(`#reponse [data-selected] [data-kind="figure"][data-note="${n}"]`);
    figure?.scrollIntoView({ block: "center", behavior: smooth() });
    figure?.focus({ preventScroll: true });
  }

  /** The run of `turn` (default: the selected one, or the question in progress). */
  function openStep(step: string | null, turn: number | null = detail?.turn ?? null) {
    if (width === "narrow") setDrawer(false);
    setDetail({ step, turn });
  }

  function commands(query: string): Command[] {
    const q = query.trim().toLowerCase();
    const number = q.match(/^(?:n°\s*|demande\s*)?(\d+)$/)?.[1];
    if (number) {
      return [
        {
          id: "open",
          label: `Ouvrir la demande n° ${number}`,
          hint: "Entrée",
          run: () => ask(`Explique la décision pour la demande ${number} : probabilité de défaut, raisons et action recommandée.`),
        },
      ];
    }
    const all: Command[] = [
      { id: "new", label: "Nouvelle conversation", run: startOver },
      { id: "app", label: "Ouvrir une demande n° …", hint: "tapez le numéro", fill: "n° " },
      { id: "home", label: "Portefeuille", run: goHome },
      { id: "theme", label: "Changer de thème", run: () => document.querySelector<HTMLButtonElement>("[data-theme-toggle]")?.click() },
      { id: "sources", label: sourcesOpen ? "Replier les Sources" : "Déplier les Sources", hint: "N", run: toggleSources },
    ];
    if (runSteps.length) all.push({ id: "run", label: "Voir le déroulé", run: () => openStep(null) });
    const words = q.replace(/^n°\s*/, "");
    return all.filter((c) => !words || c.label.toLowerCase().includes(words));
  }

  // A new answer takes the focus, so keyboard and screen reader users start reading it.
  useEffect(() => {
    if (turn && focusAnswer.current) {
      focusAnswer.current = false;
      heading.current?.focus({ preventScroll: true });
      scrollToCard(`turn-${current}`);
    }
  }, [turn, current]);

  // ⌘K / Ctrl+K opens the palette; N toggles the Sources; Escape closes the drawer.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPalette({ initial: "" });
        return;
      }
      if (palette || detail) return;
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
    const el = (target as Element | null)?.closest?.("[data-note]");
    const elsewhere = el?.closest("[data-turn]") && !el.closest("[data-selected]");
    const n = elsewhere ? null : el?.getAttribute("data-note");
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

  const RailIcon = railOpen ? PanelLeftClose : PanelLeftOpen;
  const SourcesIcon = sourcesOpen ? PanelRightClose : PanelRightOpen;
  const seconds = Math.floor(elapsed / 1000);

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

        <nav className={styles.rail} aria-label="Navigation">
          <div className={styles.railTop}>
            <span className={styles.brand}>
              <Logo />
              <span className={styles.brandName} lang="en">
                BNPL Risk Platform
              </span>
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

          <button
            type="button"
            className={styles.newQuestion}
            onClick={startOver}
            aria-current={home ? "page" : undefined}
            title="Nouvelle conversation"
          >
            <Plus size={16} aria-hidden />
            <span className={styles.railText}>Nouvelle conversation</span>
          </button>

          <ul className={styles.railNav}>
            <li>
              <button type="button" onClick={goHome} title="Portefeuille">
                <LayoutDashboard size={16} aria-hidden />
                <span className={styles.railText}>Portefeuille</span>
              </button>
            </li>
            <li>
              <button type="button" onClick={() => setPalette({ initial: "n° " })} title="Demandes">
                <FileSearch size={16} aria-hidden />
                <span className={styles.railText}>Demandes</span>
              </button>
            </li>
          </ul>

          <div className={styles.railScroll}>
            {(conversations.length > 0 || listFailed) && (
              <section aria-labelledby="rail-conversations">
                <h2 id="rail-conversations" className={styles.railHeading}>
                  Conversations
                </h2>
                {listFailed && <p className={styles.railNote}>Liste indisponible : la base ne répond pas.</p>}
                <ul className={styles.railList}>
                  {conversations.map((c) => (
                    <li key={c.id} className={styles.railItem}>
                      <button
                        type="button"
                        aria-current={c.id === conversationId ? "true" : undefined}
                        title={c.title}
                        onClick={() => openConversation(c.id)}
                      >
                        {c.title}
                      </button>
                      <button
                        type="button"
                        className={styles.railDelete}
                        title="Supprimer la conversation"
                        onClick={() => deleteConversation(c)}
                      >
                        <Trash2 size={14} aria-hidden />
                        <span className="visually-hidden">Supprimer la conversation « {c.title} »</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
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
          <header className={styles.mainHead}>
            <div className={styles.titleBlock}>
              <h1 className={styles.pageTitle}>Radar crédit</h1>
              <p className={styles.pageSubtitle}>
                (risque du paiement fractionné – <span className={styles.keep}>« <span lang="en">Buy Now, Pay Later</span> »)</span>
              </p>
            </div>
            <div className={styles.headActions}>
              <button
                ref={searchButton}
                type="button"
                className={styles.search}
                onClick={() => setPalette({ initial: "" })}
                aria-haspopup="dialog"
              >
                <Search size={15} aria-hidden />
                <span className={styles.searchText}>Rechercher</span>
                <kbd className={styles.kbd} aria-label="Commande K">
                  ⌘K
                </kbd>
              </button>
              <button
                ref={sourcesButton}
                type="button"
                className={`${styles.ghostButton} ${styles.sourcesToggle}`}
                onClick={toggleSources}
                aria-expanded={sourcesOpen}
                aria-controls="sources"
              >
                Sources{notes.length > 0 && <span className="num"> ({notes.length})</span>}
              </button>
            </div>
          </header>

          <div className={styles.page} id="reponse">
            <PortfolioTiles />

            {turns.map((t, i) => (
              <motion.article
                key={i}
                id={`turn-${i}`}
                data-turn={i}
                data-selected={i === current || undefined}
                onClick={() => setCurrent(i)}
                onFocus={() => setCurrent(i)}
                className={styles.card}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, ease: [0.2, 0.8, 0.2, 1] }}
                aria-labelledby={`answer-title-${i}`}
              >
                <h2 id={`answer-title-${i}`} ref={i === turns.length - 1 ? heading : undefined} tabIndex={-1} className={styles.question}>
                  {t.question}
                </h2>
                <RunTimeline steps={t.trace} done onOpen={() => openStep(null, i)} />
                {(decisionNote(t.notes) || shapNote(t.notes)) && (
                  <div className={styles.evidence}>
                    {decisionNote(t.notes) && <DecisionCard note={decisionNote(t.notes)!} />}
                    {shapNote(t.notes) && <ShapWaterfall note={shapNote(t.notes)!} />}
                  </div>
                )}
                <Answer markdown={t.answer} />
                <AnswerCharts notes={t.notes} />
                <footer className={styles.answerFoot}>
                  {t.unsupported.length === 0 ? (
                    <p className={styles.check}>
                      <CircleCheck size={15} aria-hidden />
                      Chaque chiffre de cette réponse vient d’un résultat d’outil.
                    </p>
                  ) : (
                    <section
                      className={styles.alarm}
                      id={`alarm-${i}`}
                      tabIndex={-1}
                      data-seen={seen.has(i) || undefined}
                      aria-labelledby={`alarm-title-${i}`}
                    >
                      <TriangleAlert size={18} aria-hidden />
                      <div>
                        <h3 id={`alarm-title-${i}`} className={styles.alarmTitle}>
                          {t.unsupported.length === 1 ? "1 chiffre sans source" : `${t.unsupported.length} chiffres sans source`}
                        </h3>
                        <p>
                          Aucun résultat d’outil ne donne {t.unsupported.length === 1 ? "ce chiffre" : "ces chiffres"} :{" "}
                          {t.unsupported.map((f, i) => (
                            <span key={i}>
                              {i > 0 && ", "}
                              <mark className={styles.unsupportedFigure}>{f}</mark>
                            </span>
                          ))}
                          .{" "}
                          {t.unsupported.length === 1 ? "Vérifiez-le avant de le reprendre." : "Vérifiez-les avant de les reprendre."}
                        </p>
                        {!seen.has(i) && (
                          <button
                            type="button"
                            className={styles.alarmButton}
                            onClick={() => {
                              setSeen(new Set(seen).add(i));
                              // The button disappears: keep the focus on the banner, not on <body>.
                              requestAnimationFrame(() => document.getElementById(`alarm-${i}`)?.focus());
                            }}
                          >
                            J’ai vu
                          </button>
                        )}
                      </div>
                    </section>
                  )}
                  {t.saved === false && (
                    <p className={styles.stopped}>Cette réponse n’a pas pu être enregistrée dans la conversation.</p>
                  )}
                  {t.cost_usd !== null && (
                    <p className={styles.cost}>
                      Coût de la réponse : <span className="num">{fmt.cost(t.cost_usd)}</span>
                    </p>
                  )}
                  {t.stop_reason && t.stop_reason !== "end_turn" && (
                    <p className={styles.stopped}>
                      La réponse a été interrompue (<span translate="no">{t.stop_reason}</span>) : elle peut être
                      incomplète.
                    </p>
                  )}
                </footer>
              </motion.article>
            ))}
            {pending ? (
              <section id="pending" className={styles.card} aria-busy="true" aria-labelledby="pending-question">
                <h2 id="pending-question" className={styles.question}>
                  {pending.question}
                </h2>
                <RunTimeline steps={pending.steps} done={false} elapsedMs={elapsed} onOpen={() => openStep(null)} />
                <p className={styles.working}>
                  <span aria-hidden>
                    Les agents travaillent depuis <span className="num">{seconds}</span> s
                    {pending.fallback && " (suivi en direct indisponible : la réponse arrivera d’un bloc)"}
                  </span>
                  {/* Announced every 10 s, not every second. */}
                  <span className="visually-hidden" role="status">
                    {seconds >= 10 ? `Les agents travaillent depuis ${Math.floor(seconds / 10) * 10} secondes.` : ""}
                  </span>
                </p>
              </section>
            ) : failure ? (
              <section className={styles.card} aria-labelledby="failure-title">
                {failure.question && <p className={styles.failedQuestion}>{failure.question}</p>}
                {failure.steps.length > 0 && (
                  <RunTimeline steps={failure.steps} done={false} onOpen={() => openStep(null)} />
                )}
                <div className={styles.failure}>
                  <TriangleAlert size={20} aria-hidden />
                  <div>
                    <h2 id="failure-title" className={styles.failureTitle}>
                      {failure.title}
                    </h2>
                    <p>{failure.detail}</p>
                    <div className={styles.failureActions}>
                      {failure.question && (
                        <button type="button" className={styles.primaryButton} onClick={() => ask(failure.question!)}>
                          <RotateCcw size={15} aria-hidden /> Réessayer
                        </button>
                      )}
                      <button type="button" className={styles.ghostButton} onClick={startOver}>
                        Nouvelle conversation
                      </button>
                    </div>
                  </div>
                </div>
              </section>
            ) : home ? (
              <section className={styles.card} aria-labelledby="empty-title">
                <h2 id="empty-title" className={styles.question}>
                  Par où commencer l’analyse ?
                </h2>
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
            ) : null}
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
              rows={1}
              maxLength={2000}
              autoComplete="off"
              placeholder="Posez une question sur un client, une demande, une campagne, la fiabilité ou l’équité du modèle…"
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
            <button type="submit" className={styles.send} disabled={pending !== null} aria-label="Envoyer la question">
              {pending ? <span className={styles.spinner} aria-hidden /> : <ArrowUp size={18} aria-hidden />}
            </button>
            <p
              id="composer-help"
              className={emptyHint ? styles.composerWarn : "visually-hidden"}
              data-warn={emptyHint || undefined}
            >
              {emptyHint ? "Écrivez une question avant de l’envoyer." : "Entrée pour envoyer, Maj + Entrée pour aller à la ligne."}
            </p>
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
              Sources
              {notes.length > 0 && <span className={`${styles.sourcesCount} num`}>{notes.length}</span>}
            </h2>
            <kbd className={`${styles.kbd} ${styles.sourcesKey}`} title="Touche N : replier ou déplier">
              N
            </kbd>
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

          {turn && turns.length > 1 && !pending && (
            <p className={styles.sourcesFor}>
              Question <span className="num">{current! + 1}</span> sur <span className="num">{turns.length}</span> :{" "}
              {turn.question}
            </p>
          )}
          <div className={styles.strip}>
            {notes.map((n) => (
              <button
                key={n.number}
                type="button"
                className={`${styles.noteCall} num`}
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
              <Notes key={current} notes={turn.notes} onOpenStep={openStep} />
            ) : (
              <p className={styles.notesEmpty}>
                Chaque appel d’outil des agents devient une note numérotée : sa source, sa requête SQL, son tableau et
                l’étape qui l’a produite. Survolez un chiffre de la réponse pour voir sa note.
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

        {palette && (
          <CommandPalette
            open
            initial={palette.initial}
            commands={commands}
            onClose={() => {
              setPalette(null);
              searchButton.current?.focus();
            }}
          />
        )}
        {detail && (
          <RunDetail
            open
            onClose={() => setDetail(null)}
            steps={runSteps}
            notes={detailTurn?.notes ?? notes}
            selected={detail.step}
            onSelect={(step) => openStep(step)}
            live={pending !== null && !detailTurn}
            elapsedMs={elapsed}
          />
        )}
      </div>
    </MotionConfig>
  );
}
