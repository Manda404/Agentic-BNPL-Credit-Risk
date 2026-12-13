"use client";

import { useEffect, useState } from "react";
import styles from "./login.module.css";

// Demo sentence: written word by word, figures in mono with their note call.
const TOKENS: { text: string; figure?: boolean }[] = [
  ..."La demande 106 est à risque : sa probabilité de défaut est de".split(" ").map((text) => ({ text })),
  { text: "0,587", figure: true },
  ..."au-dessus du seuil de".split(" ").map((text) => ({ text })),
  { text: "0,276", figure: true },
  ...". Le score de crédit pèse le plus.".split(" ").map((text) => ({ text })),
];
const SENTENCE =
  "La demande 106 est à risque : sa probabilité de défaut est de 0,587, au-dessus du seuil de 0,276. Le score de crédit pèse le plus.";

export default function DemoAnswer() {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    // Reduced motion: the whole sentence at once.
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = setInterval(() => {
      setShown((n) => {
        if (reduce || n + 1 >= TOKENS.length) clearInterval(timer);
        return reduce ? TOKENS.length : Math.min(n + 1, TOKENS.length);
      });
    }, reduce ? 0 : 70);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className={styles.card}>
      <p className={styles.cardTitle}>
        <span className={styles.live} aria-hidden />
        réponse en cours
      </p>
      <div className={styles.answer}>
        <p className={styles.answerText}>
          <span className="visually-hidden">{SENTENCE}</span>
          <span aria-hidden>
            {TOKENS.slice(0, shown).map((t, i) =>
              t.figure ? (
                <span key={i}>
                  {" "}
                  <span className={styles.figure}>
                    {t.text}
                    <span className={styles.pill}>1</span>
                  </span>
                  {TOKENS[i + 1]?.text.startsWith(".") ? "" : ","}
                </span>
              ) : (
                <span key={i}>{(i > 0 && !t.text.startsWith(".") ? " " : "") + t.text}</span>
              ),
            )}
            <span className={styles.caret} />
          </span>
        </p>
        <div className={styles.note} aria-hidden>
          <span className={styles.noteCall}>1</span>
          <span>
            <span className={styles.noteAgent}>Agent explication</span>
            <span className={styles.noteMeta}>explain_application</span>
            <span className={styles.noteMeta}>Modèle 2026-12-08</span>
          </span>
        </div>
      </div>
    </div>
  );
}
