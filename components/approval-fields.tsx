"use client";

import { useState, type ComponentProps } from "react";
import { input, label } from "@/components/ui";

const modes = [
  { value: "majority", text: "More than half of the members" },
  { value: "leader", text: "Only the leader" },
  { value: "count", text: "A set number of members" },
];

type Props = {
  mode?: string;
  count?: number | null;
  countProps?: ComponentProps<"input">;
};

// The approval rule choices, used when creating a project and in its settings.
export function ApprovalFields({ mode: savedMode = "majority", count, countProps }: Props) {
  const [mode, setMode] = useState(savedMode);

  return (
    <>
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
            defaultValue={count ?? undefined}
            className={input}
            required
            {...countProps}
          />
        </div>
      )}
    </>
  );
}
