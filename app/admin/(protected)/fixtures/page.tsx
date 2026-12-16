import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/server";
import { ListHeader } from "@/components/admin/ListHeader";
import { DeleteRowButton } from "@/components/admin/DeleteRowButton";
import { Pagination } from "@/components/admin/Pagination";
import { LiveRefresh } from "@/components/LiveRefresh";
import { getPageParams } from "@/lib/pagination";
import { deleteFixture } from "./actions";

function fmt(d: string | null) {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

export default async function FixturesPage({
  searchParams,
}: {
  searchParams?: Record<string, string | string[] | undefined>;
}) {
  const supabase = createAdminClient();
  const { page, pageSize, from, to } = getPageParams(searchParams, 10);

  // Seasons + competition-id lookup (for the year filter).
  const { data: allComps } = await supabase
    .from("competitions")
    .select("competition_id, season, name");
  const seasons = Array.from(
    new Set(
      (allComps ?? [])
        .map((c: any) => c.season)
        .filter(Boolean) as string[]
    )
  ).sort((a, b) => (a < b ? 1 : a > b ? -1 : 0));

  // A fixture with no date renders as "unscheduled" everywhere downstream and
  // is easy to lose at the end of a long list, so surface the count.
  const { count: undatedCount } = await supabase
    .from("fixtures")
    .select("fixture_id", { count: "exact", head: true })
    .is("scheduled_date", null);

  const showUndatedOnly = first(searchParams?.undated) === "1";

  const rawYear = first(searchParams?.year);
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

  const compIdsInYear = selectedYear
    ? (allComps ?? [])
        .filter((c: any) => c.season === selectedYear)
        .map((c: any) => c.competition_id as string)
    : [];

  // The competitions in the chosen year, for the competition filter.
  const rawComp = first(searchParams?.comp) ?? "";
  const compOptions = ((allComps ?? []) as any[])
    .filter((c) => !selectedYear || c.season === selectedYear)
    .sort((a, b) => String(b.season ?? "").localeCompare(String(a.season ?? "")) || String(a.name ?? "").localeCompare(String(b.name ?? "")));
  // Typing a competition's name in the search box finds its matches too.
  const searchCompIds = rawQ
    ? ((allComps ?? []) as any[]).filter((c) => String(c.name ?? "").toLowerCase().includes(rawQ.toLowerCase())).map((c) => c.competition_id as string)
    : [];

  // If searching by team name, pre-fetch matching team IDs
  let searchTeamIds: string[] | null = null;
  if (rawQ) {
    const { data: matchTeams } = await supabase
      .from("teams")
      .select("team_id")
      .ilike("name", `%${rawQ}%`);
    searchTeamIds = (matchTeams ?? []).map((t: any) => t.team_id as string);
  }

  let q = supabase
    .from("fixtures")
    .select(
      "fixture_id, scheduled_date, scheduled_time, round, status, home:home_team_id(name), away:away_team_id(name), venue:venue_id(name), competition:competition_id(name, season, division)",
      { count: "exact" }
    );

  if (selectedYear) {
    if (compIdsInYear.length > 0) q = q.in("competition_id", compIdsInYear);
    else q = q.eq("fixture_id", "00000000-0000-0000-0000-000000000000"); // empty
  }

  if (showUndatedOnly) q = q.is("scheduled_date", null);

  if (rawComp) q = q.eq("competition_id", rawComp);

  if (searchTeamIds !== null) {
    const parts = [
      ...(searchTeamIds.length ? [`home_team_id.in.(${searchTeamIds.join(",")})`, `away_team_id.in.(${searchTeamIds.join(",")})`] : []),
      ...(searchCompIds.length ? [`competition_id.in.(${searchCompIds.join(",")})`] : []),
    ];
    if (parts.length === 0) {
      q = q.eq("fixture_id", "00000000-0000-0000-0000-000000000000"); // no match
    } else {
      q = q.or(parts.join(","));
    }
  }

  // Most recent match first — the newest fixtures are the ones being worked on.
  const { data: fixtures, error, count } = await q
    .order("scheduled_date", { ascending: false, nullsFirst: false })
    .order("scheduled_time", { ascending: false, nullsFirst: false })
    .range(from, to);

  const nonDefaultYear =
    rawYear === "all" || (selectedYear && selectedYear !== currentYear) || !!rawQ || !!rawComp;

  return (
    <div className="p-4 md:p-8">
      <LiveRefresh tables={["fixtures", "match_results"]} />
      <ListHeader title="Fixtures" addHref="/admin/fixtures/new" addLabel="Add Fixture" />
      <div className="-mt-3 mb-4">
        <Link
          href="/admin/fixtures/bulk"
          className="text-xs text-navy-700 hover:underline font-medium"
        >
          + Bulk add fixtures
        </Link>
      </div>

      {(undatedCount ?? 0) > 0 && !showUndatedOnly && (
        <div className="mb-4 bg-amber-50 border border-amber-300 text-amber-900 text-sm px-3 py-2 rounded flex flex-wrap items-center gap-2">
          <span>
            {undatedCount} fixture{undatedCount === 1 ? " has" : "s have"} no date
            set, so {undatedCount === 1 ? "it shows" : "they show"} as unscheduled
            on the public site.
          </span>
          <Link href="/admin/fixtures?undated=1" className="font-medium underline">
            Show them
          </Link>
        </div>
      )}

      {showUndatedOnly && (
        <div className="mb-4 bg-amber-50 border border-amber-300 text-amber-900 text-sm px-3 py-2 rounded flex flex-wrap items-center gap-2">
          <span>Showing fixtures with no date.</span>
          <Link href="/admin/fixtures" className="font-medium underline">
            Show all
          </Link>
        </div>
      )}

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
          <span className="block text-xs uppercase tracking-wider text-slate-500 mb-1">
            Year
          </span>
          <select
            name="year"
            defaultValue={rawYear === "all" ? "all" : selectedYear}
            className="px-3 py-1.5 rounded border border-slate-300 bg-white text-sm text-navy-900 min-w-[8rem]"
          >
            <option value="all">All years</option>
            {seasons.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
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
        {nonDefaultYear && (
          <Link href="/admin/fixtures" className="text-xs text-slate-500 hover:underline">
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
              <th className="hidden sm:table-cell px-3 py-2.5 font-medium">Date</th>
              <th className="hidden md:table-cell px-3 py-2.5 font-medium">Competition</th>
              <th className="hidden md:table-cell px-3 py-2.5 font-medium">Venue</th>
              <th className="hidden lg:table-cell px-3 py-2.5 font-medium">Round</th>
              <th className="hidden sm:table-cell px-3 py-2.5 font-medium">Status</th>
              <th className="px-3 py-2.5 text-right"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {(fixtures ?? []).length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                  {selectedYear ? `No fixtures in ${selectedYear}.` : "No fixtures yet."}{" "}
                  {!selectedYear && <Link href="/admin/fixtures/new" className="text-navy-700 hover:underline">Add the first one →</Link>}
                </td>
              </tr>
            ) : (
              (fixtures ?? []).map((f: any) => (
                <tr key={f.fixture_id} className="hover:bg-slate-50">
                  <td className="px-3 py-2.5 font-medium text-navy-900">
                    {f.home?.name ?? "?"} <span className="text-slate-400 font-normal">vs</span> {f.away?.name ?? "?"}
                    {/* Mobile: date + status + competition below match */}
                    <div className="sm:hidden mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                      <span>{fmt(f.scheduled_date)}{f.scheduled_time ? ` ${f.scheduled_time.slice(0,5)}` : ""}</span>
                      {f.competition?.name && <span>· {f.competition.name}</span>}
                      <span className={`px-1.5 py-0.5 rounded-full ${
                        f.status === "completed" ? "bg-emerald-50 text-emerald-700" :
                        f.status === "live" ? "bg-red-50 text-red-700" : "bg-navy-50 text-navy-700"
                      }`}>{f.status ?? "—"}</span>
                    </div>
                  </td>
                  <td className="hidden sm:table-cell px-3 py-2.5 text-slate-600 whitespace-nowrap">
                    {fmt(f.scheduled_date)}
                    {f.scheduled_time && <span className="block text-xs text-slate-400">{f.scheduled_time.slice(0,5)}</span>}
                  </td>
                  <td className="hidden md:table-cell px-3 py-2.5 text-slate-600">
                    {f.competition?.name ?? "—"}
                    {f.competition?.season && <span className="text-slate-400"> · {f.competition.season}</span>}
                  </td>
                  <td className="hidden md:table-cell px-3 py-2.5 text-slate-600">{f.venue?.name ?? "—"}</td>
                  <td className="hidden lg:table-cell px-3 py-2.5 text-slate-600">{f.round ?? "—"}</td>
                  <td className="hidden sm:table-cell px-3 py-2.5">
                    <span className={`text-xs px-2 py-0.5 rounded-full ${
                      f.status === "completed" ? "bg-emerald-50 text-emerald-700" :
                      f.status === "live" ? "bg-red-50 text-red-700" :
                      f.status === "scheduled" ? "bg-navy-50 text-navy-700" : "bg-slate-100 text-slate-600"
                    }`}>{f.status ?? "—"}</span>
                  </td>
                  <td className="px-3 py-2.5 text-right whitespace-nowrap">
                    {/* Mobile: primary action */}
                    <div className="sm:hidden flex items-center justify-end gap-1.5">
                      <Link href={`/admin/fixtures/${f.fixture_id}/lineup`} className="bg-emerald-700 text-white text-xs font-medium px-2.5 py-1 rounded hover:bg-emerald-800">Lineup</Link>
                      <Link href={`/admin/results/${f.fixture_id}`} className="bg-gold-600 text-white text-xs font-medium px-2.5 py-1 rounded hover:bg-gold-700">Result</Link>
                    </div>
                    {/* Desktop: all actions */}
                    <span className="hidden sm:inline-flex items-center gap-2">
                      <Link href={`/admin/fixtures/${f.fixture_id}/lineup`} className="text-emerald-700 hover:underline text-sm">Lineup</Link>
                      <Link href={`/admin/results/${f.fixture_id}`} className="text-gold-700 hover:underline text-sm">Result</Link>
                      <Link href={`/admin/fixtures/${f.fixture_id}`} className="text-navy-700 hover:underline text-sm">Edit</Link>
                      <DeleteRowButton id={f.fixture_id} action={deleteFixture} />
                    </span>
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
