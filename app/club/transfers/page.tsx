import Link from "next/link";
import { requireClub } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { readWithOptionalColumns } from "@/lib/optionalColumns";
import { TransferMarket } from "@/components/club/TransferMarket";
import { getTransferWindow } from "@/lib/transferWindow";
import { remaining, type Contract } from "@/lib/contracts";
import { getPlayerValues } from "@/lib/playerValue";
import { LEVY_RATE, LOAN_SHARE, MIN_BALANCE, formatLX, getBalance } from "@/lib/lx";
import {
  requestPlayer,
  withdrawRequest,
  answerRequest,
  answerMoveRequest,
} from "./actions";

export const dynamic = "force-dynamic";

const WORDS: Record<string, string> = {
  with_club: "Waiting on them",
  rejected: "Turned down",
  with_player: "With the player",
  player_declined: "Player said no",
  with_federation: "With the federation",
  approved: "Done",
  declined: "Refused",
  withdrawn: "Withdrawn",
};

const TONE: Record<string, string> = {
  with_club: "bg-amber-100 text-amber-800",
  rejected: "bg-red-100 text-red-800",
  with_player: "bg-violet-100 text-violet-800",
  player_declined: "bg-red-100 text-red-800",
  with_federation: "bg-sky-100 text-sky-800",
  approved: "bg-emerald-100 text-emerald-800",
  declined: "bg-red-100 text-red-800",
  withdrawn: "bg-slate-100 text-slate-600",
};

const SELECT =
  "request_id, kind, loan_until, fee, levy, status, message, club_note, review_note, requested_at, player_interest, player:player_id(player_id, first_name, last_name, photo_url, position), from_team:from_team_id(name), to_team:to_team_id(name)";

function name(r: any) {
  const p = Array.isArray(r.player) ? r.player[0] : r.player;
  return `${p?.first_name ?? ""} ${p?.last_name ?? ""}`.trim() || "A player";
}

