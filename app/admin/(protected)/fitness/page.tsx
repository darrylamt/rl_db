import { requireFederation } from "@/lib/auth";
import { loadFitnessBoard } from "@/lib/fitnessBoard";
import { FitnessBoard } from "@/components/fitness/FitnessBoard";
import { ListHeader } from "@/components/admin/ListHeader";
import { logAdminFitness, clearAdminFitness } from "./actions";

export const dynamic = "force-dynamic";

/** Every club's injury list in one place. */
export default async function AdminFitnessPage({ searchParams }: { searchParams?: { error?: string; note?: string } }) {
  await requireFederation();
  const board = await loadFitnessBoard(null);

  return (
    <div className="p-4 md:p-8 max-w-4xl">
      <ListHeader title="Injuries & Fitness" />
      <p className="text-sm text-slate-500 -mt-3 mb-5">
        Logged by medics, clubs and the federation. A player marked out cannot be named on a team sheet.
        Medic logins are under Medic Accounts.
      </p>
      {searchParams?.error && <div className="bg-red-50 border border-red-300 text-red-800 text-sm px-3 py-2.5 rounded mb-4">{searchParams.error}</div>}
      {searchParams?.note && <div className="bg-emerald-50 border border-emerald-300 text-emerald-900 text-sm px-3 py-2.5 rounded mb-4">{searchParams.note}</div>}
      <FitnessBoard players={board.players} open={board.open} recent={board.recent} log={logAdminFitness} clear={clearAdminFitness} showTeam teamOf={board.teamOf} />
    </div>
  );
}
