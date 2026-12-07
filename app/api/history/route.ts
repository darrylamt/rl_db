import { createPublicClient } from "@/lib/supabase/server";
import { ok, fail, preflight } from "@/lib/api";

export const revalidate = 300;

export async function OPTIONS() {
  return preflight();
}

/**
 * GET /api/history
 * The federation's history for rlghana.com/history: published sections in
 * order, each with its period, heading, paragraphs and pictures.
 */
export async function GET() {
  const { data, error } = await createPublicClient()
    .from("history_sections")
    .select("section_id, period, title, body, image_urls, sort_order")
    .eq("published", true)
    .order("sort_order")
    .order("period");
  if (error) return fail(error.message, 500);
  const items = ((data ?? []) as any[]).map((s) => ({
    id: s.section_id,
    period: s.period,
    anchor: String(s.period).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
    title: s.title,
    paragraphs: String(s.body ?? "").split(/\n\s*\n/).map((p) => p.replace(/\s*\n\s*/g, " ").trim()).filter(Boolean),
    images: s.image_urls ?? [],
  }));
  return ok({ items, total: items.length });
}
