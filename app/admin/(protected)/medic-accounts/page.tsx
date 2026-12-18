import { createAdminClient } from "@/lib/supabase/server";
import { ListHeader } from "@/components/admin/ListHeader";
import { AccountRowActions } from "@/components/admin/AccountRowActions";
import { ListControls } from "@/components/ListControls";
import {
  createMedicAccount,
  moveMedicAccount,
  resetMedicPassword,
  holdMedicAccount,
  releaseMedicAccount,
  revokeMedicAccount,
} from "./actions";

export const dynamic = "force-dynamic";

export default async function MedicAccountsPage({
  searchParams,
}: {
  searchParams?: { error?: string; created?: string; emailed?: string; note?: string };
}) {
  const supabase = createAdminClient();
  const good = searchParams?.created
    ? `${searchParams.created} can now sign in at /admin/login and goes straight to the medic portal.${searchParams.emailed ? ` ${searchParams.emailed}` : ""}`
    : searchParams?.note;

  const [{ data, error }, { data: teams }] = await Promise.all([
    supabase
      .from("app_users")
      .select("user_id, email, created_at, status, held_reason, must_change_password, team_id, team:team_id(name)")
      .eq("role", "medic")
      .order("created_at", { ascending: true }),
    supabase.from("teams").select("team_id, name").eq("team_type", "club").order("name"),
  ]);
  const rows = (data ?? []) as any[];
  const clubOptions = (teams ?? []) as any[];

  return (
    <div className="p-4 md:p-8">
      <ListHeader title="Medic Accounts" />
      <p className="text-sm text-slate-500 -mt-3 mb-5 max-w-2xl">
        A medic logs injuries and fitness: what the problem is, whether the player is out or doubtful, and when
        they are expected back. Attach a medic to a club for that club's players, or leave the club empty for the
        federation's medical officer, who sees every club. Medics reach the medic portal and nothing else.
      </p>

      {searchParams?.error && <div className="bg-red-50 border border-red-300 text-red-800 text-sm px-3 py-2.5 rounded mb-4">{searchParams.error}</div>}
      {good && <div className="bg-emerald-50 border border-emerald-300 text-emerald-900 text-sm px-3 py-2.5 rounded mb-4">{good}</div>}
      {error && <div className="bg-red-50 border border-red-300 text-red-800 text-sm px-3 py-2 rounded mb-4">{error.message}</div>}

      <form action={createMedicAccount} className="bg-white border border-slate-200 rounded-lg p-4 mb-6 grid gap-3 sm:grid-cols-4 items-end">
        <div className="sm:col-span-4">
          <h2 className="font-display text-lg text-navy-900">Add a medic login</h2>
          <p className="text-xs text-slate-500">Set the first password and pass it on. They choose their own the first time they sign in.</p>
        </div>
        <label className="text-sm">
          <span className="block text-xs uppercase tracking-wider text-slate-500 mb-1">Club</span>
          <select name="team_id" defaultValue="" className="w-full px-3 py-2 rounded border border-slate-300 text-sm">
            <option value="">Federation (every club)</option>
            {clubOptions.map((t) => <option key={t.team_id} value={t.team_id}>{t.name}</option>)}
          </select>
        </label>
        <label className="text-sm">
          <span className="block text-xs uppercase tracking-wider text-slate-500 mb-1">Email</span>
          <input type="email" name="email" required placeholder="medic@example.com" className="w-full px-3 py-2 rounded border border-slate-300 text-sm" />
        </label>
        <label className="text-sm">
          <span className="block text-xs uppercase tracking-wider text-slate-500 mb-1">First password</span>
          <input type="text" name="password" required minLength={8} placeholder="at least 8 characters" className="w-full px-3 py-2 rounded border border-slate-300 text-sm" />
        </label>
        <button className="bg-navy-900 hover:bg-navy-800 text-white text-sm font-medium px-4 py-2 rounded">Create account</button>
      </form>

      <ListControls placeholder="Search medics…" filters={[{ key: "status", label: "Status" }]}>
      <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-100 text-slate-700 text-left">
            <tr>
              <th className="px-4 py-2.5 font-medium">Email</th>
              <th className="px-4 py-2.5 font-medium">Looks after</th>
              <th className="px-4 py-2.5 text-right"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.length === 0 ? (
              <tr><td colSpan={3} className="px-4 py-8 text-center text-slate-500">No medic logins yet.</td></tr>
            ) : rows.map((a) => (
              <tr key={a.user_id} className="hover:bg-slate-50 align-top" data-f-status={a.status === "on_hold" ? "On hold" : a.must_change_password ? "Not set up" : "Active"}>
                <td className="px-4 py-2.5 font-medium text-navy-900">
                  {a.email ?? "—"}
                  {a.status === "on_hold" && <span className="ml-2 text-[10px] uppercase tracking-wider bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded">on hold</span>}
                  {a.must_change_password && a.status !== "on_hold" && <span className="ml-2 text-[10px] uppercase tracking-wider bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">not set up</span>}
                </td>
                <td className="px-4 py-2.5">
                  <form action={moveMedicAccount.bind(null, a.user_id)} className="flex gap-1.5 items-center">
                    <select name="team_id" defaultValue={a.team_id ?? ""} className="text-xs px-2 py-1 rounded border border-slate-300">
                      <option value="">Federation (every club)</option>
                      {clubOptions.map((t) => <option key={t.team_id} value={t.team_id}>{t.name}</option>)}
                    </select>
                    <button className="text-xs text-navy-700 hover:underline">Save</button>
                  </form>
                </td>
                <td className="px-4 py-2.5 text-right">
                  <AccountRowActions
                    userId={a.user_id}
                    email={a.email ?? "this account"}
                    onHold={a.status === "on_hold"}
                    heldReason={a.held_reason}
                    hold={holdMedicAccount}
                    release={releaseMedicAccount}
                    resetPassword={resetMedicPassword}
                    revoke={revokeMedicAccount}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      </ListControls>
    </div>
  );
}
