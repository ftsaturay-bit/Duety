import { createHash, timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import type { NextRequest } from "next/server";
import nodemailer, { type NodemailerError } from "nodemailer";
import { sendFailure, warningEmail, type EmailItem } from "@/lib/warning-email";

// Called by the database (request_warning_emails) when warnings wait to be emailed.
// Never log addresses, titles, SMTP_URL or an error object: only codes and counts.

// In seconds. No email is started after 40, and one takes 15 at most.
export const maxDuration = 60;

const sha256 = (text: string) => createHash("sha256").update(text).digest();

function isAllowed(request: Request) {
  const secret = process.env.EMAIL_SECRET;
  if (!secret) return false;
  // Hashed first, because timingSafeEqual needs equal lengths.
  return timingSafeEqual(sha256(request.headers.get("authorization") ?? ""), sha256(`Bearer ${secret}`));
}

export async function POST(request: NextRequest) {
  if (!isAllowed(request)) return new Response(null, { status: 401 });
  const stopAt = Date.now() + 40_000;

  const { SMTP_URL, NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
  // The sender is the account itself.
  const sender = URL.canParse(SMTP_URL ?? "") && decodeURIComponent(new URL(SMTP_URL!).username);
  if (!sender || !NEXT_PUBLIC_SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    console.error("send-emails: a setting is missing");
    return new Response(null, { status: 500 });
  }
  const mail = nodemailer.createTransport({
    url: SMTP_URL,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 10_000,
  });

  // The service role skips every access rule, so this client stays in this file.
  const supabase = createClient(NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await supabase.rpc("claim_warning_emails", { p_limit: 20 });
  if (error) {
    console.error("send-emails: could not claim", error.code);
    return new Response(null, { status: 500 });
  }

  // For the link. Only a caller with the secret gets here, so nobody else can choose it.
  const { origin } = request.nextUrl;
  const emails = data as { email_id: string; address: string; items: EmailItem[] }[];
  const counts = { sent: 0, refused: 0, unclear: 0, untried: 0 };
  let down = false;
  for (const [i, { email_id, address, items }] of emails.entries()) {
    let result: keyof typeof counts = "untried";
    if (i === 0) {
      // Connects and logs in without sending. Failing here is surely not a sent
      // email, which a lost connection during sendMail can't tell.
      try {
        await mail.verify();
      } catch (e) {
        result = "refused";
        down = true;
        console.error("send-emails: no connection or login", (e as NodemailerError).code);
      }
    }
    if (!down && Date.now() < stopAt) {
      try {
        await mail.sendMail({
          from: { name: "Duety", address: sender },
          to: { name: "", address },
          ...warningEmail(items, origin, Date.now()),
          signal: AbortSignal.timeout(15_000),
        });
        result = "sent";
      } catch (e) {
        const failure = e as NodemailerError;
        ({ result, down } = sendFailure(failure));
        console.error("send-emails:", result, failure.code, failure.responseCode);
      }
    }
    counts[result]++;
    // If this fails, the email stays claimed and the database closes it later.
    const report = await supabase.rpc("finish_warning_email", { p_email_id: email_id, p_result: result });
    if (report.error) console.error("send-emails: could not report", report.error.code);
  }
  return Response.json(counts);
}
