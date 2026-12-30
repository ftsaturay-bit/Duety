"use client";

import { useLayoutEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  buttonPrimary,
  buttonSecondary,
  buttonText,
  card,
  errorText,
  heading,
  hint,
  input,
  label,
} from "@/components/ui";

type Props = { next: string; linkFailed: boolean };

export function LoginForm({ next, linkFailed }: Props) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(
    linkFailed ? "That sign-in link didn't work. Please try again." : "",
  );

  // Next.js keeps this page hidden after sign-in and shows it again after signing
  // out, so it starts over when it's hidden.
  useLayoutEffect(
    () => () => {
      setEmail("");
      setCode("");
      setSent(false);
      setBusy(false);
      setError("");
    },
    [],
  );

  function callbackUrl() {
    return `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;
  }

  async function signInWithGoogle() {
    setBusy(true);
    setError("");
    const { error } = await createClient().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: callbackUrl() },
    });
    if (error) {
      setError("Google sign-in isn't available right now. Please try email instead.");
      setBusy(false);
    }
  }

  async function sendEmail(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const { error } = await createClient().auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: callbackUrl() },
    });
    setBusy(false);
    if (error) {
      setError(
        error.status === 429
          ? "Too many emails sent. Please wait a minute and try again."
          : "We couldn't send the email. Check the address and try again.",
      );
      return;
    }
    setSent(true);
  }

  async function verifyCode(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const { error } = await createClient().auth.verifyOtp({
      email: email.trim(),
      token: code.trim(),
      type: "email",
    });
    if (error) {
      setError("That code didn't work. Check it, or request a new email.");
      setBusy(false);
      return;
    }
    router.replace(next);
    router.refresh();
  }

  if (sent) {
    return (
      <section className={card} aria-labelledby="sent-heading">
        <h1 id="sent-heading" className={heading}>
          Check your email
        </h1>
        <p className={`${hint} mt-2`}>
          We sent a sign-in email to <span className="font-medium text-ink">{email.trim()}</span>.
          Open the link on this device, or enter the code from the email.
        </p>

        <form onSubmit={verifyCode} className="mt-6 space-y-3">
          <div>
            <label htmlFor="code" className={label}>
              Code
            </label>
            <input
              id="code"
              className={`${input} tracking-[0.3em]`}
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6,10}"
              maxLength={10}
              required
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            />
          </div>
          <button type="submit" className={buttonPrimary} disabled={busy}>
            {busy ? "Checking…" : "Sign in"}
          </button>
        </form>

        {error && (
          <p role="alert" className={`${errorText} mt-4`}>
            {error}
          </p>
        )}

        <button
          type="button"
          className={`${buttonText} mt-3 -mb-3`}
          onClick={() => {
            setSent(false);
            setCode("");
            setError("");
          }}
        >
          Use a different email
        </button>
      </section>
    );
  }

  return (
    <section className={card} aria-labelledby="login-heading">
      <h1 id="login-heading" className={heading}>
        Duety
      </h1>
      <p className={`${hint} mt-1`}>Sign in to continue.</p>

      <button
        type="button"
        className={`${buttonSecondary} mt-6`}
        onClick={signInWithGoogle}
        disabled={busy}
      >
        <GoogleMark />
        Continue with Google
      </button>

      <div className="my-6 flex items-center gap-3" aria-hidden="true">
        <span className="h-px flex-1 bg-line" />
        <span className={hint}>or</span>
        <span className="h-px flex-1 bg-line" />
      </div>

      <form onSubmit={sendEmail} className="space-y-3">
        <div>
          <label htmlFor="email" className={label}>
            Email
          </label>
          <input
            id="email"
            type="email"
            className={input}
            autoComplete="email"
            placeholder="you@school.edu"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <button type="submit" className={buttonPrimary} disabled={busy}>
          {busy ? "Sending…" : "Email me a sign-in link"}
        </button>
      </form>

      {error && (
        <p role="alert" className={`${errorText} mt-4`}>
          {error}
        </p>
      )}
    </section>
  );
}

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.2-.1-2.3-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.2-.1-2.3-.4-3.5z" />
    </svg>
  );
}
