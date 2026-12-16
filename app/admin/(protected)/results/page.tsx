import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/server";
import { ListHeader } from "@/components/admin/ListHeader";
import { DeleteRowButton } from "@/components/admin/DeleteRowButton";
import { Pagination } from "@/components/admin/Pagination";
import { LiveRefresh } from "@/components/LiveRefresh";
import { getPageParams } from "@/lib/pagination";
import { deleteResult } from "./actions";

function fmt(d: string | null) {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

export default async function ResultsPage({
  searchParams,
}: {
  searchParams?: Record<string, string | string[] | undefined>;
}) {
  const supabase = createAdminClient();
  const { page, pageSize, from, to } = getPageParams(searchParams, 10);

  // Seasons for year filter
  const { data: allComps } = await supabase
    .from("competitions")
    .select("competition_id, season, name");
  const seasons = Array.from(
    new Set(
      (allComps ?? []).map((c: any) => c.season).filter(Boolean) as string[]
    )
  ).sort((a, b) => (a < b ? 1 : a > b ? -1 : 0));

  // All clubs for team filter
  const { data: allTeams } = await supabase
    .from("teams")
    .select("team_id, name")
    .eq("team_type", "club")
    .order("name");

  const rawYear = first(searchParams?.year);
  const rawTeam = first(searchParams?.team) ?? "";
  const rawQ = (first(searchParams?.q) ?? "").trim();
  const currentYear = String(new Date().getFullYear());

  const selectedYear =
    rawYear === "all"
      ? ""
      : rawYear && seasons.includes(rawYear)
      ? rawYear
      : seasons.includes(currentYear)
      ? currentYear
      : "";

  // The competitions in the chosen year, for the competition filter.
  const rawComp = first(searchParams?.comp) ?? "";
  const compOptions = ((allComps ?? []) as any[])
    .filter((c) => !selectedYear || c.season === selectedYear)
    .sort((a, b) => String(b.season ?? "").localeCompare(String(a.season ?? "")) || String(a.name ?? "").localeCompare(String(b.name ?? "")));
  // Typing a competition's name in the search box finds its matches too.
  const searchCompIds = rawQ
    ? ((allComps ?? []) as any[]).filter((c) => String(c.name ?? "").toLowerCase().includes(rawQ.toLowerCase())).map((c) => c.competition_id as string)
    : [];

  // Build fixture ID filter from year + team
  let fixtureIds: string[] | null = null;

  // Year → fixture IDs
  let yearFixtureIds: string[] | null = null;
  if (selectedYear) {
    const compIds = (allComps ?? [])
      .filter((c: any) => c.season === selectedYear)
      .map((c: any) => c.competition_id as string);
    if (compIds.length === 0) {
      yearFixtureIds = [];
    } else {
      const { data: fx } = await supabase
        .from("fixtures")
        .select("fixture_id")
        .in("competition_id", compIds);
      yearFixtureIds = (fx ?? []).map((f: any) => f.fixture_id as string);
    }
  }

  // Team → fixture IDs
  let teamFixtureIds: string[] | null = null;
  if (rawTeam) {
    const { data: fx } = await supabase
      .from("fixtures")
      .select("fixture_id")
      .or(`home_team_id.eq.${rawTeam},away_team_id.eq.${rawTeam}`);
    teamFixtureIds = (fx ?? []).map((f: any) => f.fixture_id as string);
  }

  // Name search → fixture IDs (matching home or away team name)
  let searchFixtureIds: string[] | null = null;
  if (rawQ) {
    const { data: matchTeams } = await supabase
      .from("teams")
      .select("team_id")
      .ilike("name", `%${rawQ}%`);
    const matchIds = (matchTeams ?? []).map((t: any) => t.team_id as string);
    const parts = [
      ...(matchIds.length ? [`home_team_id.in.(${matchIds.join(",")})`, `away_team_id.in.(${matchIds.join(",")})`] : []),
      ...(searchCompIds.length ? [`competition_id.in.(${searchCompIds.join(",")})`] : []),
    ];
    if (parts.length === 0) {
      searchFixtureIds = [];
    } else {
      const { data: fx } = await supabase.from("fixtures").select("fixture_id").or(parts.join(","));
      searchFixtureIds = (fx ?? []).map((f: any) => f.fixture_id as string);
    }
  }

  // Intersect all active filters
  const allSets = [yearFixtureIds, teamFixtureIds, searchFixtureIds].filter(
    (s): s is string[] => s !== null
  );
  if (allSets.length === 0) {
    fixtureIds = null;
  } else {
    fixtureIds = allSets.reduce((acc, set) => {
      const s = new Set(set);
      return acc.filter((id) => s.has(id));
    });
  }

  // Query fixtures rather than match_results so rows can be sorted by match
  // date — PostgREST can only order on columns of the top-level table, and
  // "most recently recorded" is not the same as "most recent match".
  let q = supabase
    .from("fixtures")
    .select(
      "fixture_id, scheduled_date, home:home_team_id(team_id, name), away:away_team_id(team_id, name), competition:competition_id(name, season, division), result:match_results!inner(result_id, home_score, away_score, attendance, recorded_at)",
      { count: "exact" }
    );

  if (rawComp) q = q.eq("competition_id", rawComp);

  if (fixtureIds !== null) {
    if (fixtureIds.length === 0) {
      q = q.eq("fixture_id", "00000000-0000-0000-0000-000000000000");
    } else {
      q = q.in("fixture_id", fixtureIds);
    }
  }

  const { data: playedFixtures, error, count } = await q
    .order("scheduled_date", { ascending: false, nullsFirst: false })
    .order("scheduled_time", { ascending: false, nullsFirst: false })
    .range(from, to);

  // Flatten back into the result-shaped rows the table below renders.
  const results = (playedFixtures ?? []).map((f: any) => {
    const r = Array.isArray(f.result) ? f.result[0] : f.result;
    return {
      result_id: r?.result_id,
      home_score: r?.home_score,
      away_score: r?.away_score,
      attendance: r?.attendance,
      recorded_at: r?.recorded_at,
      fixture: f,
    };
  });

  const isFiltered =
    rawYear === "all" ||
    (selectedYear && selectedYear !== currentYear) ||
    rawTeam ||
    rawComp ||
    rawQ;

  return (
    <div className="p-4 md:p-8">
      <LiveRefresh tables={["match_results", "fixtures"]} />
      <ListHeader title="Results" addHref="/admin/fixtures" addLabel="Record via Fixtures" />
      <p className="text-sm text-slate-500 mb-4 -mt-2">
        Tip: click <span className="text-navy-700 font-medium">Edit</span> on a fixture to record/update its result, or use the public{" "}
        <Link href="/enter/result" className="text-navy-700 hover:underline">/enter/result</Link> form.
      </p>

      {/* Filters */}
      <form className="mb-4 flex flex-wrap items-end gap-3 bg-white border border-slate-200 rounded-lg p-3">
        <label className="text-sm flex-1 min-w-[12rem]">
          <span className="block text-xs uppercase tracking-wider text-slate-500 mb-1">Search</span>
          <input
            type="text"
            name="q"
            defaultValue={rawQ}
            placeholder="Team or competition…"
            className="w-full px-3 py-1.5 rounded border border-slate-300 bg-white text-sm text-navy-900 focus:outline-none focus:ring-2 focus:ring-navy-500"
          />
        </label>
        <label className="text-sm">
          <span className="block text-xs uppercase tracking-wider text-slate-500 mb-1">Year</span>
          <select
            name="year"
            defaultValue={rawYear === "all" ? "all" : selectedYear}
            className="px-3 py-1.5 rounded border border-slate-300 bg-white text-sm text-navy-900 min-w-[8rem]"
          >
            <option value="all">All years</option>
            {seasons.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </label>

        <label className="text-sm">
          <span className="block text-xs uppercase tracking-wider text-slate-500 mb-1">Team</span>
          <select
            name="team"
            defaultValue={rawTeam}
            className="px-3 py-1.5 rounded border border-slate-300 bg-white text-sm text-navy-900 min-w-[10rem]"
          >
            <option value="">All teams</option>
            {(allTeams ?? []).map((t: any) => (
              <option key={t.team_id} value={t.team_id}>{t.name}</option>
            ))}
          </select>
        </label>

        <label className="text-sm">
          <span className="block text-xs uppercase tracking-wider text-slate-500 mb-1">Competition</span>
          <select
            name="comp"
            defaultValue={rawComp}
            className="px-3 py-1.5 rounded border border-slate-300 bg-white text-sm text-navy-900 min-w-[12rem] max-w-[18rem]"
          >
            <option value="">All competitions</option>
            {compOptions.map((c: any) => (
              <option key={c.competition_id} value={c.competition_id}>
                {c.name}{!selectedYear && c.season ? ` (${c.season})` : ""}
              </option>
            ))}
          </select>
        </label>

        <button
          type="submit"
          className="px-3 py-1.5 rounded bg-navy-900 text-white text-xs font-medium"
        >
          Apply
        </button>
        {isFiltered && (
          <Link href="/admin/results" className="text-xs text-slate-500 hover:underline">
            reset
          </Link>
        )}
      </form>

      {error && (
        <div className="bg-red-50 border border-red-300 text-red-800 text-sm px-3 py-2 rounded mb-4">
          {error.message}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-100 text-slate-700 text-left">
            <tr>
              <th className="px-3 py-2.5 font-medium">Match</th>
              <th className="px-3 py-2.5 font-medium">Score</th>
              <th className="hidden sm:table-cell px-3 py-2.5 font-medium">Date</th>
              <th className="hidden md:table-cell px-3 py-2.5 font-medium">Competition</th>
              <th className="hidden lg:table-cell px-3 py-2.5 font-medium">Attendance</th>
              <th className="px-3 py-2.5 text-right"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {(results ?? []).length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                  No results found.
                </td>
              </tr>
            ) : (
              (results ?? []).map((r: any) => (
                <tr key={r.result_id} className="hover:bg-slate-50">
                  <td className="px-3 py-2.5 font-medium text-navy-900">
                    {r.fixture?.home?.team_id ? (
                      <Link href={`/admin/teams/${r.fixture.home.team_id}/view`} className="hover:underline">
                        {r.fixture.home.name ?? "?"}
                      </Link>
                    ) : (r.fixture?.home?.name ?? "?")}
                    {" "}<span className="text-slate-400 font-normal">vs</span>{" "}
                    {r.fixture?.away?.team_id ? (
                      <Link href={`/admin/teams/${r.fixture.away.team_id}/view`} className="hover:underline">
                        {r.fixture.away.name ?? "?"}
                      </Link>
                    ) : (r.fixture?.away?.name ?? "?")}
                    <div className="sm:hidden mt-0.5 text-xs text-slate-500">
                      {fmt(r.fixture?.scheduled_date)}
                      {r.fixture?.competition?.name && <span> · {r.fixture.competition.name}</span>}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 font-display font-bold text-navy-900 text-base tabular-nums whitespace-nowrap">
                    {r.home_score} – {r.away_score}
                  </td>
                  <td className="hidden sm:table-cell px-3 py-2.5 text-slate-600 whitespace-nowrap">{fmt(r.fixture?.scheduled_date)}</td>
                  <td className="hidden md:table-cell px-3 py-2.5 text-slate-600">
                    {r.fixture?.competition?.name ?? "—"}
                    {r.fixture?.competition?.season && <span className="text-slate-400"> · {r.fixture.competition.season}</span>}
                  </td>
                  <td className="hidden lg:table-cell px-3 py-2.5 text-slate-600">{r.attendance?.toLocaleString() ?? "—"}</td>
                  <td className="px-3 py-2.5 text-right whitespace-nowrap">
                    {r.fixture?.fixture_id && (
                      <>
                        <Link href={`/admin/results/${r.fixture.fixture_id}`} className="md:hidden inline-block bg-navy-900 text-white text-xs font-medium px-2.5 py-1 rounded hover:bg-navy-700">Edit</Link>
                        <span className="hidden md:inline-flex items-center gap-3">
                          <Link href={`/admin/results/${r.fixture.fixture_id}`} className="text-navy-700 hover:underline text-sm">Edit</Link>
                          <DeleteRowButton id={r.result_id} action={deleteResult} />
                        </span>
                      </>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Pagination page={page} pageSize={pageSize} total={count ?? 0} />
    </div>
  );
}
