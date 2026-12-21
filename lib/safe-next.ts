// Where to send someone after sign-in. Only paths on this site are allowed,
// so a crafted link can't redirect people to another website.
export function safeNext(value: string | null | undefined): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) {
    return "/";
  }
  return value;
}
