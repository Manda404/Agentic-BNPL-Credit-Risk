"use client";

import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import styles from "./workspace.module.css";

/** An action: `run` closes the palette first; `fill` instead puts text in its field. */
export type Command = { id: string; label: string; hint?: string; run?: () => void; fill?: string };

/** ⌘K: a filtered list of actions in a native modal dialog. `commands` is given the
 * query, so an action can depend on it (open application n° …). */
export default function CommandPalette({
  open,
  initial,
  onClose,
  commands,
}: {
  open: boolean;
  initial: string;
  onClose: () => void;
  commands: (query: string) => Command[];
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState(initial);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      input.current?.focus();
    }
    if (!open && d.open) d.close();
  }, [open]);

  const list = commands(query);
  const current = Math.min(active, Math.max(0, list.length - 1));

  function run(command: Command | undefined) {
    if (!command) return;
    if (command.fill !== undefined) {
      setQuery(command.fill);
      setActive(0);
      input.current?.focus();
      return;
    }
    onClose();
    command.run?.();
  }

  return (
    <dialog ref={dialog} className={styles.palette} onClose={onClose} aria-label="Commandes">
      <div className={styles.paletteField}>
        <Search size={16} aria-hidden />
        <input
          ref={input}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              const step = e.key === "ArrowDown" ? 1 : -1;
              setActive((current + step + list.length) % Math.max(1, list.length));
            } else if (e.key === "Enter") {
              e.preventDefault();
              run(list[current]);
            }
          }}
          placeholder="Une action, ou un numéro de demande…"
          aria-label="Rechercher une action"
          role="combobox"
          aria-expanded="true"
          aria-controls="palette-list"
          aria-activedescendant={list[current] ? `cmd-${list[current].id}` : undefined}
          autoComplete="off"
          spellCheck={false}
        />
        <kbd className={styles.kbd}>Échap</kbd>
      </div>
      <ul id="palette-list" role="listbox" className={styles.paletteList} aria-label="Actions">
        {list.length === 0 && <li className={styles.paletteEmpty}>Aucune action ne correspond.</li>}
        {list.map((c, i) => (
          <li
            key={c.id}
            id={`cmd-${c.id}`}
            role="option"
            aria-selected={i === current}
            className={styles.paletteItem}
            onPointerMove={() => setActive(i)}
            onClick={() => run(c)}
          >
            <span>{c.label}</span>
            {c.hint && <span className={`${styles.paletteHint} num`}>{c.hint}</span>}
          </li>
        ))}
      </ul>
    </dialog>
  );
}
