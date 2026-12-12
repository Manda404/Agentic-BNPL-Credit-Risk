"use client";

import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { TriangleAlert } from "lucide-react";
import styles from "./workspace.module.css";

type Props = {
  markdown: string;
  activeNote: number | null;
  onNote: (note: number | null, reveal?: boolean) => void;
};

/** The answer, each sourced figure followed by its note call. */
export default function Answer({ markdown, activeNote, onNote }: Props) {
  const components: Components = {
    a({ href, children }) {
      const call = href?.match(/^#note-(\d+)$/);
      if (call) {
        const number = Number(call[1]);
        return (
          <button
            type="button"
            className={styles.figure}
            data-active={activeNote === number || undefined}
            aria-label={`${String(children)}, source : note ${number}`}
            onMouseEnter={() => onNote(number)}
            onMouseLeave={() => onNote(null)}
            onFocus={() => onNote(number)}
            onBlur={() => onNote(null)}
            onClick={() => onNote(number, true)}
          >
            {children}
            <sup aria-hidden>{number}</sup>
          </button>
        );
      }
      if (href === "#unsupported") {
        return (
          <mark className={styles.unsupportedFigure} title="Aucun outil ne donne ce chiffre">
            {children}
            <TriangleAlert size={12} aria-label="sans source" />
          </mark>
        );
      }
      return (
        <a href={href} target="_blank" rel="noreferrer">
          {children}
        </a>
      );
    },
    table({ children }) {
      return (
        <div className={styles.tableWrap}>
          <table>{children}</table>
        </div>
      );
    },
  };

  return (
    <div className={styles.prose}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {markdown}
      </ReactMarkdown>
    </div>
  );
}
