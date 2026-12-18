import Link from "next/link";
import { GRADES, isGrade, gradeLabel } from "@/lib/grades";
import { createAdminClient } from "@/lib/supabase/server";
import { LiveRefresh } from "@/components/LiveRefresh";
import { DeleteRowButton } from "@/components/admin/DeleteRowButton";
import { SearchableSelect } from "@/components/admin/SearchableSelect";
import { SelectAll } from "@/components/admin/SelectAll";
import { ConfirmSubmit } from "@/components/admin/ConfirmSubmit";
import { registerPlayers, unregisterPlayer, bulkRegisterTeam, updateRegisteredPlayers } from "./actions";

const STATUS: Record<string, string> = {
  active: "bg-emerald-50 text-emerald-800 border-emerald-200",
  inactive: "bg-amber-50 text-amber-800 border-amber-200",
  suspended: "bg-red-50 text-red-800 border-red-200",
};

const CURRENT_YEAR = new Date().getFullYear();

function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

export default async function RegistrationsPage({
  searchParams,
}: {
  searchParams?: Record<string, string | string[] | undefined>;
}) {
  const supabase = createAdminClient();

  const rawYear = first(searchParams?.year);
  const selectedYear = rawYear ? parseInt(rawYear, 10) : CURRENT_YEAR;
  // A season holds well over a hundred registrations. The page already groups
  // them by club, so filtering to one club is the natural way to shorten it.
  const selectedClub = first(searchParams?.club) || "";
  const selectedGrade = first(searchParams?.grade) || "";
  const search = (first(searchParams?.q) ?? "").trim();
  const words = search.toLowerCase().replace(/['’]/g, "").split(/\s+/).filter(Boolean);
  /** Every word must appear in the name, shirt number, position or notes. */
  const matches = (p: any, notes?: string | null) => {
    if (!words.length) return true;
    const hay = `${p?.first_name ?? ""} ${p?.last_name ?? ""} ${p?.jersey_number ?? ""} ${p?.position ?? ""} ${notes ?? ""}`
      .toLowerCase()
      .replace(/['’]/g, "");
    return words.every((w) => hay.includes(w));
  };

  // Past seasons too, back to 2023, and next year for early registrations.
  const yearOptions = Array.from(new Set([...Array.from({ length: CURRENT_YEAR + 2 - 2023 }, (_, i) => 2023 + i), selectedYear])).sort();

  const [{ data: registrations }, { data: teams }, { data: allPlayers }] =
    await Promise.all([
      supabase
        .from("player_registrations")
        .select(
          "registration_id, season_year, notes, player:player_id(player_id, first_name, last_name, jersey_number, position, category, gender, playing_status), team:team_id(team_id, name)"
        )
        .eq("season_year", selectedYear)
        .order("season_year"),
      supabase.from("teams").select("team_id, name").eq("team_type", "club")
        // Retired clubs are not somewhere new things can be filed.
        .neq("is_public", false).order("name"),
      supabase
        .from("players")
        .select("player_id, first_name, last_name, team_id, jersey_number, position, category, gender, playing_status, approval_status")
        .order("last_name"),
    ]);

  // Group registrations by team
  const byTeam = new Map<string, { teamName: string; rows: any[] }>();
  for (const reg of registrations ?? []) {
    // A club registers men, women and juniors together, so the grade is the
    // only way to look at one of those squads on its own.
    const p = (reg.player as any);
    const person = Array.isArray(p) ? p[0] : p;
    if (!isGrade(person?.category, selectedGrade, person?.gender)) continue;
    if (!matches(person, (reg as any).notes)) continue;

    const teamId = (reg.team as any)?.team_id ?? "__none__";
    const teamName = (reg.team as any)?.name ?? "Unassigned";
    if (!byTeam.has(teamId)) byTeam.set(teamId, { teamName, rows: [] });
    byTeam.get(teamId)!.rows.push(reg);
  }
  const visibleGroups = (
    selectedClub
      ? Array.from(byTeam.entries()).filter(([id]) => id === selectedClub)
      : Array.from(byTeam.entries())
  ).filter(([, g]) => g.rows.length > 0);
  const teamGroups = visibleGroups.sort((a, b) =>
    a[1].teamName.localeCompare(b[1].teamName)
  );

  const registeredPlayerIds = new Set(
    (registrations ?? []).map((r: any) => r.player?.player_id).filter(Boolean)
  );
  // Only approved players: registering a pending one would go round the
  // federation's own approval. Narrowed by the same club and grade filters.
  const unregisteredPlayers = ((allPlayers ?? []) as any[]).filter(
    (p) =>
      !registeredPlayerIds.has(p.player_id) &&
      (p.approval_status ?? "approved") === "approved" &&
      p.playing_status !== "retired" &&
      (!selectedClub || p.team_id === selectedClub) &&
      isGrade(p.category, selectedGrade, p.gender) &&
      matches(p)
  );
  const teamName = new Map(((teams ?? []) as any[]).map((t) => [t.team_id, t.name]));
  const inactiveShown = teamGroups.reduce(
    (n, [, g]) => n + g.rows.filter((r: any) => ((Array.isArray(r.player) ? r.player[0] : r.player)?.playing_status ?? "inactive") !== "active").length,
    0
  );
  // Every form posts back the filters, so the page returns to the same view.
  const filters = (
    <>
      <input type="hidden" name="f_year" value={selectedYear} />
      <input type="hidden" name="f_club" value={selectedClub} />
      <input type="hidden" name="f_grade" value={selectedGrade} />
      <input type="hidden" name="f_q" value={search} />
    </>
  );

  const totalRegistered = (registrations ?? []).length;

  return (
    <div className="p-4 md:p-8">
      <LiveRefresh tables={["player_registrations", "players"]} />

      <div className="mb-6">
        <p className="text-gold-600 font-display tracking-widest text-xs">RLFG</p>
        <h1 className="font-display text-3xl md:text-4xl font-bold text-navy-900">
          Player Registrations
        </h1>
        <p className="text-slate-500 text-sm mt-1">
          {totalRegistered} player{totalRegistered !== 1 ? "s" : ""} registered for {selectedYear}
        </p>
      </div>

      {/* Year filter */}
      <form className="mb-6 flex flex-wrap items-end gap-3 bg-white border border-slate-200 rounded-lg p-3">
        <label className="text-sm">
          <span className="block text-xs uppercase tracking-wider text-slate-500 mb-1">Season Year</span>
          <select
            name="year"
            defaultValue={selectedYear}
            className="px-3 py-1.5 rounded border border-slate-300 bg-white text-sm text-navy-900 min-w-[8rem]"
          >
            {yearOptions.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          <span className="block text-xs uppercase tracking-wider text-slate-500 mb-1">Club</span>
          <select
            name="club"
            defaultValue={selectedClub}
            className="px-3 py-1.5 rounded border border-slate-300 bg-white text-sm text-navy-900 min-w-[10rem]"
          >
            <option value="">All clubs</option>
            {(teams ?? []).map((t) => (
              <option key={t.team_id} value={t.team_id}>{t.name}</option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          <span className="block text-xs uppercase tracking-wider text-slate-500 mb-1">Grade</span>
          <select
            name="grade"
            defaultValue={selectedGrade}
            className="px-3 py-1.5 rounded border border-slate-300 bg-white text-sm text-navy-900 min-w-[9rem]"
          >
            <option value="">All grades</option>
            {GRADES.map((g) => (
              <option key={g.value} value={g.value}>{g.label}</option>
            ))}
          </select>
        </label>
        <label className="text-sm flex-1 min-w-[12rem]">
          <span className="block text-xs uppercase tracking-wider text-slate-500 mb-1">Search</span>
          <input
            type="search"
            name="q"
            defaultValue={search}
            placeholder="Name, shirt number, position…"
            className="w-full px-3 py-1.5 rounded border border-slate-300 bg-white text-sm text-navy-900"
          />
        </label>
        <button type="submit" className="px-3 py-1.5 rounded bg-navy-900 text-white text-xs font-medium">
          Apply
        </button>
        {(selectedClub || selectedGrade || search) && (
          <Link href={`/admin/registrations?year=${selectedYear}`} className="text-xs text-slate-500 hover:underline">
            clear
          </Link>
        )}
      </form>

      {/* One click to a single squad: men, women or a youth grade. */}
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-xs uppercase tracking-wider text-slate-500 mr-1">Show</span>
        {[{ value: "", label: "Everyone" }, ...GRADES].map((g) => {
          const params = new URLSearchParams({ year: String(selectedYear) });
          if (selectedClub) params.set("club", selectedClub);
          if (g.value) params.set("grade", g.value);
          if (search) params.set("q", search);
          const on = selectedGrade === g.value;
          return (
            <Link
              key={g.value || "all"}
              href={`/admin/registrations?${params}`}
              className={`px-3 py-1 rounded-full border text-xs font-medium ${
                on ? "bg-navy-900 border-navy-900 text-white" : "bg-white border-slate-300 text-slate-700 hover:bg-slate-50"
              }`}
            >
              {g.label}
            </Link>
          );
        })}
      </div>

      {searchParams?.note && (
        <div className="mb-4 bg-emerald-50 border border-emerald-300 text-emerald-900 text-sm px-3 py-2.5 rounded">{first(searchParams.note)}</div>
      )}
      {searchParams?.error && (
        <div className="mb-4 bg-red-50 border border-red-300 text-red-800 text-sm px-3 py-2.5 rounded">{first(searchParams.error)}</div>
      )}

      <div className="grid lg:grid-cols-3 gap-6">
        {/* Left: registered players grouped by team, tickable */}
        <form action={updateRegisteredPlayers} className="lg:col-span-2 space-y-4">
          {filters}
          {teamGroups.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-slate-500">
              No players registered for {selectedYear}{selectedClub || selectedGrade || search ? " with these filters" : ""} yet. Use the forms →
            </div>
          ) : (
            <>
              <div className="sticky top-0 z-10 bg-white border border-slate-200 rounded-lg px-4 py-2.5 flex flex-wrap items-center gap-3 shadow-sm">
                <SelectAll group="reg" />
                <span className="text-xs text-slate-400">Ticked players:</span>
                <button name="set" value="active" className="px-3 py-1.5 rounded bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium">
                  Make active
                </button>
                <button name="set" value="inactive" className="px-3 py-1.5 rounded border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-medium">
                  Make inactive
                </button>
                <ConfirmSubmit
                  name="set"
                  value="remove"
                  countName="registration_id"
                  message="Remove the {ticked} ticked players from the season's register? Their player records stay."
                  className="px-3 py-1.5 rounded border border-red-300 text-red-700 hover:bg-red-50 text-xs font-medium"
                >
                  Remove ticked
                </ConfirmSubmit>
                <ConfirmSubmit
                  name="set"
                  value="keep"
                  countName="registration_id"
                  message="Keep the {ticked} ticked players and remove the other {unticked} shown from the season's register? Their player records stay."
                  className="px-3 py-1.5 rounded border border-red-300 text-red-700 hover:bg-red-50 text-xs font-medium"
                >
                  Keep ticked, remove the rest
                </ConfirmSubmit>
                {inactiveShown > 0 && (
                  <span className="text-xs text-amber-700">{inactiveShown} shown are inactive and can&apos;t be picked in a line-up.</span>
                )}
              </div>
              {teamGroups.map(([teamId, group]) => (
                <div key={teamId} className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-100 border-b border-slate-200 flex items-center justify-between gap-3">
                    <h3 className="font-display text-sm font-semibold text-navy-900">
                      {group.teamName}
                      <span className="ml-2 text-slate-500 font-normal text-xs">({group.rows.length})</span>
                    </h3>
                    <div className="flex items-center gap-4">
                      <SelectAll group={`reg-${teamId}`} label="Select club" />
                      {teamId !== "__none__" && (
                        <Link href={`/admin/teams/${teamId}/view`} className="text-xs text-navy-700 hover:underline">
                          View team →
                        </Link>
                      )}
                    </div>
                  </div>
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-slate-600 text-left">
                      <tr>
                        <th className="px-3 py-2 w-8"></th>
                        <th className="px-3 py-2 font-medium">#</th>
                        <th className="px-3 py-2 font-medium">Player</th>
                        <th className="px-3 py-2 font-medium">Grade</th>
                        <th className="px-3 py-2 font-medium">Position</th>
                        <th className="px-3 py-2 font-medium">Status</th>
                        <th className="px-3 py-2 font-medium">Notes</th>
                        <th className="px-3 py-2"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {group.rows.map((reg: any) => {
                        const pl = Array.isArray(reg.player) ? reg.player[0] : reg.player;
                        const status = pl?.playing_status ?? "inactive";
                        return (
                          <tr key={reg.registration_id} className="hover:bg-slate-50">
                            <td className="px-3 py-2">
                              <input type="checkbox" name="registration_id" value={reg.registration_id} data-group={`reg reg-${teamId}`} className="h-4 w-4" />
                              <input type="hidden" name="shown_id" value={reg.registration_id} />
                            </td>
                            <td className="px-3 py-2 text-slate-500 tabular-nums">{pl?.jersey_number ?? "—"}</td>
                            <td className="px-3 py-2 font-medium text-navy-900">
                              <Link href={`/admin/players/${pl?.player_id}/view`} className="hover:underline">
                                {pl?.first_name} {pl?.last_name}
                              </Link>
                            </td>
                            <td className="px-3 py-2 text-slate-600 text-xs">{gradeLabel(pl?.category, pl?.gender) || "—"}</td>
                            <td className="px-3 py-2 text-slate-600">{pl?.position ?? "—"}</td>
                            <td className="px-3 py-2">
                              <span className={`inline-block rounded px-1.5 py-0.5 text-xs border ${STATUS[status] ?? STATUS.inactive}`}>{status}</span>
                            </td>
                            <td className="px-3 py-2 text-slate-500 text-xs">{reg.notes ?? ""}</td>
                            <td className="px-3 py-2 text-right">
                              <DeleteRowButton id={reg.registration_id} action={unregisterPlayer} label="Remove" confirmText="Remove this player's registration for the season?" />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ))}
            </>
          )}
        </form>

        {/* Right: register players + bulk register */}
        <div className="space-y-4">
          <form action={registerPlayers} className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
            {filters}
            <h3 className="font-display text-sm font-semibold text-navy-900">Register players for {selectedYear}</h3>
            <input type="hidden" name="season_year" value={selectedYear} />
            <p className="text-xs text-slate-500">
              Approved players not yet registered for {selectedYear}
              {selectedClub || selectedGrade ? ", narrowed by the filters above" : ". Pick a club or grade above to narrow the list"}.
            </p>
            {unregisteredPlayers.length === 0 ? (
              <p className="text-sm text-slate-500 py-2">Everyone here is registered.</p>
            ) : (
              <>
                <SelectAll group="unreg" />
                <ul className="max-h-80 overflow-y-auto border border-slate-200 rounded divide-y divide-slate-100">
                  {unregisteredPlayers.map((p: any) => (
                    <li key={p.player_id}>
                      <label className="flex items-center gap-2 px-2 py-1.5 text-sm hover:bg-slate-50 cursor-pointer">
                        <input type="checkbox" name="player_id" value={p.player_id} data-group="unreg" className="h-4 w-4" />
                        <span className="flex-1 min-w-0 truncate text-navy-900">{`${p.first_name ?? ""} ${p.last_name ?? ""}`.trim()}</span>
                        <span className="text-xs text-slate-400 whitespace-nowrap">
                          {[gradeLabel(p.category, p.gender), teamName.get(p.team_id), p.playing_status !== "active" ? p.playing_status : null].filter(Boolean).join(" · ")}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <div>
              <label className="block text-xs uppercase tracking-wider text-slate-600 mb-1">Register under (optional)</label>
              <SearchableSelect
                name="team_id"
                emptyLabel="— each player's own club —"
                options={(teams ?? []).map((t: any) => ({ value: t.team_id, label: t.name }))}
              />
            </div>
            <input
              name="notes"
              type="text"
              placeholder="Notes (optional)"
              className="w-full px-3 py-2 rounded border border-slate-300 bg-white text-sm focus:border-navy-700 focus:outline-none"
            />
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" name="activate" defaultChecked className="h-4 w-4" />
              Also mark them active (so they can be picked)
            </label>
            <button type="submit" className="w-full bg-navy-900 hover:bg-navy-800 text-white px-4 py-2 rounded text-sm font-medium">
              Register ticked players
            </button>
          </form>

          <form action={bulkRegisterTeam} className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
            {filters}
            <h3 className="font-display text-sm font-semibold text-navy-900">Register a whole club</h3>
            <p className="text-xs text-slate-500">Every approved player at the club, or one grade of it, for {selectedYear}.</p>
            <input type="hidden" name="season_year" value={selectedYear} />
            <SearchableSelect
              name="team_id"
              required
              emptyLabel="— select club —"
              options={(teams ?? []).map((t: any) => ({ value: t.team_id, label: t.name }))}
            />
            <select name="grade" defaultValue={selectedGrade} className="w-full px-3 py-2 rounded border border-slate-300 bg-white text-sm">
              <option value="">All grades</option>
              {GRADES.map((g) => (
                <option key={g.value} value={g.value}>{g.label}</option>
              ))}
            </select>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" name="activate" defaultChecked className="h-4 w-4" />
              Also mark them active
            </label>
            <button type="submit" className="w-full bg-gold-600 hover:bg-gold-700 text-white px-4 py-2 rounded text-sm font-medium">
              Register the club
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
