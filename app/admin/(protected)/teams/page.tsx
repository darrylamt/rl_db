import { whereWords } from "@/lib/search";
import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/server";
import { ListHeader } from "@/components/admin/ListHeader";
import { DeleteRowButton } from "@/components/admin/DeleteRowButton";
import { Pagination } from "@/components/admin/Pagination";
import { LiveRefresh } from "@/components/LiveRefresh";
import { getPageParams } from "@/lib/pagination";
import { deleteTeam } from "./actions";

const TYPES = ["all", "club", "national", "president_xv"] as const;
type TypeFilter = (typeof TYPES)[number];

const TYPE_LABEL: Record<Exclude<TypeFilter, "all">, string> = {
  club: "Club",
  national: "National",
  president_xv: "President XIII",
};

const TYPE_BADGE: Record<Exclude<TypeFilter, "all">, string> = {
  club: "bg-slate-100 text-slate-700",
  national: "bg-emerald-100 text-emerald-800",
  president_xv: "bg-amber-100 text-amber-800",
};

function parseType(raw: string | string[] | undefined): TypeFilter {
  const v = Array.isArray(raw) ? raw[0] : raw;
  return (TYPES as readonly string[]).includes(v ?? "")
    ? (v as TypeFilter)
    : "all";
}

function firstStr(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

export default async function TeamsPage({
  searchParams,
}: {
  searchParams?: Record<string, string | string[] | undefined>;
}) {
  const supabase = createAdminClient();
  const { page, pageSize, from, to } = getPageParams(searchParams, 10);
  const typeFilter = parseType(searchParams?.type);
  const q = (firstStr(searchParams?.q) ?? "").trim();

  let query = supabase
    .from("teams")
    .select(
      "team_id, name, team_type, region, city, manager_name, coach_name, founded_year, home_venue:home_venue_id(name)",
      { count: "exact" }
    )
    .order("name")
    .range(from, to);

  if (typeFilter !== "all") query = query.eq("team_type", typeFilter);
  query = whereWords(query, q, ["name"]);

  const { data: teams, error, count } = await query;

  const tabs: { key: TypeFilter; label: string }[] = [
    { key: "all", label: "All" },
    { key: "club", label: "Club" },
    { key: "national", label: "National" },
    { key: "president_xv", label: "President XIII" },
  ];

  function tabHref(key: TypeFilter) {
    const sp = new URLSearchParams();
    if (key !== "all") sp.set("type", key);
    if (q) sp.set("q", q);
    const s = sp.toString();
    return `/admin/teams${s ? `?${s}` : ""}`;
  }

  return (
    <div className="p-4 md:p-8">
      <LiveRefresh tables={["teams"]} />
      <ListHeader title="Teams" addHref="/admin/teams/new" addLabel="Add Team" />

      <form className="mb-4 flex flex-wrap items-end gap-3 bg-white border border-slate-200 rounded-lg p-3">
        <label className="text-sm flex-1 min-w-[12rem]">
          <span className="block text-xs uppercase tracking-wider text-slate-500 mb-1">Search</span>
          <input
            type="text"
            name="q"
            defaultValue={q}
            placeholder="Team name…"
            className="w-full px-3 py-1.5 rounded border border-slate-300 bg-white text-sm text-navy-900 focus:outline-none focus:ring-2 focus:ring-navy-500"
          />
        </label>
        {/* preserve type filter */}
        {typeFilter !== "all" && <input type="hidden" name="type" value={typeFilter} />}
        <button type="submit" className="px-3 py-1.5 rounded bg-navy-900 text-white text-xs font-medium">
          Search
        </button>
        {q && (
          <Link href={typeFilter !== "all" ? `/admin/teams?type=${typeFilter}` : "/admin/teams"} className="text-xs text-slate-500 hover:underline">
            clear
          </Link>
        )}
      </form>

      <div className="flex flex-wrap gap-1 mb-4 border-b border-slate-200">
        {tabs.map((t) => {
          const active = typeFilter === t.key;
          return (
            <Link
              key={t.key}
              href={tabHref(t.key)}
              className={
                "px-3 py-2 text-sm font-medium border-b-2 -mb-px transition " +
                (active
                  ? "border-navy-700 text-navy-900"
                  : "border-transparent text-slate-600 hover:text-navy-700")
              }
            >
              {t.label}
            </Link>
          );
        })}
      </div>

      {error && (
        <div className="bg-red-50 border border-red-300 text-red-800 text-sm px-3 py-2 rounded mb-4">
          {error.message}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-100 text-slate-700 text-left">
            <tr>
              <th className="px-3 py-2.5 font-medium">Name</th>
              <th className="hidden sm:table-cell px-3 py-2.5 font-medium">Type</th>
              <th className="hidden md:table-cell px-3 py-2.5 font-medium">Region / City</th>
              <th className="hidden lg:table-cell px-3 py-2.5 font-medium">Venue</th>
              <th className="hidden lg:table-cell px-3 py-2.5 font-medium">Manager</th>
              <th className="hidden lg:table-cell px-3 py-2.5 font-medium">Coach</th>
              <th className="px-3 py-2.5 text-right"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {(teams ?? []).length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                  No teams{typeFilter !== "all" ? ` in ${TYPE_LABEL[typeFilter]}` : ""} yet.{" "}
                  <Link href="/admin/teams/new" className="text-navy-700 hover:underline">Add one →</Link>
                </td>
              </tr>
            ) : (
              (teams ?? []).map((t: any) => {
                const tt = (t.team_type ?? "club") as Exclude<TypeFilter, "all">;
                return (
                  <tr key={t.team_id} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5 font-medium text-navy-900">
                      <Link href={`/admin/teams/${t.team_id}/view`} className="hover:underline">
                        {t.name}
                      </Link>
                      {/* Mobile: show type badge + location below name */}
                      <div className="sm:hidden mt-0.5 flex flex-wrap items-center gap-1.5">
                        <span className={`text-xs px-1.5 py-0.5 rounded-full ${TYPE_BADGE[tt]}`}>{TYPE_LABEL[tt]}</span>
                        {(t.city || t.region) && (
                          <span className="text-xs text-slate-500">{[t.city, t.region].filter(Boolean).join(", ")}</span>
                        )}
                      </div>
                    </td>
                    <td className="hidden sm:table-cell px-3 py-2.5">
                      <span className={`text-xs px-2 py-0.5 rounded-full ${TYPE_BADGE[tt]}`}>{TYPE_LABEL[tt]}</span>
                    </td>
                    <td className="hidden md:table-cell px-3 py-2.5 text-slate-600">
                      {[t.city, t.region].filter(Boolean).join(", ") || "—"}
                    </td>
                    <td className="hidden lg:table-cell px-3 py-2.5 text-slate-600">{t.home_venue?.name ?? "—"}</td>
                    <td className="hidden lg:table-cell px-3 py-2.5 text-slate-600">{t.manager_name ?? "—"}</td>
                    <td className="hidden lg:table-cell px-3 py-2.5 text-slate-600">{t.coach_name ?? "—"}</td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      <Link href={`/admin/teams/${t.team_id}/view`} className="md:hidden inline-block bg-navy-900 text-white text-xs font-medium px-2.5 py-1 rounded hover:bg-navy-700">
                        View
                      </Link>
                      <span className="hidden md:inline-flex items-center gap-3">
                        <Link href={`/admin/teams/${t.team_id}/view`} className="text-slate-600 hover:underline text-sm">View</Link>
                        <Link href={`/admin/teams/${t.team_id}`} className="text-navy-700 hover:underline text-sm">Edit</Link>
                        <DeleteRowButton id={t.team_id} action={deleteTeam} />
                      </span>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <Pagination page={page} pageSize={pageSize} total={count ?? 0} />
    </div>
  );
}
