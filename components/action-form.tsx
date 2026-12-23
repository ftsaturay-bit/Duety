"use client";

import { useActionState, type ReactNode } from "react";
import { errorText } from "@/components/ui";

type Props = {
  action: (previous: string, formData: FormData) => Promise<string>;
  button: string;
  pendingButton: string;
  buttonClassName: string;
  className?: string;
  confirm?: string; // asked before submitting
  children?: ReactNode;
};

// A form with one button that waits while the action runs and shows its error.
export function ActionForm({
  action,
  button,
  pendingButton,
  buttonClassName,
  className,
  confirm,
  children,
}: Props) {
  const [error, formAction, pending] = useActionState(action, "");

  return (
    <>
      <form
        action={formAction}
        className={className}
        onSubmit={(event) => {
          if (confirm && !window.confirm(confirm)) event.preventDefault();
        }}
      >
        {children}
        <button type="submit" className={buttonClassName} disabled={pending}>
          {pending ? pendingButton : button}
        </button>
      </form>
      {error && (
        <p role="alert" className={`${errorText} mt-2`}>
          {error}
        </p>
      )}
    </>
  );
}
