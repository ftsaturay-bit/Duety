// Shared class names so every screen matches vault/Reference/Design.md.

export const page =
  "flex min-h-dvh items-center justify-center px-4 py-10";

export const card =
  "w-full max-w-sm rounded-card border border-line bg-card p-6 sm:p-8";

export const cardWide =
  "w-full max-w-2xl rounded-card border border-line bg-card p-6 sm:p-8";

export const heading = "text-2xl font-semibold tracking-tight";

export const sectionHeading = "text-sm font-semibold";

export const hint = "text-sm text-muted";

const pill =
  "inline-flex h-11 w-full items-center justify-center gap-2 rounded-full px-5 text-sm font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-60";

export const buttonPrimary = `${pill} bg-ink text-white hover:bg-black`;

export const buttonSecondary = `${pill} border border-line bg-card text-ink hover:bg-canvas`;

export const buttonSmall =
  "h-11 shrink-0 rounded-full border border-line bg-card px-5 text-sm font-medium transition-colors duration-150 hover:bg-canvas disabled:cursor-not-allowed disabled:opacity-60";

export const buttonText =
  "text-sm text-muted underline-offset-4 transition-colors duration-150 hover:text-ink hover:underline";

export const input =
  "h-11 w-full rounded-full border border-line bg-card px-5 text-sm text-ink placeholder:text-muted";

export const label = "mb-2 block text-sm font-medium";

export const errorText = "text-sm text-danger";
