"use client";

import { useLayoutEffect, useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { castVote } from "@/app/actions";
import { useNotice } from "@/components/notice";
import { buttonChoice, buttonSmall, errorText, hint, input, label } from "@/components/ui";

type Choice = "approve" | "changes";

type Props = {
  taskId: string;
  title: string;
  submittedAt: string; // the version on screen, exactly as the database wrote it
  canReview: boolean;
  myChoice: Choice | null;
  isNamed: boolean; // the leader decides alone, so the log names them
};

// Approve someone's work or ask for changes. Nothing is sent before "Send answer",
// because one answer can already decide it.
export function ReviewWork({ taskId, title, submittedAt, canReview, myChoice, isNamed }: Props) {
  const say = useNotice();
  const [choice, setChoice] = useState<Choice | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  // A newer version came in, so an answer picked for the old one doesn't carry over.
  const [version, setVersion] = useState(submittedAt);
  if (version !== submittedAt) {
    setVersion(submittedAt);
    setChoice(null);
  }

  // Next.js keeps the page hidden after you leave it, so start over then.
  useLayoutEffect(
    () => () => {
      setChoice(null);
      setReason("");
      setError("");
    },
    [],
  );

  function send() {
    const formData = new FormData();
    formData.set("task_id", taskId);
    formData.set("submitted_at", submittedAt);
    formData.set("choice", choice ?? "");
    formData.set("reason", reason);
    setError("");
    startTransition(async () => {
      let problem: string;
      try {
        problem = await castVote("", formData);
      } catch (thrown) {
        unstable_rethrow(thrown); // Next.js uses errors for redirects
        problem = "We couldn't reach Duety. Check your internet and try again.";
      }
      if (problem) return setError(problem);
      setChoice(null);
      setReason("");
      say(choice === "approve" ? `You approved "${title}".` : `You asked for changes to "${title}".`);
    });
  }

  const shown = choice ?? myChoice;
  const pick = (value: Choice) => () => {
    setChoice(value === myChoice ? null : value);
    setError("");
  };

  return (
    <div className="space-y-3 text-sm empty:hidden">
      {canReview && (
        <>
          <div role="group" aria-label={`Your answer to "${title}"`} className="flex gap-2">
            <button
              type="button"
              className={buttonChoice}
              aria-pressed={shown === "approve"}
              disabled={pending}
              onClick={pick("approve")}
            >
              Approve
            </button>
            <button
              type="button"
              className={buttonChoice}
              aria-pressed={shown === "changes"}
              disabled={pending}
              onClick={pick("changes")}
            >
              Ask for changes
            </button>
          </div>
          {choice === "changes" && (
            <label className="block">
              <span className={label}>What needs to change?</span>
              <textarea
                value={reason}
                onChange={(event) => {
                  setReason(event.target.value);
                  setError("");
                }}
                maxLength={1000}
                rows={3}
                disabled={pending}
                className={`${input} h-auto py-3`}
              />
            </label>
          )}
          {choice ? (
            <>
              <p className={hint}>
                {choice === "changes" && "This sends the work back right away. "}
                {isNamed
                  ? "The activity log will show your name."
                  : "Duety won't show your name, but in a small group people may guess."}
              </p>
              <button type="button" className={buttonSmall} disabled={pending} onClick={send}>
                {pending ? "Sending…" : "Send answer"}
              </button>
            </>
          ) : (
            myChoice === "approve" && (
              <p className={hint}>You approved this. You can still ask for changes while it&apos;s waiting.</p>
            )
          )}
        </>
      )}
      {error && (
        <p role="alert" className={errorText}>
          {error}
        </p>
      )}
    </div>
  );
}
