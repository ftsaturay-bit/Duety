import type { NodemailerError } from "nodemailer";
import { describeNotice, type Notice, type NoticeKind } from "./notices";

export type EmailItem = { kind: NoticeKind; project: string; task: Notice["tasks"] };

// Titles and project names are typed by people: keep each one on its own line.
const oneLine = (text: string) => text.replace(/[\s\p{Cc}]+/gu, " ").trim();

// One person's waiting warnings as a plain-text email. The subject never names a
// task or project, because it shows on a lock screen. `items` come sorted by project.
export function warningEmail(items: EmailItem[], origin: string, now: number) {
  const lines = ["Hi! Here's a reminder from Duety."];
  items.forEach(({ kind, project, task }, i) => {
    if (project !== items[i - 1]?.project) lines.push("", oneLine(project));
    const { title, detail } = describeNotice(kind, task, now);
    lines.push("", `- ${oneLine(title)}`, `  ${oneLine(detail)}`);
    if (kind === "nudge") lines.push("  Only you were told about this one.");
  });
  lines.push("", `See your notifications: ${origin}/notifications`, "");
  return {
    subject: items.length === 1 ? "Reminder about a task" : `Reminder about ${items.length} tasks`,
    text: lines.join("\n"),
  };
}

// What a nodemailer error means. "refused" surely wasn't delivered and may be tried
// again. "unclear" may have been (the connection was lost partway), so it isn't.
// `down` means the next email would fail too: no connection or no login.
export function sendFailure(error: Partial<NodemailerError>): { result: "refused" | "unclear"; down: boolean } {
  // "CONN" is every error of the connection itself, before and after sending.
  const aboutThisEmail = /^(MAIL FROM|RCPT TO|DATA)$/.test(error.command ?? "");
  const refused =
    (error.responseCode ?? 0) >= 400 ||
    (!!error.command && error.command !== "CONN") ||
    error.code === "EDNS" ||
    error.code === "ETLS" ||
    error.syscall === "connect" ||
    (!!error.timeoutType && error.timeoutType !== "SOCKET_TIMEOUT");
  return { result: refused ? "refused" : "unclear", down: !aboutThisEmail };
}
