import { gradeLabel } from "@/lib/grades";
import { createPublicClient, createAdminClient } from "@/lib/supabase/server";
import { ok, fail, preflight, requireAdmin, readJson, parsePagination } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return preflight();
}

// GET /api/teams
// GET /api/teams?type=club|national|president_xv
// GET /api/teams?limit=50&offset=0
export async function GET(req: Request) {
  const supabase = createPublicClient();
  const url = new URL(req.url);
  const type = url.searchParams.get("type");
  const { from, to } = parsePagination(url);

  let q = supabase
    .from("teams")
    .select(
      // "*" keeps this working whether or not the integration migration has run.
      "*, home_venue:home_venue_id(name)",
      { count: "exact" }
    )
    .order("name")
    .range(from, to);

  if (type) q = q.eq("team_type", type);

  const { data, error, count } = await q;
  if (error) return fail(error.message, 500);

  // What each club fields, from its players: a club is one team row that
  // can run men, women, youth boys and youth girls, so the single "division"
  // column only ever said one of them. And the schools affiliated to it.
  const ids = (data ?? []).map((t: any) => t.team_id);
  const [{ data: players }, { data: schools }] = ids.length
    ? await Promise.all([
        supabase.from("public_players").select("team_id, category, gender, playing_status").in("team_id", ids).limit(5000),
        supabase.from("club_schools").select("school_id, team_id, name, location, logo_url").in("team_id", ids).order("name"),
      ])
    : [{ data: [] }, { data: [] }];
  const gradesFor = new Map<string, Set<string>>();
  for (const p of (players ?? []) as any[]) {
    if (p.playing_status === "inactive") continue;
    const label = gradeLabel(p.category, p.gender);
    if (!label) continue;
    if (!gradesFor.has(p.team_id)) gradesFor.set(p.team_id, new Set());
    gradesFor.get(p.team_id)!.add(label);
  }
  const ORDER = ["Men", "Women", "Youth Boys", "Youth Girls", "Youth"];
  const items = (data ?? []).map((t: any) => ({
    ...t,
    grades: ORDER.filter((g) => gradesFor.get(t.team_id)?.has(g)),
    schools: ((schools ?? []) as any[])
      .filter((s) => s.team_id === t.team_id)
      .map(({ team_id, ...s }) => s),
  }));

  return ok({ items, total: count ?? 0 });
}

export async function POST(req: Request) {
  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  const body = await readJson(req);
  if (!body) return fail("Invalid JSON body");
  if (!body.name || typeof body.name !== "string") {
    return fail("`name` is required");
  }

  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("teams")
    .insert({
      name: body.name,
      slug: body.slug ?? null,
      team_type: body.team_type ?? "club",
      region: body.region ?? null,
      city: body.city ?? null,
      logo_url: body.logo_url ?? null,
      instagram_url: body.instagram_url ?? null,
      founded_year: body.founded_year ?? null,
      home_venue_id: body.home_venue_id ?? null,
      manager_name: body.manager_name ?? null,
      coach_name: body.coach_name ?? null,
    })
    .select()
    .single();

  if (error) return fail(error.message, 500);
  return ok(data, { status: 201, cache: "none" });
}
