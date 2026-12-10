"use server";

import { redirect } from "next/navigation";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { emailConfigured, sendEmail, siteOrigin } from "@/lib/email/send";
import { accountInbox, loginsForAddress } from "@/lib/email/recipients";
import { passwordResetLink } from "@/lib/email/templates";

/** Links any one inbox can be sent in an hour, whoever is asking. */
const PER_HOUR = 3;

/**
 * "Forgot your password?"
 *
 * Takes whatever address the person knows (their sign-in, a player's own
 * email, a club's contact email), finds the logins behind it and emails each
 * a one-time link, to that login's real inbox and never to the address typed
 * unless it is one. The answer is the same whether or not anything matched,
 * so the form cannot be used to find out who has an account.
 */
export async function requestPasswordReset(fd: FormData) {
  const typed = ((fd.get("email") as string) ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(typed)) redirect("/reset-password?error=1");
  if (!emailConfigured()) redirect("/reset-password?off=1");

  try {
    const db = createAdminClient();
    const since = new Date(Date.now() - 3_600_000).toISOString();
    for (const userId of await loginsForAddress(db, typed)) {
      const a = await accountInbox(db, userId);
      if (!a || !a.to.length || !a.loginEmail) continue;

      const { count } = await db
        .from("email_log")
        .select("email_id", { count: "exact", head: true })
        .eq("template", "password_reset_link")
        .in("to_email", a.to)
        .gte("created_at", since);
      if ((count ?? 0) >= PER_HOUR * a.to.length) continue;

      // generateLink makes the token and sends nothing; the email is ours.
      const { data, error } = await db.auth.admin.generateLink({ type: "recovery", email: a.loginEmail });
      const token = data?.properties?.hashed_token;
      if (error || !token) {
        console.error("[reset-password] no link:", error?.message ?? "no token");
        continue;
      }
      const url = `${siteOrigin()}/reset-password/confirm?token_hash=${encodeURIComponent(token)}`;
      const content = passwordResetLink({ loginEmail: a.loginEmail, url });
      await Promise.all(a.to.map((to) => sendEmail({ to, template: "password_reset_link", content })));
    }
  } catch (e) {
    console.error("[reset-password]", e);
  }

  redirect("/reset-password?sent=1");
}

/**
 * The button on the page the emailed link opens.
 *
 * A button rather than the link itself, because mail scanners open every
 * link in an email to check it, and a link that signed you in on opening
 * would be used up by the scanner before the person ever clicked it.
 */
export async function confirmPasswordReset(fd: FormData) {
  const token_hash = ((fd.get("token_hash") as string) ?? "").trim();
  if (!token_hash) redirect("/reset-password");

  const supabase = createClient();
  const { data, error } = await supabase.auth.verifyOtp({ type: "recovery", token_hash });
  const userId = data?.user?.id;
  if (error || !userId) redirect("/reset-password?expired=1");

  // The same gate as a password the federation set: nothing else opens until
  // a new one is chosen.
  await createAdminClient().from("app_users").update({ must_change_password: true }).eq("user_id", userId!);
  redirect("/account/password?reason=reset");
}
