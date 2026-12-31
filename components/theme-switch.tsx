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

// Reads the mode when it switches, not on the click, so a quick second click switches back.
const toggle = () => pick(currentTheme() === "dark" ? "light" : "dark");

// The new mode spreads out from the switch where the browser can. See globals.css.
function spread(button: HTMLElement) {
  if (!document.startViewTransition) return toggle();
  const from = (button.lastElementChild ?? button).getBoundingClientRect();
  const x = from.left + from.width / 2;
  const y = from.top + from.height / 2;
  // Far enough to reach the corner that is furthest away.
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const { style } = document.documentElement;
  style.setProperty("--spread-from", `${x}px ${y}px`);
  style.setProperty("--spread-radius", `${radius}px`);
  // ready fails when another click cuts the spread short. The mode has still changed.
  document.startViewTransition(toggle).ready.catch(() => {});
}

export function ThemeSwitch() {
  const dark = useSyncExternalStore(subscribe, currentTheme, () => "light") === "dark";

  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      onClick={(e) => spread(e.currentTarget)}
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
