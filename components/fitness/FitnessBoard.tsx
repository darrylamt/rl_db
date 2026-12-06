import { INJURY_TYPES, BODY_PARTS, type FitnessEntry } from "@/lib/fitness";

type PlayerOption = { player_id: string; name: string; team?: string | null };

const day = (d: string | null) =>
  d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—";

/**
 * The fitness list and the form to add to it. Shared by the medic portal,
 * the club portal and the admin; each passes its own actions, which check
 * who may act on which players.
 */
export function FitnessBoard({
  players,
  open,
  recent,
  log,
  clear,
  showTeam = false,
  teamOf,
  canLog = true,
}: {
  players: PlayerOption[];
  open: (FitnessEntry & { player_name: string })[];
  recent?: (FitnessEntry & { player_name: string; cleared_note?: string | null })[];
  log?: (fd: FormData) => Promise<void>;
  clear?: (fitnessId: string, fd: FormData) => Promise<void>;
  showTeam?: boolean;
  teamOf?: Record<string, string>;
  canLog?: boolean;
}) {
  const today = new Date().toISOString().slice(0, 10);
  const out = open.filter((e) => e.status === "out");
  const doubtful = open.filter((e) => e.status === "doubtful");

  return (
    <div className="grid gap-6">
      {canLog && log && (
        <details className="bg-white border border-slate-200 rounded-lg group" open={open.length === 0}>
          <summary className="px-4 py-3 cursor-pointer font-medium text-navy-900 list-none flex items-center justify-between">
            Log an injury or fitness concern
            <span className="text-slate-400 group-open:rotate-45 transition text-xl leading-none">+</span>
          </summary>
          <form action={log} className="px-4 pb-4 grid gap-3 sm:grid-cols-2">
            <label className="text-sm sm:col-span-2">
              <span className="block text-xs uppercase tracking-wider text-slate-500 mb-1">Player</span>
              <select name="player_id" required defaultValue="" className="w-full px-3 py-2 rounded border border-slate-300 text-sm">
                <option value="" disabled>— choose —</option>
                {players.map((p) => (
                  <option key={p.player_id} value={p.player_id}>
                    {p.name}{showTeam && p.team ? ` · ${p.team}` : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              <span className="block text-xs uppercase tracking-wider text-slate-500 mb-1">Status</span>
              <select name="status" required defaultValue="out" className="w-full px-3 py-2 rounded border border-slate-300 text-sm">
                <option value="out">Out — cannot be named</option>
                <option value="doubtful">Doubtful — check before the match</option>
              </select>
            </label>
            <label className="text-sm">
              <span className="block text-xs uppercase tracking-wider text-slate-500 mb-1">Severity</span>
              <select name="severity" defaultValue="" className="w-full px-3 py-2 rounded border border-slate-300 text-sm">
                <option value="">—</option>
                <option value="minor">Minor</option>
                <option value="moderate">Moderate</option>
                <option value="severe">Severe</option>
              </select>
            </label>
            <label className="text-sm">
              <span className="block text-xs uppercase tracking-wider text-slate-500 mb-1">Injury or problem</span>
              <select name="injury_type" required defaultValue="" className="w-full px-3 py-2 rounded border border-slate-300 text-sm">
                <option value="" disabled>— choose —</option>
                {INJURY_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </label>
            <label className="text-sm">
              <span className="block text-xs uppercase tracking-wider text-slate-500 mb-1">If other, what</span>
              <input name="injury_other" className="w-full px-3 py-2 rounded border border-slate-300 text-sm" />
            </label>
            <label className="text-sm">
              <span className="block text-xs uppercase tracking-wider text-slate-500 mb-1">Body part</span>
              <select name="body_part" defaultValue="" className="w-full px-3 py-2 rounded border border-slate-300 text-sm">
                <option value="">—</option>
                {BODY_PARTS.map((b) => <option key={b} value={b}>{b}</option>)}
              </select>
            </label>
            <label className="text-sm">
              <span className="block text-xs uppercase tracking-wider text-slate-500 mb-1">When it happened</span>
              <input type="date" name="occurred_on" max={today} defaultValue={today} className="w-full px-3 py-2 rounded border border-slate-300 text-sm" />
            </label>
            <label className="text-sm">
              <span className="block text-xs uppercase tracking-wider text-slate-500 mb-1">Expected back</span>
              <input type="date" name="expected_return" className="w-full px-3 py-2 rounded border border-slate-300 text-sm" />
            </label>
            <label className="text-sm sm:col-span-2">
              <span className="block text-xs uppercase tracking-wider text-slate-500 mb-1">Notes (treatment, restrictions)</span>
              <textarea name="notes" rows={2} className="w-full px-3 py-2 rounded border border-slate-300 text-sm" />
            </label>
            <button className="bg-navy-900 hover:bg-navy-800 text-white text-sm font-medium px-4 py-2 rounded sm:w-fit">
              Save
            </button>
          </form>
        </details>
      )}

      {[{ label: "Out", rows: out, tone: "bg-red-100 text-red-800" }, { label: "Doubtful", rows: doubtful, tone: "bg-amber-100 text-amber-800" }].map((g) => (
        <section key={g.label}>
          <h2 className="font-display text-lg text-navy-900 mb-2">
            {g.label} <span className="text-slate-400 text-sm font-normal">{g.rows.length}</span>
          </h2>
          {g.rows.length === 0 ? (
            <p className="text-sm text-slate-500 bg-white border border-slate-200 rounded-lg px-4 py-3">Nobody.</p>
          ) : (
            <ul className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
              {g.rows.map((e) => (
                <li key={e.fitness_id} className="px-4 py-3 grid gap-2 sm:grid-cols-[1fr_auto] sm:items-center">
                  <div className="min-w-0">
                    <p className="font-medium text-navy-900">
                      {e.player_name}
                      {showTeam && teamOf?.[e.team_id ?? ""] && (
                        <span className="text-slate-500 font-normal"> · {teamOf[e.team_id ?? ""]}</span>
                      )}
                      <span className={`ml-2 text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded ${g.tone}`}>{e.status}</span>
                    </p>
                    <p className="text-sm text-slate-700">
                      {e.injury_type}
                      {e.body_part ? ` · ${e.body_part}` : ""}
                      {e.severity ? ` · ${e.severity}` : ""}
                    </p>
                    <p className="text-xs text-slate-500">
                      Since {day(e.occurred_on ?? e.logged_at)} · expected back {day(e.expected_return)}
                      {e.logged_role ? ` · logged by ${e.logged_role === "medic" ? "medic" : e.logged_role === "club" ? "club" : "federation"}` : ""}
                    </p>
                    {e.notes && <p className="text-xs text-slate-600 mt-0.5">{e.notes}</p>}
                  </div>
                  {clear && (
                    <form action={clear.bind(null, e.fitness_id)} className="flex gap-1.5 items-center">
                      <input name="cleared_note" placeholder="note (optional)" className="text-xs px-2 py-1 rounded border border-slate-300 w-36" />
                      <button className="text-xs font-medium px-2.5 py-1 rounded bg-emerald-700 hover:bg-emerald-800 text-white whitespace-nowrap">
                        Cleared to play
                      </button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}

      {recent && recent.length > 0 && (
        <section>
          <h2 className="font-display text-lg text-navy-900 mb-2">Recently cleared</h2>
          <ul className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 text-sm">
            {recent.map((e) => (
              <li key={e.fitness_id} className="px-4 py-2.5 flex flex-wrap gap-x-2">
                <span className="font-medium text-navy-900">{e.player_name}</span>
                <span className="text-slate-600">{e.injury_type}</span>
                <span className="text-slate-400">cleared {day(e.cleared_at)}</span>
                {e.cleared_note && <span className="text-slate-500">— {e.cleared_note}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
