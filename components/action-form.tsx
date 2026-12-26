"use client";

import { Fragment, startTransition, useActionState, useState, type ReactNode } from "react";
import { errorText, savedText } from "@/components/ui";

type Props = {
  action: (previous: string, formData: FormData) => Promise<string>;
  button: string;
  pendingButton: string;
  buttonClassName: string;
  className?: string;
  confirm?: string; // asked before submitting
  done?: string; // said once the action has worked
  resetKey?: string | number | null; // when it changes, the fields go back to their saved values
  children?: ReactNode;
};

// A form with one button that waits while the action runs and shows its error, or `done`.
export function ActionForm({
  action,
  button,
  pendingButton,
  buttonClassName,
  className,
  confirm,
  done,
  resetKey,
  children,
}: Props) {
  const [error, formAction, pending] = useActionState(action, "");
  const [sent, setSent] = useState(false);
  const worked = sent && !pending && !error;

  return (
    <div>
      <form
        action={formAction}
        className={className}
        onChange={() => setSent(false)}
        // Submitted by hand because React clears the fields after a form action,
        // which would lose what the person typed when there's an error.
        onSubmit={(event) => {
          event.preventDefault();
          if (confirm && !window.confirm(confirm)) return;
          const data = new FormData(event.currentTarget);
          setSent(true);
          startTransition(() => formAction(data));
        }}
      >
        <Fragment key={resetKey}>{children}</Fragment>
        <button type="submit" className={buttonClassName} disabled={pending}>
          {pending ? pendingButton : button}
        </button>
      </form>
      {done && (
        <p role="status" className={worked ? `${savedText} mt-2` : undefined}>
          {worked && done}
        </p>
      )}
      {error && (
        <p role="alert" className={`${errorText} mt-2`}>
          {error}
        </p>
      )}
    </div>
  );
}
