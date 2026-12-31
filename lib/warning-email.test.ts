import { expect, it } from "vitest";
import { sendFailure, warningEmail, type EmailItem } from "./warning-email";

const now = Date.parse("2026-03-10T09:00:00Z");
const item = (kind: EmailItem["kind"], title: string, project = "Science fair"): EmailItem => ({
  kind,
  project,
  task: { title, agreed_hours: 3, deadline: "2026-03-10T12:00:00+00:00", status: "assigned", current_owner: "me" },
});
const rest = "It takes about 3 hours and is due Mar 10, 2026, 8:00 PM.";

it("groups the tasks by project and links to the notifications", () => {
  const items = [item("nudge", "Poster"), item("at_risk", "Script"), item("group_alert", "Survey", "Thesis")];
  expect(warningEmail(items, "https://duety.test", now)).toEqual({
    subject: "Reminder about 3 tasks",
    text: `Hi! Here's a reminder from Duety.

Science fair

- It's a good time to start Poster.
  ${rest}
  Only you were told about this one.

- Script is at risk of being late.
  ${rest}

Thesis

- Survey isn't finished yet.
  ${rest}

See your notifications: https://duety.test/notifications
`,
  });
});

it("keeps typed text on one line and out of the subject", () => {
  const { subject, text } = warningEmail(
    [item("group_alert", "Poster\r\nBcc: x@y.test\u2028\u0000<b>hi</b>", "Fair\n\nBuy now")],
    "https://duety.test",
    now,
  );
  expect(subject).toBe("Reminder about a task");
  expect(text).toContain("\nFair Buy now\n");
  expect(text).toContain("\n- Poster Bcc: x@y.test <b>hi</b> isn't finished yet.\n");
});

it("tries again only when the email surely didn't go out", () => {
  const refused = [
    { code: "ESOCKET", command: "CONN", syscall: "connect" },
    { code: "ETIMEDOUT", command: "CONN", timeoutType: "GREETING_TIMEOUT" as const },
    { code: "EDNS", command: "CONN" },
    { code: "EAUTH", command: "AUTH PLAIN", responseCode: 535 },
  ];
  for (const error of refused) expect(sendFailure(error)).toEqual({ result: "refused", down: true });
  // The server said no to this one email. The next may be fine.
  expect(sendFailure({ code: "EENVELOPE", command: "RCPT TO", responseCode: 550 })).toEqual({ result: "refused", down: false });
  expect(sendFailure({ code: "EMESSAGE", command: "DATA", responseCode: 451 })).toEqual({ result: "refused", down: false });

  const unclear = [
    { code: "ETIMEDOUT", command: "CONN", timeoutType: "SOCKET_TIMEOUT" as const },
    { code: "ECONNECTION", command: "CONN" },
    { code: "ESOCKET", command: "CONN", syscall: "read" },
    { code: "EABORT" },
    {},
  ];
  for (const error of unclear) expect(sendFailure(error)).toEqual({ result: "unclear", down: true });
});
