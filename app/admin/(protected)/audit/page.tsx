import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/server";
import { ListHeader } from "@/components/admin/ListHeader";
import {
  changesIn,
  headline,
  resolveNames,
  type AuditEntry,
} from "@/lib/auditPlain";

export const dynamic = "force-dynamic";

const PER_PAGE = 25;

/** The tables worth offering as a filter, in the order they get asked about. */
const ENTITIES = [
  "app_users", "match_events", "match_results", "match_lineups",
  "fixtures", "players", "player_registrations", "teams",
  "suspensions", "articles",
];

function tone(action: string) {
  if (action.endsWith(".delete")) return "bg-red-100 text-red-800";
  if (action.endsWith(".insert")) return "bg-emerald-100 text-emerald-800";
  if (action.endsWith(".update")) return "bg-sky-100 text-sky-800";
  return "bg-slate-100 text-slate-700";
}

/** "match_events.insert" reads better as "added". */
function verb(action: string) {
  if (action.endsWith(".insert")) return "added";
  if (action.endsWith(".update")) return "changed";
  if (action.endsWith(".delete")) return "removed";
  return action.replace(/^account\./, "").replace(/_/g, " ");
}

/** The fields an update actually touched, minus the noise. */
function changedFields(detail: any): string[] {
  const changed = detail?.changed;
  if (!changed || typeof changed !== "object") return [];
  return Object.keys(changed).filter((k) => k !== "updated_at");
}

