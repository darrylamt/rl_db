import { requireClub } from "@/lib/auth";
import { loadFitnessBoard } from "@/lib/fitnessBoard";
import { FitnessBoard } from "@/components/fitness/FitnessBoard";
import { logClubFitness, clearClubFitness } from "./actions";

export const dynamic = "force-dynamic";

/** The club's injury list. A medic logs these; a club without one can too. */
export default async function ClubFitnessPage({ searchParams }: { searchParams?: { error?: string; note?: string } }) {
  const { teamId } = await requireClub();
  const board = await loadFitnessBoard(teamId);

  return (
    <div>
      <h1 className="font-display text-2xl font-bold text-navy-900">Injuries &amp; fitness</h1>
      <p className="text-sm text-slate-500 mt-0.5 mb-5">
        Players marked <strong>out</strong> cannot be named on a team sheet; <strong>doubtful</strong> players are flagged.
        Your medic and the federation see the same list.
      </p>
      {searchParams?.error && <div className="bg-red-50 border border-red-300 text-red-800 text-sm px-3 py-2.5 rounded mb-4">{searchParams.error}</div>}
      {searchParams?.note && <div className="bg-emerald-50 border border-emerald-300 text-emerald-900 text-sm px-3 py-2.5 rounded mb-4">{searchParams.note}</div>}
      <FitnessBoard players={board.players} open={board.open} recent={board.recent} log={logClubFitness} clear={clearClubFitness} />
    </div>
  );
}
