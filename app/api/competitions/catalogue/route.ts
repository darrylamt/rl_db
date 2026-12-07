import { createPublicClient } from "@/lib/supabase/server";
import { ok, fail, preflight } from "@/lib/api";

export const revalidate = 300;

export async function OPTIONS() {
  return preflight();
}

const GRADE_ORDER = ["men", "women", "youth_boys", "youth_girls"];

/**
 * GET /api/competitions/catalogue
 * One entry per competition (not per season) for the website's competition
 * pages: name, slug, grade, the seasons it has, and its logo and banner.
 *
 * A competition is stored once per season. The logo and banner come from
 * the season-less row if it has them, else from the newest season that
 * does, so uploading a banner on any season shows it.
 */
export async function GET() {
  const { data, error } = await createPublicClient()
    .from("competitions")
    .select("name, season, slug, division, logo_url, banner_url")
    .order("season", { ascending: false, nullsFirst: true });
  if (error) return fail(error.message, 500);

  const byName = new Map<string, any[]>();
  for (const c of (data ?? []) as any[]) {
    if (!c.name) continue;
    byName.set(c.name, [...(byName.get(c.name) ?? []), c]);
  }

  const items = Array.from(byName.entries()).map(([name, rows]) => {
    // rows: season-less first, then newest season first.
    const base = rows.find((r) => r.season == null) ?? rows[0];
    const slugify = (v: string) => v.toLowerCase().replace(/'/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const slug = (base.season == null && base.slug) || slugify(name);
    const pick = (k: "logo_url" | "banner_url") => rows.find((r) => r[k])?.[k] ?? null;
    return {
      name,
      slug,
      division: base.division ?? "men",
      seasons: rows.map((r) => r.season).filter(Boolean),
      logo: pick("logo_url"),
      banner: pick("banner_url"),
    };
  });
  items.sort(
    (a, b) =>
      (GRADE_ORDER.indexOf(a.division) + 1 || 9) - (GRADE_ORDER.indexOf(b.division) + 1 || 9) ||
      b.seasons.length - a.seasons.length ||
      a.name.localeCompare(b.name)
  );
  return ok({ items, total: items.length });
}
