import Link from "next/link";
import type { Metadata } from "next";
import { createAdminClient } from "@/lib/supabase/server";
import { Avatar } from "@/components/Avatar";
import { OFFICIAL_LEVELS } from "@/lib/officialLevels";

export const revalidate = 300;
export const metadata: Metadata = { title: "Match officials | RLFG Live" };

/** Every match official, by level, with how many matches they have run. */
export default async function OfficialsPage() {
  const supabase = createAdminClient();
  const [{ data: officials }, { data: appointments }] = await Promise.all([
    supabase.from("public_officials").select("official_id, first_name, last_name, level, photo_url, status").order("last_name"),
    supabase.from("match_officials").select("official_id, fixture_id"),
  ]);
  const games = new Map<string, number>();
  for (const a of (appointments ?? []) as any[]) games.set(a.official_id, (games.get(a.official_id) ?? 0) + 1);

  const list = ((officials ?? []) as any[]).filter((o) => o.status !== "retired");
  const order = (lvl: string | null) => { const i = OFFICIAL_LEVELS.indexOf(lvl ?? ""); return i === -1 ? 99 : i; };
  const groups = [...OFFICIAL_LEVELS, null].map((lvl) => ({
    level: lvl,
    people: list.filter((o) => (lvl ? o.level === lvl : order(o.level) === 99)).sort((a, b) => (games.get(b.official_id) ?? 0) - (games.get(a.official_id) ?? 0)),
  })).filter((g) => g.people.length);

  return (
    <div>
      <h1 className="font-display text-3xl font-bold text-white">Match officials</h1>
      <p className="text-slate-400 text-sm mt-1 mb-6">The federation&apos;s referees and match officials, by level.</p>
      <div className="grid gap-6">
        {groups.map((g) => (
          <section key={g.level ?? "none"}>
            <h2 className="text-ghanaYellow-500 text-xs uppercase tracking-widest mb-2">{g.level ?? "Level not recorded"}</h2>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {g.people.map((o) => (
                <Link key={o.official_id} href={`/live/official/${o.official_id}`}
                  className="flex items-center gap-3 bg-neutral-900 border border-white/10 hover:border-white/30 rounded-lg px-3 py-2.5">
                  <Avatar src={o.photo_url} name={`${o.first_name} ${o.last_name}`} size={40} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-white font-medium truncate">{o.first_name} {o.last_name}</span>
                    <span className="block text-xs text-slate-400">{games.get(o.official_id) ?? 0} matches</span>
                  </span>
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
