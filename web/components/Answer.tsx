import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { TriangleAlert } from "lucide-react";
import styles from "./workspace.module.css";

// Module-level and prop-free: hovering a figure never re-renders the answer. The highlight
// is a data attribute on the workspace shell (see Workspace), matched in CSS.
const COMPONENTS: Components = {
  a({ href, children }) {
    const call = href?.match(/^#note-(\d+)$/);
    if (call) {
      const n = call[1];
      return (
        <button type="button" className={styles.figure} data-note={n} data-kind="figure">
          {children}
          <span className={styles.pastille} aria-hidden>
            {n}
          </span>
          <span className="visually-hidden">, source : note {n}</span>
        </button>
      );
    }
    if (href === "#unsupported") {
      return (
        <mark className={styles.unsupportedFigure}>
          {children}
          <TriangleAlert size={12} aria-hidden />
          <span className="visually-hidden"> (chiffre sans source)</span>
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
  code({ children }) {
    return <code translate="no">{children}</code>;
  },
};

/** The answer's markdown, each sourced figure followed by its note call. */
export default function Answer({ markdown }: { markdown: string }) {
  return (
    <div className={styles.prose}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={COMPONENTS}>
        {markdown}
      </ReactMarkdown>
    </div>
  );
}
