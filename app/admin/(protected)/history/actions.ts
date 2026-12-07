"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/server";
import { requireFederation } from "@/lib/auth";

const PAGE = "/admin/history";
const IMAGE_SLOTS = 4;

function str(fd: FormData, k: string) {
  const v = fd.get(k);
  return typeof v === "string" ? v.trim() || null : null;
}

function payload(fd: FormData) {
  const images: string[] = [];
  for (let i = 1; i <= IMAGE_SLOTS; i++) {
    const u = str(fd, `image_${i}`);
    if (u) images.push(u);
  }
  const order = parseInt(str(fd, "sort_order") ?? "0", 10);
  return {
    period: str(fd, "period"),
    title: str(fd, "title"),
    // Keep paragraph breaks; tidy Windows line endings.
    body: ((fd.get("body") as string) ?? "").replace(/\r\n/g, "\n").trim(),
    image_urls: images,
    sort_order: Number.isNaN(order) ? 0 : order,
    published: str(fd, "published") !== "no",
    updated_at: new Date().toISOString(),
  };
}

function check(p: ReturnType<typeof payload>) {
  if (!p.period) return "The period is required, e.g. 2012-2014.";
  if (!p.title) return "The heading is required.";
  return null;
}

export async function createHistorySection(fd: FormData) {
  await requireFederation();
  const p = payload(fd);
  const problem = check(p);
  if (problem) return { error: problem };
  const { error } = await createAdminClient().from("history_sections").insert(p);
  if (error) return { error: error.message };
  revalidatePath(PAGE);
}

export async function updateHistorySection(id: string, fd: FormData) {
  await requireFederation();
  const p = payload(fd);
  const problem = check(p);
  if (problem) return { error: problem };
  const { error } = await createAdminClient().from("history_sections").update(p).eq("section_id", id);
  if (error) return { error: error.message };
  revalidatePath(PAGE);
}

export async function deleteHistorySection(id: string) {
  await requireFederation();
  const { error } = await createAdminClient().from("history_sections").delete().eq("section_id", id);
  if (error) throw new Error(error.message);
  revalidatePath(PAGE);
}
