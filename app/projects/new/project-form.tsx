"use client";

import { startTransition, useActionState, useState } from "react";
import { createProject } from "@/app/actions";
import { buttonPrimary, errorText, hint, input, label } from "@/components/ui";

const modes = [
  { value: "majority", text: "More than half of the members" },
  { value: "leader", text: "Only the leader" },
  { value: "count", text: "A set number of members" },
];

export function ProjectForm() {
  const [errors, action, pending] = useActionState(createProject, []);
  const [mode, setMode] = useState("majority");

  const error = (name: (typeof errors)[number], message: string) =>
    errors.includes(name) && (
      <p id={name} role="alert" className={`${errorText} mt-2`}>
        {message}
      </p>
    );
  const invalid = (name: (typeof errors)[number]) =>
    errors.includes(name) ? { "aria-invalid": true, "aria-describedby": name } : {};

  return (
    <form
      className="mt-6 space-y-5"
      // Submitted by hand because React clears the fields after a form action,
      // which would lose what the person typed when there's an error.
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => action(data));
      }}
    >
      <div>
        <label htmlFor="name" className={label}>
          Project name
        </label>
        <input id="name" name="name" className={input} maxLength={120} required {...invalid("name_invalid")} />
        {error("name_invalid", "Enter a name of up to 120 characters.")}
      </div>

      <div>
        <label htmlFor="final_deadline" className={label}>
          Final deadline <span className="font-normal text-muted">(Philippine time)</span>
        </label>
        <input
          id="final_deadline"
          name="final_deadline"
          type="datetime-local"
          className={input}
          required
          {...invalid("deadline_invalid")}
        />
        {error("deadline_invalid", "Choose a date and time in the future.")}
      </div>

      <div>
        <label htmlFor="prof_email" className={label}>
          Prof&apos;s email
        </label>
        <input
          id="prof_email"
          name="prof_email"
          type="email"
          className={input}
          maxLength={254}
          autoComplete="off"
          required
          {...invalid("prof_email_invalid")}
        />
        {error("prof_email_invalid", "Enter a valid email address.")}
      </div>

      <fieldset>
        <legend className={label}>Who approves finished work?</legend>
        <div className="space-y-3">
          {modes.map(({ value, text }) => (
            <label key={value} className="flex items-center gap-3 text-sm">
              <input
                type="radio"
                name="approval_mode"
                value={value}
                checked={mode === value}
                onChange={() => setMode(value)}
                className="size-4 shrink-0 accent-ink"
              />
              {text}
            </label>
          ))}
        </div>
        {mode === "count" && (
          <div className="mt-4">
            <label htmlFor="approval_count" className={label}>
              How many members?
            </label>
            <input
              id="approval_count"
              name="approval_count"
              type="number"
              min={1}
              max={999}
              className={input}
              required
              {...invalid("approval_invalid")}
            />
          </div>
        )}
        {error("approval_invalid", "Choose an approval rule. A set number must be at least 1.")}
      </fieldset>

      <button type="submit" className={buttonPrimary} disabled={pending}>
        {pending ? "Creating…" : "Create project"}
      </button>
      {error("failed", "We couldn't create the project. Please try again.")}
      <p className={hint}>You&apos;ll get an invite link to share with your group.</p>
    </form>
  );
}
