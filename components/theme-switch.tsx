"use client";

import { useSyncExternalStore } from "react";
import { ThemeIcon } from "@/components/icons";

const device = () => window.matchMedia("(prefers-color-scheme: dark)");
const deviceTheme = () => (device().matches ? "dark" : "light");
const currentTheme = () => document.documentElement.dataset.theme ?? deviceTheme();

function subscribe(update: () => void) {
  const query = device();
  query.addEventListener("change", update);
  window.addEventListener("theme", update);
  return () => {
    query.removeEventListener("change", update);
    window.removeEventListener("theme", update);
  };
}

// Picking the device's own mode clears the choice, so Duety follows the device again.
function pick(theme: string) {
  const root = document.documentElement;
  const same = theme === deviceTheme();
  if (same) delete root.dataset.theme;
  else root.dataset.theme = theme;
  try {
    if (same) localStorage.removeItem("theme");
    else localStorage.setItem("theme", theme);
  } catch {
    // Storage is blocked: the choice lasts until the page reloads.
  }
  window.dispatchEvent(new Event("theme"));
}

export function ThemeSwitch() {
  const dark = useSyncExternalStore(subscribe, currentTheme, () => "light") === "dark";

  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      onClick={() => pick(dark ? "light" : "dark")}
      className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors duration-150 hover:bg-soft"
    >
      <ThemeIcon />
      Dark mode
      {/* Drawn with CSS only, so it's right before the page's code has loaded. */}
      <span
        aria-hidden="true"
        className="ml-auto flex h-5 w-9 items-center rounded-full bg-field p-0.5 dark:bg-main"
      >
        <span className="size-4 rounded-full bg-white transition-transform duration-150 dark:translate-x-4 dark:bg-on-main" />
      </span>
    </button>
  );
}