export default async function AuditPage({
  searchParams,
}: {
  searchParams?: { page?: string; actor?: string; entity?: string; q?: string; from?: string; to?: string };
}) {
  const supabase = createAdminClient();
  const page = Math.max(1, parseInt(searchParams?.page ?? "1", 10) || 1);
  const from = (page - 1) * PER_PAGE;

  let query = supabase
    .from("audit_log")
    .select("entry_id, at, actor_email, actor_role, action, entity, entity_id, summary, detail", {
      count: "exact",
    })
    .order("at", { ascending: false })
    .range(from, from + PER_PAGE - 1);

  if (searchParams?.actor) query = query.eq("actor_email", searchParams.actor);
  if (searchParams?.entity) query = query.eq("entity", searchParams.entity);
  if (searchParams?.from) query = query.gte("at", `${searchParams.from}T00:00:00`);
  if (searchParams?.to) query = query.lte("at", `${searchParams.to}T23:59:59`);

  // Search: a player's or club's name finds every change to that record, and
  // any text finds it in the summary or the person who made it.
  const q = (searchParams?.q ?? "").trim().replace(/[,()*%]/g, " ").trim();
  if (q) {
    const words = q.split(/\s+/).filter(Boolean);
    const [{ data: ps }, { data: ts }] = await Promise.all([
      supabase.from("players").select("player_id, first_name, last_name").or(words.map((w) => `first_name.ilike.%${w}%,last_name.ilike.%${w}%`).join(",")).limit(200),
      supabase.from("teams").select("team_id").ilike("name", `%${q}%`).limit(20),
    ]);
    // Every word has to match somebody's name for a player hit to count.
    const lower = words.map((w) => w.toLowerCase());
    const players = ((ps ?? []) as any[]).filter((p) => {
      const full = `${p.first_name ?? ""} ${p.last_name ?? ""}`.toLowerCase();
      return lower.every((w) => full.includes(w));
    });
    const ids = [...players.map((p) => p.player_id), ...((ts ?? []) as any[]).map((t) => t.team_id)];
    const ors = [`summary.ilike.%${q}%`, `actor_email.ilike.%${q}%`];
    if (ids.length) ors.push(`entity_id.in.(${ids.slice(0, 150).join(",")})`);
    query = query.or(ors.join(","));
  }

  const { data, error, count } = await query;
  const rows = (data ?? []) as any[];

  // Every id on the page resolved to a name in one pass, so a row can say
  // "moved to Bulls" rather than showing a uuid nobody can read.
  const names = await resolveNames(rows as AuditEntry[]);
  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));

  return (
    <div className="p-4 md:p-8">
      <ListHeader title="Audit Trail" />

      <p className="text-sm text-slate-500 -mt-3 mb-5 max-w-2xl">
        Every change, whoever made it — the admin, a club in their portal, a
        recorder on a phone at a ground, or a migration run in the SQL editor.
        Recorded by the database itself, so nothing is written without leaving
        a line here.
      </p>

      {error && (
        <div className="bg-red-50 border border-red-300 text-red-800 text-sm px-3 py-2 rounded mb-4">
          {error.message}
          <span className="block text-xs mt-1">
            If this says audit_log does not exist, run
            supabase/archive/account_holds_and_audit.sql, then
            supabase/archive/audit_all_changes.sql.
          </span>
        </div>
      )}

      <div className="flex flex-wrap gap-1.5 mb-4 text-xs">
        <Link
          href="/admin/audit"
          className={`px-2.5 py-1 rounded border ${
            !searchParams?.entity && !searchParams?.actor
              ? "bg-navy-900 text-white border-navy-900"
              : "border-slate-300 text-slate-600 hover:bg-slate-50"
          }`}
        >
          Everything
        </Link>
        {ENTITIES.map((e) => (
          <Link
            key={e}
            href={`/admin/audit?entity=${e}`}
            className={`px-2.5 py-1 rounded border ${
              searchParams?.entity === e
                ? "bg-navy-900 text-white border-navy-900"
                : "border-slate-300 text-slate-600 hover:bg-slate-50"
            }`}
          >
            {e.replace(/_/g, " ")}
          </Link>
        ))}
      </div>

      <form className="flex flex-wrap gap-2 items-end mb-4 bg-white border border-slate-200 rounded-lg p-3">
        <label className="text-sm flex-1 min-w-[12rem]">
          <span className="block text-xs uppercase tracking-wider text-slate-500 mb-1">Search</span>
          <input name="q" defaultValue={searchParams?.q ?? ""} placeholder="A player, a club, an email, or any text"
            className="w-full px-3 py-2 rounded border border-slate-300 text-sm" />
        </label>
        <label className="text-sm">
          <span className="block text-xs uppercase tracking-wider text-slate-500 mb-1">From</span>
          <input type="date" name="from" defaultValue={searchParams?.from ?? ""} className="px-3 py-2 rounded border border-slate-300 text-sm" />
        </label>
        <label className="text-sm">
          <span className="block text-xs uppercase tracking-wider text-slate-500 mb-1">To</span>
          <input type="date" name="to" defaultValue={searchParams?.to ?? ""} className="px-3 py-2 rounded border border-slate-300 text-sm" />
        </label>
        {searchParams?.entity && <input type="hidden" name="entity" value={searchParams.entity} />}
        <button className="bg-navy-900 hover:bg-navy-800 text-white text-sm font-medium px-4 py-2 rounded">Search</button>
        {(searchParams?.q || searchParams?.from || searchParams?.to) && (
          <Link href="/admin/audit" className="text-sm text-navy-700 hover:underline py-2">Clear</Link>
        )}
      </form>

      {searchParams?.actor && (
        <p className="text-sm mb-3">
          Showing only <strong>{searchParams.actor}</strong>.{" "}
          <Link href="/admin/audit" className="text-navy-700 hover:underline">
            Show everyone
          </Link>
        </p>
      )}

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-100 text-slate-700 text-left">
            <tr>
              <th className="px-4 py-2.5 font-medium w-40">When</th>
              <th className="px-4 py-2.5 font-medium">What</th>
              <th className="hidden md:table-cell px-4 py-2.5 font-medium w-56">Who</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={3} className="px-4 py-10 text-center text-slate-500">
                  Nothing recorded yet.
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.entry_id} className="hover:bg-slate-50 align-top">
                  <td className="px-4 py-2.5 text-slate-500 text-xs whitespace-nowrap">
                    {new Date(r.at).toLocaleString("en-GB", {
                      day: "2-digit",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </td>
                  <td className="px-4 py-2.5">
                    <Link
                      href={`/admin/audit/${r.entry_id}`}
                      className="block group"
                    >
                      <span
                        className={`inline-block text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded mr-2 ${tone(
                          r.action
                        )}`}
                      >
                        {verb(r.action)}
                      </span>
                      <span className="text-navy-900 group-hover:underline">
                        {headline(r as AuditEntry, names)}
                      </span>
                      {changesIn(r.detail, names).length > 0 && (
                        <span className="block text-xs text-slate-500 mt-0.5">
                          {changesIn(r.detail, names)
                            .slice(0, 4)
                            .map((c) => `${c.label}: ${c.before} → ${c.after}`)
                            .join(" · ")}
                        </span>
                      )}
                      {r.detail?.reason && (
                        <span className="block text-xs text-slate-500 mt-0.5">
                          {r.detail.reason}
                        </span>
                      )}
                    </Link>
                  </td>
                  <td className="hidden md:table-cell px-4 py-2.5 text-slate-600 text-xs">
                    {r.actor_email ? (
                      <Link
                        href={`/admin/audit?actor=${encodeURIComponent(r.actor_email)}`}
                        className="hover:underline"
                      >
                        {r.actor_email}
                      </Link>
                    ) : (
                      <span className="text-slate-400">not signed in</span>
                    )}
                    {r.actor_role && (
                      <span className="block text-slate-400">{r.actor_role}</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {pages > 1 && (
        <div className="flex items-center justify-between mt-3 text-sm">
          <span className="text-slate-500">
            {total} entr{total === 1 ? "y" : "ies"} · page {page} of {pages}
          </span>
          <div className="flex gap-2">
            {page > 1 && (
              <Link
                href={`/admin/audit?page=${page - 1}${["actor", "entity", "q", "from", "to"].filter((k) => (searchParams as any)?.[k]).map((k) => `&${k}=${encodeURIComponent((searchParams as any)[k])}`).join("")}`}
                className="px-3 py-1.5 rounded border border-slate-300 hover:bg-slate-50"
              >
                Newer
              </Link>
            )}
            {page < pages && (
              <Link
                href={`/admin/audit?page=${page + 1}${["actor", "entity", "q", "from", "to"].filter((k) => (searchParams as any)?.[k]).map((k) => `&${k}=${encodeURIComponent((searchParams as any)[k])}`).join("")}`}
                className="px-3 py-1.5 rounded border border-slate-300 hover:bg-slate-50"
              >
                Older
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