export default async function ClubTransfersPage({
  searchParams,
}: {
  searchParams?: { tab?: string; error?: string; note?: string };
}) {
  const { teamId } = await requireClub();
  const supabase = createAdminClient();
  const tab = searchParams?.tab ?? "market";
  const [market, balance, valuations] = await Promise.all([
    getTransferWindow(),
    getBalance(teamId),
    getPlayerValues(),
  ]);

  // What each player would cost. Passed as the plain value; the market works
  // the fee and the levy out from it, so a loan and a transfer can be priced
  // as the club switches between them without another round trip.
  const values: Record<string, number> = {};
  for (const [playerId, v] of Array.from(valuations.entries())) {
    values[playerId] = v.value;
  }

  const [
    { data: teams },
    { data: players },
    { data: sent, error },
    { data: received },
    { data: liveContracts },
    { data: moveRequests },
  ] = await Promise.all([
    supabase
      .from("teams")
      .select("team_id, name, logo_url")
      .eq("team_type", "club")
      // Retired clubs are not somewhere new things can be filed.
      .neq("is_public", false)
      .neq("team_id", teamId)
      .order("name"),
    // or(...) rather than neq: a player with no club has a null team_id,
    // and "team_id <> ours" is null for them — so neq alone quietly hides
    // every free agent.
    readWithOptionalColumns(
      "player_id, first_name, last_name, position, secondary_positions, photo_url, category, team_id, attr_strength, attr_speed, attr_iq, attr_defense, attr_ability, attr_kicking",
      ["secondary_positions"],
      (columns) =>
        supabase
          .from("players")
          .select(columns)
          .or(`team_id.is.null,team_id.neq.${teamId}`)
          .eq("playing_status", "active")
          .eq("approval_status", "approved")
          .order("last_name")
          .limit(1000),
    ),
    readWithOptionalColumns<any>(SELECT, ["fee", "levy"], (columns) =>
      supabase
        .from("transfer_requests")
        .select(columns)
        .eq("to_team_id", teamId)
        .order("requested_at", { ascending: false }),
    ),
    readWithOptionalColumns<any>(SELECT, ["fee", "levy"], (columns) =>
      supabase
        .from("transfer_requests")
        .select(columns)
        .eq("from_team_id", teamId)
        .order("requested_at", { ascending: false }),
    ),
    // What each player is tied up for. A player with two years to run is a
    // different proposition from one out of contract in a month, and the
    // list is unreadable without it.
    supabase
      .from("contracts")
      .select(
        "contract_id, player_id, team_id, starts_on, ends_on, status, terms, decline_note, offered_at, answered_at",
      )
      .eq("status", "accepted"),
    // Players of this club who have asked to leave.
    supabase
      .from("player_transfer_requests")
      .select(
        "request_id, status, reason, created_at, player:player_id(player_id, first_name, last_name, photo_url, position)",
      )
      .eq("team_id", teamId)
      .order("created_at", { ascending: false }),
  ]);

  const outgoing = (sent ?? []) as any[];
  const incoming = (received ?? []) as any[];
  const waiting = incoming.filter((r) => r.status === "with_club").length;
  const notMigrated = !!error && /transfer_requests/.test(error.message);

  // player_id -> "1 year 4 months"
  const contractLeft: Record<string, string> = {};
  const contractEnds: Record<string, string> = {};
  for (const c of (liveContracts ?? []) as any[]) {
    // A renewal sits beside the contract it follows; the later end counts.
    const left = remaining(c as Contract);
    if (left && (!contractEnds[c.player_id] || left.endsOn > contractEnds[c.player_id])) {
      contractLeft[c.player_id] = left.label;
      contractEnds[c.player_id] = left.endsOn;
    }
  }

  const asks = (moveRequests ?? []) as any[];
  const openAsks = asks.filter((r) => r.status === "pending");

  const openFor = outgoing
    .filter((r) => r.status === "with_club" || r.status === "with_federation")
    .map((r) => (Array.isArray(r.player) ? r.player[0] : r.player)?.player_id)
    .filter(Boolean);

  const Tab = ({
    id,
    label,
    count,
  }: {
    id: string;
    label: string;
    count?: number;
  }) => (
    <Link
      href={`/club/transfers?tab=${id}`}
      className={`px-3 py-2 text-sm border-b-2 -mb-px whitespace-nowrap ${
        tab === id
          ? "border-navy-900 text-navy-900 font-medium"
          : "border-transparent text-slate-500 hover:text-navy-700"
      }`}
    >
      {label}
      {!!count && count > 0 && (
        <span className="ml-1.5 bg-amber-500 text-white text-[10px] rounded-full px-1.5 py-0.5">
          {count}
        </span>
      )}
    </Link>
  );

  const Card = ({ r, mine }: { r: any; mine: boolean }) => (
    <div className="bg-white border border-slate-200 rounded-lg p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium text-navy-900 break-words">{name(r)}</p>
          <p className="text-xs text-slate-500">
            {r.kind === "loan" ? "Loan" : "Transfer"}
            {r.kind === "loan" && r.loan_until ? ` until ${r.loan_until}` : ""}
            {" · "}
            {mine
              ? `from ${r.from_team?.name ?? "no club — free agent"}`
              : `to ${r.to_team?.name ?? "them"}`}
          </p>
          {r.message && (
            <p className="text-xs text-slate-600 mt-1.5 italic">
              “{r.message}”
            </p>
          )}
          {r.club_note && (
            <p className="text-xs text-slate-600 mt-1">
              Their reply: {r.club_note}
            </p>
          )}
          {r.player_interest && ["with_club", "with_player"].includes(r.status) && (
            <p className={`text-xs mt-1 font-medium ${r.player_interest === "interested" ? "text-emerald-700" : "text-red-700"}`}>
              The player says they are {r.player_interest === "interested" ? "interested" : "not interested"}.
            </p>
          )}
          {r.review_note && (
            <p className="text-xs text-red-700 mt-1">
              Federation: {r.review_note}
            </p>
          )}
          {typeof r.fee === "number" && r.fee > 0 && (
            <p className="text-xs mt-1.5 text-slate-600">
              {mine ? "You pay" : "You receive"}{" "}
              <span className="font-display tabular-nums text-navy-900">
                {formatLX(mine ? r.fee + (r.levy ?? 0) : r.fee)}
              </span>
              {mine && (r.levy ?? 0) > 0 && (
                <span className="text-slate-400">
                  {" "}
                  — {formatLX(r.fee)} to them, {formatLX(r.levy)} levy
                </span>
              )}
              {r.status !== "approved" && (
                <span className="text-slate-400"> · on sign-off</span>
              )}
              {r.status === "approved" && (
                <Link href={`/print/transfer/${r.request_id}`} className="ml-2 text-navy-700 hover:underline">
                  Print transfer sheet
                </Link>
              )}
            </p>
          )}
        </div>
        <span
          className={`text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded shrink-0 ${
            TONE[r.status] ?? TONE.withdrawn
          }`}
        >
          {WORDS[r.status] ?? r.status}
        </span>
      </div>

      {mine && r.status === "with_club" && (
        <form
          action={withdrawRequest.bind(null, r.request_id)}
          className="mt-3 flex justify-end"
        >
          <button className="text-xs px-3 py-1.5 rounded border border-slate-300 text-slate-700 hover:bg-slate-50">
            Withdraw
          </button>
        </form>
      )}

      {!mine && r.status === "with_club" && (
        <div className="mt-3 grid gap-2">
          <input
            form={`answer-${r.request_id}`}
            name="note"
            placeholder="A note back — optional"
            className="px-2 py-1.5 rounded border border-slate-300 text-xs"
          />
          <div className="flex gap-2 justify-end">
            <form
              id={`reject-${r.request_id}`}
              action={answerRequest.bind(null, r.request_id, false)}
            >
              <button className="text-xs px-3 py-1.5 rounded border border-red-300 text-red-700 hover:bg-red-50">
                Turn down
              </button>
            </form>
            <form
              id={`answer-${r.request_id}`}
              action={answerRequest.bind(null, r.request_id, true)}
            >
              <button className="text-xs font-medium px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white">
                Agree to it
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div>
      <div className="mb-4">
        <h1 className="font-display text-2xl font-bold text-navy-900">
          Transfers
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Ask another club about a player. They answer, and the federation signs
          off anything they agree to — nobody moves before that.
        </p>
        <p className="text-xs mt-1.5">
          <span
            className={`inline-block w-2 h-2 rounded-full mr-1.5 align-middle ${
              market.open ? "bg-emerald-500" : "bg-red-500"
            }`}
          />
          <span className={market.open ? "text-emerald-800" : "text-red-800"}>
            {market.open ? "Market open" : "Market closed"}
          </span>
          {market.reason && (
            <span className="text-slate-500"> — {market.reason}</span>
          )}
        </p>
      </div>

      {/* What you have to spend. Sits above the market rather than inside a
          tab, because it is the thing that decides what is worth looking at. */}
      {balance !== null && (
        <div
          className={`rounded-lg p-4 mb-4 flex flex-wrap items-center justify-between gap-3 ${
            balance < 0
              ? "bg-red-50 border border-red-300"
              : "bg-navy-900 text-white"
          }`}
        >
          <div>
            <p
              className={`text-xs uppercase tracking-wider ${
                balance < 0 ? "text-red-700" : "text-white/60"
              }`}
            >
              Your budget
            </p>
            <p
              className={`font-display text-3xl font-bold tabular-nums ${
                balance < 0 ? "text-red-800" : ""
              }`}
            >
              {formatLX(balance)}
            </p>
          </div>
          <p
            className={`text-xs max-w-xs ${
              balance < 0 ? "text-red-800" : "text-white/60"
            }`}
          >
            {balance < 0
              ? "You are overdrawn. It comes out of next season's budget, and the federation can see it."
              : `You can spend up to ${formatLX(Math.max(0, balance - MIN_BALANCE))}: every club keeps at least ${formatLX(MIN_BALANCE)}. Every fee carries a ${Math.round(LEVY_RATE * 100)}% levy to the federation on top. A loan costs ${Math.round(LOAN_SHARE * 100)}% of the player's value. Only men's players can be transferred for now.`}
          </p>
        </div>
      )}

      {searchParams?.error && (
        <div className="bg-red-50 border border-red-300 text-red-800 text-sm px-3 py-2.5 rounded mb-4">
          {searchParams.error}
        </div>
      )}
      {searchParams?.note && (
        <div className="bg-emerald-50 border border-emerald-300 text-emerald-900 text-sm px-3 py-2.5 rounded mb-4">
          {searchParams.note}
        </div>
      )}

      {notMigrated ? (
        <div className="bg-amber-50 border border-amber-300 text-amber-900 text-sm px-3 py-2.5 rounded">
          Run <code className="font-mono">supabase/archive/transfer_requests.sql</code>{" "}
          to turn this on.
        </div>
      ) : (
        <>
          <div className="flex gap-1 border-b border-slate-200 mb-4 overflow-x-auto">
            <Tab id="market" label="Find a player" />
            <Tab id="received" label="Asked of you" count={waiting} />
            <Tab id="sent" label="Your enquiries" />
            <Tab id="requests" label="Asked to leave" count={openAsks.length} />
          </div>

          {tab === "market" && !market.open && (
            <div className="bg-white border border-slate-200 rounded-lg p-8 text-center">
              <p className="font-display text-lg text-navy-900">
                The transfer market is closed
              </p>
              <p className="text-sm text-slate-500 mt-1.5 max-w-md mx-auto">
                {market.reason}
              </p>
              <p className="text-xs text-slate-400 mt-3">
                Requests already made can still be answered while it is shut.
              </p>
            </div>
          )}

          {tab === "market" && market.open && (
            <TransferMarket
              teams={(teams ?? []) as any}
              players={(players ?? []) as any}
              openFor={openFor}
              contractLeft={contractLeft}
              values={values}
              balance={balance}
              levyRate={LEVY_RATE}
              loanShare={LOAN_SHARE}
              request={requestPlayer}
            />
          )}

          {tab === "received" && (
            <div className="grid gap-3">
              {incoming.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-slate-500 text-sm">
                  No club has asked about your players.
                </div>
              ) : (
                incoming.map((r) => (
                  <Card key={r.request_id} r={r} mine={false} />
                ))
              )}
            </div>
          )}

          {tab === "requests" && (
            <div className="grid gap-3">
              {asks.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-slate-500 text-sm">
                  None of your players has asked for a move.
                </div>
              ) : (
                asks.map((r) => {
                  const pl = Array.isArray(r.player) ? r.player[0] : r.player;
                  const who =
                    `${pl?.first_name ?? ""} ${pl?.last_name ?? ""}`.trim() ||
                    "A player";
                  return (
                    <div
                      key={r.request_id}
                      className="bg-white border border-slate-200 rounded-lg p-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-medium text-navy-900 break-words">
                            {who}
                          </p>
                          <p className="text-xs text-slate-500">
                            asked on {String(r.created_at).slice(0, 10)}
                            {pl?.position ? ` · ${pl.position}` : ""}
                          </p>
                          {r.reason && (
                            <p className="text-sm text-slate-600 mt-1.5 italic break-words">
                              “{r.reason}”
                            </p>
                          )}
                        </div>
                        <span
                          className={`text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded shrink-0 ${
                            r.status === "pending"
                              ? "bg-amber-100 text-amber-800"
                              : r.status === "accepted"
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {r.status === "pending"
                            ? "Waiting on you"
                            : r.status === "accepted"
                              ? "You agreed"
                              : r.status === "rejected"
                                ? "You said no"
                                : "Withdrawn"}
                        </span>
                      </div>

                      {r.status === "pending" && (
                        <div className="mt-3 grid gap-2">
                          <input
                            form={`ask-yes-${r.request_id}`}
                            name="note"
                            placeholder="A word back — optional"
                            className="px-2 py-1.5 rounded border border-slate-300 text-xs"
                          />
                          <div className="flex gap-2 justify-end">
                            <form
                              action={answerMoveRequest.bind(
                                null,
                                r.request_id,
                                false,
                              )}
                            >
                              <button className="text-xs px-3 py-1.5 rounded border border-red-300 text-red-700 hover:bg-red-50">
                                Turn it down
                              </button>
                            </form>
                            <form
                              id={`ask-yes-${r.request_id}`}
                              action={answerMoveRequest.bind(
                                null,
                                r.request_id,
                                true,
                              )}
                            >
                              <button className="text-xs font-medium px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white">
                                Willing to listen
                              </button>
                            </form>
                          </div>
                          <p className="text-[11px] text-slate-500">
                            Agreeing does not move them. It says you will listen
                            to offers — a club still has to ask, and the player
                            and the federation still have to agree.
                          </p>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {tab === "sent" && (
            <div className="grid gap-3">
              {outgoing.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-slate-500 text-sm">
                  You have not asked about anybody yet.
                </div>
              ) : (
                outgoing.map((r) => (
                  <Card key={r.request_id} r={r} mine={true} />
                ))
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
