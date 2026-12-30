// Shared class names so every screen matches vault/Reference/Design.md.

export const page =
  "flex min-h-dvh items-center justify-center px-4 py-10";

export const card =
  "w-full max-w-sm rounded-card border border-line bg-card p-6 sm:p-8";

export const cardWide =
  "w-full max-w-2xl rounded-card border border-line bg-card p-6 sm:p-8";

// One block on a screen with several.
export const panelShape = "min-w-0 rounded-card border p-5";

export const panel = `${panelShape} border-line bg-card`;

export const heading = "font-serif text-3xl leading-tight font-medium";

export const sectionHeading = "font-serif text-xl font-medium";

// A list that scrolls inside its panel; give it a max height. The side padding
// keeps focus rings from being cut off, and the scrollbar always has its space,
// so nothing moves when it appears.
export const scrollList =
  "-mx-2 divide-y divide-line overflow-y-auto px-2 [scrollbar-gutter:stable] [scrollbar-color:var(--color-field)_transparent] [scrollbar-width:thin]";

export const hint = "text-sm text-muted";

// Hand cursor, quick fade and a slight shrink while pressed.
const press =
  "cursor-pointer transition-[color,background-color,border-color,scale] duration-150 not-disabled:active:scale-[0.98] motion-reduce:active:scale-100 disabled:cursor-not-allowed disabled:opacity-60";

const pill =
  `${press} inline-flex h-11 w-full items-center justify-center gap-2 rounded-control px-5 text-sm font-medium`;

export const buttonPrimary = `${pill} bg-main text-on-main not-disabled:hover:bg-main/75`;

export const buttonSecondary = `${pill} border border-line bg-card text-ink not-disabled:hover:bg-soft`;

export const buttonSmall =
  `${press} h-11 shrink-0 rounded-control border border-line bg-card px-5 text-sm font-medium not-disabled:hover:bg-soft`;

// One of a few answers side by side. It fills in while it's the chosen one.
export const buttonChoice =
  `${press} h-11 min-w-0 flex-1 rounded-control border border-line bg-card text-sm font-medium not-disabled:hover:bg-soft aria-pressed:border-main aria-pressed:bg-main aria-pressed:text-on-main aria-pressed:not-disabled:hover:bg-main/75`;

export const buttonText =
  "inline-flex min-h-11 cursor-pointer items-center text-sm text-muted underline-offset-4 transition-colors duration-150 hover:text-ink hover:underline";

export const input =
  "h-11 w-full rounded-control border border-field bg-card px-5 text-sm text-ink transition-colors duration-150 placeholder:text-muted hover:border-ink";

export const label = "mb-2 block text-sm font-medium";

export const errorText = "text-sm text-danger";

export const savedText = "text-sm font-medium text-good";
