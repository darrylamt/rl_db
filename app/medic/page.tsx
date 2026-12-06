import { requireMedic } from "@/lib/auth";
import { loadFitnessBoard } from "@/lib/fitnessBoard";
import { FitnessBoard } from "@/components/fitness/FitnessBoard";
import { logMedicFitness, clearMedicFitness } from "./actions";

export const dynamic = "force-dynamic";

export default async function MedicHome({ searchParams }: { searchParams?: { error?: string; note?: string } }) {
  const { teamId } = await requireMedic();
  const board = await loadFitnessBoard(teamId);

  return (
    <div>
      <h1 className="font-display text-2xl font-bold text-navy-900">Player fitness</h1>
      <p className="text-sm text-slate-500 mt-0.5 mb-5">
        What you log here is seen by {teamId ? "the club" : "each club"} and the federation. A player marked
        <strong> out</strong> cannot be named on a team sheet until you clear them.
      </p>
      {searchParams?.error && <div className="bg-red-50 border border-red-300 text-red-800 text-sm px-3 py-2.5 rounded mb-4">{searchParams.error}</div>}
      {searchParams?.note && <div className="bg-emerald-50 border border-emerald-300 text-emerald-900 text-sm px-3 py-2.5 rounded mb-4">{searchParams.note}</div>}
      <FitnessBoard
        players={board.players}
        open={board.open}
        recent={board.recent}
        log={logMedicFitness}
        clear={clearMedicFitness}
        showTeam={!teamId}
        teamOf={board.teamOf}
      />
    </div>
  );
}
