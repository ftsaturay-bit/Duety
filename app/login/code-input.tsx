"use client";

import { useState, type Ref } from "react";

// How many digits the sign-in email has. Must match the email code length in Supabase Auth.
export const codeLength = 6;

const digitsOf = (text: string) => text.replace(/\D/g, "").slice(0, codeLength);

type Props = {
  id: string;
  ref: Ref<HTMLInputElement>;
  value: string;
  onChange: (code: string) => void;
  readOnly: boolean;
  invalid: boolean;
};

// One box per digit. The boxes are only drawn: a single see-through text box lies over
// them, so pasting, phone autofill and screen readers work as usual.
export function CodeInput({ id, ref, value, onChange, readOnly, invalid }: Props) {
  const [focused, setFocused] = useState(false);
  const active = Math.min(value.length, codeLength - 1);

  return (
    <div className="relative">
      <div aria-hidden="true" className="flex gap-2">
        {Array.from({ length: codeLength }, (_, i) => (
          <span
            key={i}
            className={`grid h-13 min-w-0 flex-1 place-items-center rounded-control border bg-card text-xl font-semibold transition-colors duration-150 ${
              invalid ? "border-danger" : value[i] ? "border-ink" : "border-field"
            } ${focused && i === active ? "outline-2 outline-ink" : ""}`}
          >
            {value[i] && (
              <span className="transition-opacity duration-150 starting:opacity-0">{value[i]}</span>
            )}
          </span>
        ))}
      </div>
      <input
        id={id}
        ref={ref}
        className="absolute inset-0 size-full cursor-text opacity-0"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern={`[0-9]{${codeLength}}`}
        required
        autoFocus
        readOnly={readOnly}
        aria-invalid={invalid}
        value={value}
        onChange={(event) => onChange(digitsOf(event.target.value))}
        // A pasted code replaces what's there, wherever the cursor is.
        onPaste={(event) => {
          event.preventDefault();
          const code = digitsOf(event.clipboardData.getData("text"));
          if (code && !readOnly) onChange(code);
        }}
        // The cursor can't be seen, so it stays after the last digit.
        onSelect={({ currentTarget: box }) => {
          if (box.selectionStart === box.selectionEnd && box.selectionEnd !== box.value.length) {
            box.setSelectionRange(box.value.length, box.value.length);
          }
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
      />
    </div>
  );
}
