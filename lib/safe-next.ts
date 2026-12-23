// Where to send someone after sign-in. Only paths on this site are allowed,
// so a crafted link can't redirect people to another website.
export function safeNext(value: string | null | undefined): string {
  // Browsers drop tabs and line breaks, so "/<tab>/site" would become "//site".
  if (!value || !/^\/(?![\/\\])/.test(value) || /[\t\r\n]/.test(value)) {
    return "/";
  }
  return value;
}
