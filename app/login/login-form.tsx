"use client";

import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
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
import { CodeInput, codeLength } from "./code-input";

const resendWait = 60; // seconds; Supabase refuses a new email to the same address sooner

type Props = { next: string; linkFailed: boolean };

export function LoginForm({ next, linkFailed }: Props) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState<"" | "google" | "sending" | "checking">("");
  const [resent, setResent] = useState(false);
  const [wrongCode, setWrongCode] = useState(false);
  const [canResendAt, setCanResendAt] = useState(0);
  const [waitLeft, setWaitLeft] = useState(0);
  const codeBox = useRef<HTMLInputElement>(null);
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
      setBusy("");
      setResent(false);
      setWrongCode(false);
      setCanResendAt(0);
      setWaitLeft(0);
      setError("");
    },
    [],
  );

  // Counts by the clock, so it's still right after the person was away reading the email.
  useEffect(() => {
    if (!canResendAt) return;
    const timer = setInterval(() => {
      const left = Math.max(0, Math.ceil((canResendAt - Date.now()) / 1000));
      setWaitLeft(left);
      if (left === 0) clearInterval(timer);
    }, 500);
    return () => clearInterval(timer);
  }, [canResendAt]);

  function callbackUrl() {
    return `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;
  }

  async function signInWithGoogle() {
    setBusy("google");
    setError("");
    const { error } = await createClient().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: callbackUrl() },
    });
    if (error) {
      setError("Google sign-in isn't available right now. Please try email instead.");
      setBusy("");
    }
  }

  async function sendEmail() {
    setBusy("sending");
    setError("");
    setResent(false);
    setWrongCode(false);
    const { error } = await createClient().auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: callbackUrl() },
    });
    setBusy("");
    if (error) {
      setError(
        error.status === 429
          ? "Too many emails sent. Please wait a minute and try again."
          : "We couldn't send the email. Check the address and try again.",
      );
      return;
    }
    setCode("");
    setResent(sent);
    setSent(true);
    setWaitLeft(resendWait);
    setCanResendAt(Date.now() + resendWait * 1000);
    codeBox.current?.focus();
  }

  async function verifyCode(token: string) {
    if (busy) return;
    setBusy("checking");
    setError("");
    setResent(false);
    const { error } = await createClient().auth.verifyOtp({
      email: email.trim(),
      token,
      type: "email",
    });
    if (error) {
      setBusy("");
      codeBox.current?.focus();
      if (error.name === "AuthRetryableFetchError") {
        setError("We couldn't reach Duety. Check your internet and try again.");
        return;
      }
      setCode("");
      setWrongCode(true);
      setError("That code didn't work. Try again, or send a new code.");
      return;
    }
    router.replace(next);
    router.refresh();
  }

  // The last digit signs in by itself.
  function typeCode(value: string) {
    setCode(value);
    setWrongCode(false);
    if (value.length === codeLength && value !== code) verifyCode(value);
  }

  if (sent) {
    return (
      <section className={card} aria-labelledby="sent-heading">
        <h1 id="sent-heading" className={heading}>
          Check your email
        </h1>
        <p className={`${hint} mt-2`}>
          We sent a code to{" "}
          <span className="font-medium break-words text-ink">{email.trim()}</span>. Enter it here, or
          open the link in the email in this browser.
        </p>

        <form
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            verifyCode(code);
          }}
          className="mt-6 space-y-4"
        >
          <div>
            <label htmlFor="code" className={label}>
              Code
            </label>
            <CodeInput
              id="code"
              ref={codeBox}
              value={code}
              onChange={typeCode}
              readOnly={busy !== ""}
              invalid={wrongCode}
            />
          </div>
          <button type="submit" className={buttonPrimary} disabled={busy !== ""}>
            {busy === "checking" ? "Checking…" : "Sign in"}
          </button>
        </form>

        {error && (
          <p role="alert" className={`${errorText} mt-4`}>
            {error}
          </p>
        )}

        <p role="status" className={resent ? `${hint} mt-4` : undefined}>
          {resent && "We sent a new code. The old one no longer works."}
        </p>

        <div className="mt-3 -mb-3 flex flex-wrap justify-between gap-x-4">
          <button
            type="button"
            className={`${buttonText} tabular-nums disabled:cursor-not-allowed disabled:no-underline disabled:hover:text-muted`}
            disabled={busy !== "" || waitLeft > 0}
            onClick={sendEmail}
          >
            {busy === "sending"
              ? "Sending…"
              : waitLeft > 0
                ? `Send a new code in ${waitLeft}s`
                : "Send a new code"}
          </button>
          <button
            type="button"
            className={buttonText}
            onClick={() => {
              setSent(false);
              setCode("");
              setError("");
              setResent(false);
              setWrongCode(false);
            }}
          >
            Use a different email
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className={card} aria-labelledby="login-heading">
      <h1 id="login-heading" className={heading}>
        Duety
      </h1>
      <p className={`${hint} mt-1`}>
        {next.startsWith("/join/") ? "Sign in to join your group." : "Sign in to continue."}
      </p>

      <button
        type="button"
        className={`${buttonSecondary} mt-6`}
        onClick={signInWithGoogle}
        disabled={busy !== ""}
      >
        <GoogleMark />
        Continue with Google
      </button>

      <div className="my-6 flex items-center gap-3" aria-hidden="true">
        <span className="h-px flex-1 bg-line" />
        <span className={hint}>or</span>
        <span className="h-px flex-1 bg-line" />
      </div>

      <form
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          sendEmail();
        }}
        className="space-y-3"
      >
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
        <button type="submit" className={buttonPrimary} disabled={busy !== ""}>
          {busy === "sending" ? "Sending…" : "Email me a code"}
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
