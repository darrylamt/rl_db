import { createAdminClient } from "@/lib/supabase/server";
import { appOrigin } from "@/lib/liveShare";
import { renderEmail, type EmailContent } from "./layout";

/**
 * Sends one email through Resend (resend.com), and writes a line in
 * email_log either way.
 *
 * Nothing goes out until RESEND_API_KEY is set on the deployment. Until then
 * every email is logged as skipped, so the admin's Emails page still shows
 * what would have been sent and to whom.
 *
 * Never throws. An email that fails must not undo or hide the thing it was
 * telling somebody about: the team sheet is approved whether or not the
 * club's inbox hears about it.
 *
 * Settings (Vercel → Settings → Environment Variables):
 *   RESEND_API_KEY   the API key from resend.com
 *   EMAIL_FROM       e.g. "RLFG <no-reply@rlghana.com>" (the domain must be verified in Resend)
 *   EMAIL_REPLY_TO   optional: where replies go, e.g. the federation's inbox
 */

// Sign-in addresses made up for accounts with no inbox of their own:
// players are firstname.lastname@rlfg.com, recorders are @rl.com. Those
// domains belong to other people, so nothing is ever sent to them.
const PLACEHOLDER = /@(rlfg\.com|rl\.com|example\.(com|org|net)|test\.com|localhost)$/i;
const SHAPE = /^[^\s@,;<>]+@[^\s@,;<>]+\.[a-z]{2,}$/i;

export function isRealAddress(e: string | null | undefined): e is string {
  const v = (e ?? "").trim();
  return SHAPE.test(v) && !PLACEHOLDER.test(v);
}

/** Every real address in a field that may hold several ("a@x.com; b@y.com"). */
export function realAddresses(...values: (string | null | undefined)[]): string[] {
  const out = new Set<string>();
  for (const v of values) {
    for (const part of String(v ?? "").split(/[,;\s]+/)) {
      const e = part.trim().toLowerCase();
      if (isRealAddress(e)) out.add(e);
    }
  }
  return Array.from(out);
}

export function emailConfigured(): boolean {
  return !!process.env.RESEND_API_KEY;
}

export function fromAddress(): string {
  return process.env.EMAIL_FROM || "RLFG <no-reply@rlghana.com>";
}

/** The address links in emails point at. */
export function siteOrigin(): string {
  return appOrigin().origin;
}

export type SendResult = { to: string; status: "sent" | "failed" | "skipped"; detail?: string };

async function log(template: string, to: string, subject: string, r: SendResult, providerId?: string) {
  try {
    await createAdminClient().from("email_log").insert({
      template,
      to_email: to,
      subject,
      status: r.status,
      detail: r.detail ?? null,
      provider_id: providerId ?? null,
    });
  } catch {
    // The log is a convenience; losing a line must not stop anything.
  }
}

export async function sendEmail(opts: {
  to: string;
  template: string;
  content: EmailContent;
  /** Skip quietly if this template already went to this address within the window. */
  throttleMinutes?: number;
}): Promise<SendResult> {
  const to = opts.to.trim().toLowerCase();
  const subject = opts.content.subject;

  try {
    if (!isRealAddress(to)) {
      const r: SendResult = { to, status: "skipped", detail: "Not a real inbox" };
      await log(opts.template, to, subject, r);
      return r;
    }

    if (opts.throttleMinutes) {
      const since = new Date(Date.now() - opts.throttleMinutes * 60_000).toISOString();
      const { data } = await createAdminClient()
        .from("email_log")
        .select("email_id")
        .eq("to_email", to)
        .eq("template", opts.template)
        .in("status", ["sent", "skipped"])
        .gte("created_at", since)
        .limit(1);
      if (data && data.length) return { to, status: "skipped", detail: "Sent recently" };
    }

    const key = process.env.RESEND_API_KEY;
    if (!key) {
      const r: SendResult = { to, status: "skipped", detail: "Email is not set up yet (no RESEND_API_KEY)" };
      await log(opts.template, to, subject, r);
      return r;
    }

    const { html, text } = renderEmail(opts.content, siteOrigin());
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: fromAddress(),
        to: [to],
        subject,
        html,
        text,
        ...(process.env.EMAIL_REPLY_TO ? { reply_to: process.env.EMAIL_REPLY_TO } : {}),
        tags: [{ name: "template", value: opts.template.replace(/[^a-zA-Z0-9_-]/g, "_") }],
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    const body: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      const r: SendResult = { to, status: "failed", detail: body?.message || `The email service answered ${res.status}` };
      await log(opts.template, to, subject, r);
      return r;
    }
    const r: SendResult = { to, status: "sent" };
    await log(opts.template, to, subject, r, body?.id);
    return r;
  } catch (e: any) {
    const r: SendResult = { to, status: "failed", detail: e?.name === "TimeoutError" ? "The email service did not answer in time" : e?.message ?? String(e) };
    await log(opts.template, to, subject, r);
    return r;
  }
}

/** The same email to several people, one message each so nobody sees the others' addresses. */
export async function sendToEach(
  addresses: string[],
  template: string,
  content: EmailContent,
  opts: { throttleMinutes?: number } = {}
): Promise<SendResult[]> {
  return Promise.all(addresses.map((to) => sendEmail({ to, template, content, ...opts })));
}

/** " Emailed to a@b.com." for the admin's confirmation line, or why not. */
export function describeSends(results: SendResult[], none = "No real email address on file, so nothing was emailed."): string {
  if (!results.length) return ` ${none}`;
  const sent = results.filter((r) => r.status === "sent").map((r) => r.to);
  if (sent.length) return ` Emailed to ${sent.join(", ")}.`;
  const notSetUp = results.some((r) => /not set up/.test(r.detail ?? ""));
  if (notSetUp) return " (Email is not switched on yet, so nothing was sent.)";
  return ` The email did not go: ${results[0].detail ?? "unknown error"}.`;
}
