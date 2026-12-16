import { createAdminClient } from "@/lib/supabase/server";
import { getAppUser } from "@/lib/auth";
import { ListHeader } from "@/components/admin/ListHeader";
import { AccountRowActions } from "@/components/admin/AccountRowActions";
import { ListControls } from "@/components/ListControls";
import {
  createFederationAccount,
  resetFederationPassword,
  holdFederationAccount,
  releaseFederationAccount,
  revokeFederationAccount,
} from "./actions";

export const dynamic = "force-dynamic";

export default async function FederationAccountsPage({
  searchParams,
}: {
  searchParams?: { error?: string; created?: string; emailed?: string; note?: string };
}) {
  const supabase = createAdminClient();
  const me = await getAppUser();

  const problem = searchParams?.error;
  const good = searchParams?.created
    ? `${searchParams.created} can now sign in at /admin/login. They will be asked to choose their own password first.${searchParams.emailed ? ` ${searchParams.emailed}` : ""}`
    : searchParams?.note;

  const { data, error } = await supabase
    .from("app_users")
    .select("user_id, email, created_at, status, held_reason, must_change_password")
    .eq("role", "federation")
    .order("created_at", { ascending: true });
  const rows = (data ?? []) as any[];

  return (
    <div className="p-4 md:p-8">
      <ListHeader title="Federation Accounts" />

      <p className="text-sm text-slate-500 -mt-3 mb-5 max-w-2xl">
        Staff logins for this admin. A federation account can do everything you
        can: players, clubs, transfers, money, other accounts. Give one only to
        federation staff.
      </p>

      {problem && (
        <div className="bg-red-50 border border-red-300 text-red-800 text-sm px-3 py-2.5 rounded mb-4">{problem}</div>
      )}
      {good && (
        <div className="bg-emerald-50 border border-emerald-300 text-emerald-900 text-sm px-3 py-2.5 rounded mb-4">{good}</div>
      )}
      {error && (
        <div className="bg-red-50 border border-red-300 text-red-800 text-sm px-3 py-2 rounded mb-4">{error.message}</div>
      )}

      <form
        action={createFederationAccount}
        className="bg-white border border-slate-200 rounded-lg p-4 mb-6 grid gap-3 sm:grid-cols-3 items-end"
      >
        <div className="sm:col-span-3">
          <h2 className="font-display text-lg text-navy-900">Add a staff login</h2>
          <p className="text-xs text-slate-500">
            Set the first password yourself and pass it on. No email is sent. The
            first time they sign in they choose their own, and the same happens
            after you reset it.
          </p>
        </div>
        <label className="text-sm">
          <span className="block text-xs uppercase tracking-wider text-slate-500 mb-1">Email</span>
          <input type="email" name="email" required placeholder="name@example.com"
            className="w-full px-3 py-2 rounded border border-slate-300 text-sm" />
        </label>
        <label className="text-sm">
          <span className="block text-xs uppercase tracking-wider text-slate-500 mb-1">First password</span>
          <input type="text" name="password" required minLength={8} placeholder="at least 8 characters"
            className="w-full px-3 py-2 rounded border border-slate-300 text-sm" />
        </label>
        <button className="bg-navy-900 hover:bg-navy-800 text-white text-sm font-medium px-4 py-2 rounded">
          Create account
        </button>
      </form>

      <ListControls placeholder="Search logins…">
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-100 text-slate-700 text-left">
            <tr>
              <th className="px-4 py-2.5 font-medium">Email</th>
              <th className="hidden sm:table-cell px-4 py-2.5 font-medium">Created</th>
              <th className="px-4 py-2.5 text-right"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((a) => {
              const mine = a.user_id === me?.userId;
              return (
                <tr key={a.user_id} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 font-medium text-navy-900">
                    {a.email ?? "—"}
                    {mine && (
                      <span className="ml-2 text-[10px] uppercase tracking-wider bg-navy-100 text-navy-800 px-1.5 py-0.5 rounded">you</span>
                    )}
                    {a.status === "on_hold" && (
                      <span className="ml-2 text-[10px] uppercase tracking-wider bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded">on hold</span>
                    )}
                    {a.must_change_password && a.status !== "on_hold" && (
                      <span
                        className="ml-2 text-[10px] uppercase tracking-wider bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded"
                        title="Still on the password the federation set. They choose their own when they next sign in."
                      >
                        not set up
                      </span>
                    )}
                  </td>
                  <td className="hidden sm:table-cell px-4 py-2.5 text-slate-500 text-xs">
                    {a.created_at ? String(a.created_at).slice(0, 10) : "—"}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    {/* Your own account is changed from your own sign-in, not here. */}
                    {mine ? (
                      <span className="text-xs text-slate-400">—</span>
                    ) : (
                      <AccountRowActions
                        userId={a.user_id}
                        email={a.email ?? "this account"}
                        onHold={a.status === "on_hold"}
                        heldReason={a.held_reason}
                        hold={holdFederationAccount}
                        release={releaseFederationAccount}
                        resetPassword={resetFederationPassword}
                        revoke={revokeFederationAccount}
                      />
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      </ListControls>
    </div>
  );
}
