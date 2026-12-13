"use client";

import { Moon, Sun } from "lucide-react";

/** Flips the theme on <html> and remembers it; the icon shown is chosen by CSS, so no hydration guess. */
export default function ThemeToggle({ className }: { className?: string }) {
  function toggle() {
    const root = document.documentElement;
    const next = root.dataset.theme === "light" ? "dark" : "light";
    root.dataset.theme = next;
    localStorage.setItem("theme", next);
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", next === "light" ? "#f6f8fa" : "#0b1016");
  }
  return (
    <button type="button" className={className} onClick={toggle} data-theme-toggle title="Thème clair ou sombre">
      <Moon size={16} aria-hidden className="theme-icon-dark" />
      <Sun size={16} aria-hidden className="theme-icon-light" />
      <span className="visually-hidden">Changer de thème (clair ou sombre)</span>
    </button>
  );
}
