"use client";

import { createContext, use, useState } from "react";

// Sign in or create an account: the switch is in the page header, the form far below it.
const Mode = createContext<{ creating: boolean; toggle: () => void }>({ creating: false, toggle: () => {} });

export function LoginModeProvider({ children }: { children: React.ReactNode }) {
  const [creating, setCreating] = useState(false);
  return <Mode value={{ creating, toggle: () => setCreating((c) => !c) }}>{children}</Mode>;
}

export function useLoginMode() {
  return use(Mode);
}

export function ModeSwitch({ className }: { className?: string }) {
  const { creating, toggle } = useLoginMode();
  return (
    <button
      type="button"
      className={className}
      onClick={() => {
        toggle();
        // The form is further down the page: take the user to its first field.
        requestAnimationFrame(() => document.getElementById("name")?.focus());
      }}
    >
      {creating ? "Se connecter" : "Créer un compte"}
    </button>
  );
}
