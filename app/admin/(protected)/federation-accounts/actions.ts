"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/server";
import { requireFederation } from "@/lib/auth";
import { record } from "@/lib/audit";
import { emailAccountDetails } from "@/lib/email/events";

/**
 * Federation staff logins: full access to this admin.
 *
 * Same shape as the club and recorder logins. The federation sets the first
 * password and the person is made to choose their own when they first sign
 * in. Two guards the others do not need: nobody can hold or remove their own
 * account, and the last working federation account cannot be taken away —
 * either would lock the federation out of its own admin.
 */
type Outcome = { error: string } | { created: string; emailed: string } | { note: string };
const PAGE = "/admin/federation-accounts";

function done(outcome: Outcome): never {
  revalidatePath(PAGE);
  redirect(`${PAGE}?${new URLSearchParams(outcome as any)}`);
}

async function target(userId: string) {
  const { data } = await createAdminClient()
    .from("app_users")
    .select("role, email, status")
    .eq("user_id", userId)
    .maybeSingle();
  return data as { role: string; email: string | null; status: string | null } | null;
}

/** Refuses a change that would leave the federation unable to sign in. */
async function guard(userId: string): Promise<string | null> {
  const me = await requireFederation();
  if (me.userId === userId) return "You cannot do that to your own account.";
  const { count } = await createAdminClient()
    .from("app_users")
    .select("user_id", { count: "exact", head: true })
    .eq("role", "federation")
    .neq("status", "on_hold")
    .neq("user_id", userId);
  if (!count) return "That is the last working federation account.";
  return null;
}

export async function createFederationAccount(fd: FormData) {
  await requireFederation();
  const email = ((fd.get("email") as string) ?? "").trim().toLowerCase();
  const password = (fd.get("password") as string) ?? "";
  if (!email) done({ error: "Email is required." });
  if (password.length < 8) done({ error: "Password must be at least 8 characters." });

  const supabase = createAdminClient();
  const { data: list } = await supabase.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const existing = (list?.users ?? []).find((u) => u.email?.toLowerCase() === email);

  if (existing) {
    const { data: role } = await supabase.from("app_users").select("role").eq("user_id", existing.id).maybeSingle();
    if (role) {
      done({ error: `${email} is already a ${(role as any).role} account. One email can hold one login — use a different address.` });
    }
    // A sign-in with no role reaches nothing; make it the account asked for.
    const { error: pwError } = await supabase.auth.admin.updateUserById(existing.id, { password });
    if (pwError) done({ error: pwError.message });
    const { error } = await supabase
      .from("app_users")
      .insert({ user_id: existing.id, role: "federation", email, must_change_password: true });
    if (error) done({ error: error.message });
    done({ note: `${email} already had a sign-in with no access. It is now a federation account, with the password you set.${await emailAccountDetails(existing.id, password, "created")}` });
  }

  const { data: created, error: authError } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (authError) done({ error: authError.message });
  const userId = created!.user?.id;
  if (!userId) done({ error: "The account was not created." });

  // They choose their own password the first time they sign in.
  const { error } = await supabase
    .from("app_users")
    .insert({ user_id: userId, role: "federation", email, must_change_password: true });
  if (error) {
    await supabase.auth.admin.deleteUser(userId!);
    done({ error: error.message });
  }
  done({ created: email, emailed: (await emailAccountDetails(userId!, password, "created")).trim() });
}

export async function resetFederationPassword(userId: string, fd: FormData) {
  await requireFederation();
  const password = (fd.get("password") as string) ?? "";
  const row = await target(userId);
  if (password.length < 8) done({ error: "Password must be at least 8 characters." });
  if (!row || row.role !== "federation") done({ error: "That is not a federation account." });

  const supabase = createAdminClient();
  const { error } = await supabase.auth.admin.updateUserById(userId, { password });
  if (error) done({ error: error.message });
  // The federation knows this one, so the next sign-in asks for a new one.
  await supabase.from("app_users").update({ must_change_password: true }).eq("user_id", userId);
  await record({
    action: "account.password_reset",
    entity: "app_users",
    entityId: userId,
    summary: `Set a new password for ${row!.email ?? "an account"}`,
  });
  done({ note: `New password set for ${row!.email ?? "that account"}. They will be asked to choose their own.${await emailAccountDetails(userId, password, "reset")}` });
}

/** Stops an account signing in without removing it. */
export async function holdFederationAccount(userId: string, fd: FormData) {
  const problem = await guard(userId);
  if (problem) done({ error: problem });
  const row = await target(userId);
  if (!row || row.role !== "federation") done({ error: "That is not a federation account." });
  const reason = ((fd.get("reason") as string) ?? "").trim();
  const { error } = await createAdminClient()
    .from("app_users")
    .update({ status: "on_hold", held_reason: reason || null, held_at: new Date().toISOString() })
    .eq("user_id", userId);
  done(error ? { error: error.message } : { note: `${row!.email ?? "That account"} is on hold and cannot sign in.` });
}

export async function releaseFederationAccount(userId: string) {
  await requireFederation();
  const row = await target(userId);
  if (!row || row.role !== "federation") done({ error: "That is not a federation account." });
  const { error } = await createAdminClient()
    .from("app_users")
    .update({ status: "active", held_reason: null, held_at: null })
    .eq("user_id", userId);
  done(error ? { error: error.message } : { note: `${row!.email ?? "That account"} can sign in again.` });
}

/** Removes a federation login entirely: the role and the sign-in behind it. */
export async function revokeFederationAccount(userId: string) {
  const problem = await guard(userId);
  if (problem) done({ error: problem });
  const row = await target(userId);
  if (!row || row.role !== "federation") done({ error: "That is not a federation account." });
  const supabase = createAdminClient();
  await supabase.from("app_users").delete().eq("user_id", userId);
  const { error } = await supabase.auth.admin.deleteUser(userId);
  done(error ? { error: error.message } : { note: `${row!.email ?? "That account"}'s login was removed.` });
}
