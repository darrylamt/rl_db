"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/server";
import { requireFederation } from "@/lib/auth";
import { record } from "@/lib/audit";
import { emailAccountDetails } from "@/lib/email/events";

/**
 * Medic logins. A medic attached to a club logs fitness for that club's
 * players; one with no club is the federation's medical officer and sees
 * every club. They reach the medic portal and nothing else.
 */
type Outcome = { error: string } | { created: string; emailed: string } | { note: string };
const PAGE = "/admin/medic-accounts";

function done(outcome: Outcome): never {
  revalidatePath(PAGE);
  redirect(`${PAGE}?${new URLSearchParams(outcome as any)}`);
}

async function medic(userId: string) {
  const { data } = await createAdminClient().from("app_users").select("role, email").eq("user_id", userId).maybeSingle();
  if (!data || (data as any).role !== "medic") done({ error: "That is not a medic account." });
  return data as { role: string; email: string | null };
}

export async function createMedicAccount(fd: FormData) {
  await requireFederation();
  const email = ((fd.get("email") as string) ?? "").trim().toLowerCase();
  const password = (fd.get("password") as string) ?? "";
  const team_id = ((fd.get("team_id") as string) ?? "").trim() || null;
  if (!email) done({ error: "Email is required." });
  if (password.length < 8) done({ error: "Password must be at least 8 characters." });

  const supabase = createAdminClient();
  const { data: list } = await supabase.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const existing = (list?.users ?? []).find((u) => u.email?.toLowerCase() === email);
  let userId = existing?.id ?? null;

  if (existing) {
    const { data: role } = await supabase.from("app_users").select("role").eq("user_id", existing.id).maybeSingle();
    if (role) done({ error: `${email} is already a ${(role as any).role} account. One email can hold one login — use a different address.` });
    const { error } = await supabase.auth.admin.updateUserById(existing.id, { password });
    if (error) done({ error: error.message });
  } else {
    const { data: created, error } = await supabase.auth.admin.createUser({ email, password, email_confirm: true });
    if (error) done({ error: error.message });
    userId = created!.user?.id ?? null;
  }
  if (!userId) done({ error: "The account was not created." });

  const { error } = await supabase
    .from("app_users")
    .insert({ user_id: userId, role: "medic", team_id, email, must_change_password: true });
  if (error) {
    if (!existing) await supabase.auth.admin.deleteUser(userId!);
    done({ error: error.message });
  }
  done({ created: email, emailed: (await emailAccountDetails(userId!, password, "created")).trim() });
}

export async function moveMedicAccount(userId: string, fd: FormData) {
  await requireFederation();
  await medic(userId);
  const team_id = ((fd.get("team_id") as string) ?? "").trim() || null;
  const { error } = await createAdminClient().from("app_users").update({ team_id }).eq("user_id", userId);
  done(error ? { error: error.message } : { note: "Club changed." });
}

export async function resetMedicPassword(userId: string, fd: FormData) {
  await requireFederation();
  const row = await medic(userId);
  const password = (fd.get("password") as string) ?? "";
  if (password.length < 8) done({ error: "Password must be at least 8 characters." });
  const supabase = createAdminClient();
  const { error } = await supabase.auth.admin.updateUserById(userId, { password });
  if (error) done({ error: error.message });
  await supabase.from("app_users").update({ must_change_password: true }).eq("user_id", userId);
  await record({ action: "account.password_reset", entity: "app_users", entityId: userId, summary: `Set a new password for ${row.email ?? "an account"}` });
  done({ note: `New password set for ${row.email ?? "that medic"}. They will be asked to choose their own.${await emailAccountDetails(userId, password, "reset")}` });
}

export async function holdMedicAccount(userId: string, fd: FormData) {
  await requireFederation();
  const row = await medic(userId);
  const reason = ((fd.get("reason") as string) ?? "").trim();
  const { error } = await createAdminClient()
    .from("app_users")
    .update({ status: "on_hold", held_reason: reason || null, held_at: new Date().toISOString() })
    .eq("user_id", userId);
  done(error ? { error: error.message } : { note: `${row.email ?? "That account"} is on hold and cannot sign in.` });
}

export async function releaseMedicAccount(userId: string) {
  await requireFederation();
  const row = await medic(userId);
  const { error } = await createAdminClient().from("app_users").update({ status: "active", held_reason: null, held_at: null }).eq("user_id", userId);
  done(error ? { error: error.message } : { note: `${row.email ?? "That account"} can sign in again.` });
}

export async function revokeMedicAccount(userId: string) {
  await requireFederation();
  const row = await medic(userId);
  const supabase = createAdminClient();
  await supabase.from("app_users").delete().eq("user_id", userId);
  const { error } = await supabase.auth.admin.deleteUser(userId);
  done(error ? { error: error.message } : { note: `${row.email ?? "That account"}'s login was removed. Their fitness records stay.` });
}
