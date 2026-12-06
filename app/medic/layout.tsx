import { redirect } from "next/navigation";
import { getAppUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** The medic portal: fitness records and nothing else. */
export default async function MedicLayout({ children }: { children: React.ReactNode }) {
  const user = await getAppUser();
  if (!user) redirect("/admin/login?next=/medic");
  if (user.onHold) redirect("/admin/on-hold");
  if (user.role !== "medic") redirect("/admin/login");

  const { data: team } = user.teamId
    ? await createAdminClient().from("teams").select("name, logo_url").eq("team_id", user.teamId).maybeSingle()
    : { data: null };

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-navy-900 text-white">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center gap-3">
          {(team as any)?.logo_url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={(team as any).logo_url} alt="" className="w-8 h-8 object-contain" />
          )}
          <div className="flex-1 min-w-0">
            <p className="text-gold-400 text-[10px] uppercase tracking-widest">RLFG Medical</p>
            <p className="font-display truncate">{(team as any)?.name ?? "All clubs"}</p>
          </div>
          <form action="/admin/logout" method="post">
            <button className="text-xs border border-white/20 hover:border-white/50 rounded px-3 py-1.5">Sign out</button>
          </form>
        </div>
      </header>
      <main className="max-w-4xl mx-auto px-4 py-6">{children}</main>
    </div>
  );
}
