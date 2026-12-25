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

export const hint = "text-sm text-muted";

const pill =
  "inline-flex h-11 w-full items-center justify-center gap-2 rounded-control px-5 text-sm font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-60";

export const buttonPrimary = `${pill} bg-main text-on-main hover:bg-main/85`;

export const buttonSecondary = `${pill} border border-line bg-card text-ink hover:bg-side`;

export const buttonSmall =
  "h-11 shrink-0 rounded-control border border-line bg-card px-5 text-sm font-medium transition-colors duration-150 hover:bg-side disabled:cursor-not-allowed disabled:opacity-60";

export const buttonText =
  "text-sm text-muted underline-offset-4 transition-colors duration-150 hover:text-ink hover:underline";

export const input =
  "h-11 w-full rounded-control border border-field bg-card px-5 text-sm text-ink placeholder:text-muted";

export const label = "mb-2 block text-sm font-medium";

export const errorText = "text-sm text-danger";

export const savedText = "text-sm font-medium text-good";
