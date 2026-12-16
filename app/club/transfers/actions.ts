"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/server";
import { requireClub, getAppUser } from "@/lib/auth";
import { emailTransferEvent } from "@/lib/email/events";
import { getTransferWindow } from "@/lib/transferWindow";
import { writeWithOptionalColumns } from "@/lib/optionalColumns";
import { getPlayerValue } from "@/lib/playerValue";
import { MIN_BALANCE, OPEN_REQUEST, formatLX, getBalance, isTradingGrade, priceFor } from "@/lib/lx";
import { effectiveGrade } from "@/lib/grades";

type Outcome = { error: string } | { note: string };

const PAGE = "/club/transfers";

function describe(message: string) {
  if (/transfer_requests/.test(message) && /does not exist|relation/i.test(message)) {
    return "Transfers need supabase/archive/transfer_requests.sql to be run first.";
  }
  if (/one_open_request_per_club_per_player/.test(message)) {
    return "You already have an open request for that player.";
  }
  if (/a_loan_needs_an_end_date/.test(message)) {
    return "A loan needs a date to run until.";
  }
  return message;
}

function back(outcome: Outcome, tab?: string) {
  const params = new URLSearchParams(outcome as any);
  if (tab) params.set("tab", tab);
  redirect(`${PAGE}?${params}`);
}

/**
 * Asks another club for one of their players.
 *
 * The player's current club is read here rather than taken from the form:
 * a posted team id is the caller's claim, and it decides who gets to answer
 * the request.
 */
export async function requestPlayer(fd: FormData) {
  const { teamId } = await requireClub();
  const user = await getAppUser();
  const supabase = createAdminClient();

  const playerId = ((fd.get("player_id") as string) ?? "").trim();
  const kind = ((fd.get("kind") as string) ?? "transfer").trim();
  const loanUntil = ((fd.get("loan_until") as string) ?? "").trim() || null;
  const message = ((fd.get("message") as string) ?? "").trim() || null;

  let outcome: Outcome;
  try {
    // Checked here rather than only in the page. Hiding the button stops the
    // honest route in; this stops the rest.
    const market = await getTransferWindow();
    if (!market.open) {
      throw new Error(`The transfer market is closed. ${market.reason}`);
    }

    if (!playerId) throw new Error("Pick a player.");
    if (kind !== "transfer" && kind !== "loan") throw new Error("Unknown request.");
    if (kind === "loan" && !loanUntil) throw new Error("A loan needs a date to run until.");

    const { data: player } = await supabase
      .from("players")
      .select("player_id, first_name, last_name, team_id, category, gender, team:team_id(name)")
      .eq("player_id", playerId)
      .maybeSingle();

    if (!player) throw new Error("That player no longer exists.");
    // Only men's players are bought and sold for now.
    if (!isTradingGrade(effectiveGrade((player as any).category, (player as any).gender))) {
      throw new Error("Transfers are for men's players only at the moment. Women's and youth transfers are not open yet.");
    }
    if ((player as any).team_id === teamId) {
      throw new Error("That player is already yours.");
    }

    // Nobody holds a free agent, so there is no club to agree to it. The
    // request goes straight to the federation, which is the step that would
    // have followed anyway.
    const fromTeam = (player as any).team_id ?? null;
    const free = !fromTeam;

    // The price is settled here, at the moment of asking, and carried on the
    // request. Values move as records are corrected, and a fee that changed
    // between the enquiry and the signature would be unworkable. A free agent
    // costs nothing — there is no club losing him to compensate.
    let fee = 0;
    let levy = 0;
    if (!free) {
      const valuation = await getPlayerValue(playerId);
      if (valuation) {
        ({ fee, levy } = priceFor(valuation.value, kind as "transfer" | "loan"));
      }
    }

    // A club must keep MIN_BALANCE after everything it has already asked for.
    if (fee + levy > 0) {
      const balance = await getBalance(teamId);
      if (balance !== null) {
        const { data: open } = await supabase
          .from("transfer_requests")
          .select("fee, levy")
          .eq("to_team_id", teamId)
          .in("status", OPEN_REQUEST);
        const committed = ((open ?? []) as any[]).reduce((s, r) => s + (r.fee ?? 0) + (r.levy ?? 0), 0);
        const spendable = balance - committed - MIN_BALANCE;
        if (fee + levy > spendable) {
          throw new Error(
            `This costs ${formatLX(fee + levy)} but you can spend ${formatLX(Math.max(0, spendable))}: every club must keep ${formatLX(MIN_BALANCE)}` +
              (committed ? `, and ${formatLX(committed)} is already set aside for your open requests.` : ".")
          );
        }
      }
    }

    const { error } = await writeWithOptionalColumns(
      {
        player_id: playerId,
        from_team_id: fromTeam,
        to_team_id: teamId,
        kind,
        loan_until: kind === "loan" ? loanUntil : null,
        message,
        requested_by: user?.userId ?? null,
        // Nobody holds a free agent, so there is no club to agree — but the
        // player still has to want to come.
        status: free ? "with_player" : "with_club",
        club_answered_at: free ? new Date().toISOString() : null,
        club_note: free ? "No club to answer — the player is a free agent." : null,
        fee,
        levy,
      },
      ["fee", "levy"],
      (values) => supabase.from("transfer_requests").insert(values),
    );
    if (error) throw new Error(describe(error.message));

    const { data: made } = await supabase
      .from("transfer_requests")
      .select("request_id")
      .eq("player_id", playerId)
      .eq("to_team_id", teamId)
      .order("requested_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (made) await emailTransferEvent((made as any).request_id, "requested");

    const name = `${(player as any).first_name ?? ""} ${(player as any).last_name ?? ""}`.trim();

    let money = "";
    if (fee + levy > 0) {
      money = ` It will cost ${formatLX(fee + levy)} — ${formatLX(fee)} to them and ${formatLX(levy)} to the federation.`;
    }

    outcome = {
      note:
        (free
          ? `${name} has no club, so it goes straight to them to accept.`
          : `Asked ${(player as any).team?.name ?? "their club"} about ${name}. They answer next.`) +
        money,
    };
  } catch (e: any) {
    outcome = { error: describe(e.message ?? String(e)) };
  }

  revalidatePath(PAGE);
  back(outcome, "sent");
}

/** Takes back a request the other club has not answered. */
export async function withdrawRequest(requestId: string) {
  const { teamId } = await requireClub();
  const supabase = createAdminClient();

  const { data: req } = await supabase
    .from("transfer_requests")
    .select("request_id, to_team_id, status")
    .eq("request_id", requestId)
    .maybeSingle();

  let outcome: Outcome;
  if (!req || (req as any).to_team_id !== teamId) {
    outcome = { error: "That is not your request." };
  } else if ((req as any).status !== "with_club") {
    outcome = { error: "It has already been answered." };
  } else {
    const { error } = await supabase
      .from("transfer_requests")
      .update({ status: "withdrawn" })
      .eq("request_id", requestId);
    outcome = error ? { error: describe(error.message) } : { note: "Request withdrawn." };
  }

  revalidatePath(PAGE);
  back(outcome, "sent");
}

/**
 * The club holding the player answers.
 *
 * Accepting does not move anybody. It sends the request on to the federation,
 * which is the only place a registration actually changes.
 */
export async function answerRequest(
  requestId: string,
  accept: boolean,
  fd: FormData
) {
  const { teamId } = await requireClub();
  const user = await getAppUser();
  const supabase = createAdminClient();
  const note = ((fd.get("note") as string) ?? "").trim() || null;

  const { data: req } = await supabase
    .from("transfer_requests")
    .select("request_id, from_team_id, status, player:player_id(first_name, last_name)")
    .eq("request_id", requestId)
    .maybeSingle();

  let outcome: Outcome;
  if (!req || (req as any).from_team_id !== teamId) {
    outcome = { error: "That request is not about one of your players." };
  } else if ((req as any).status !== "with_club") {
    outcome = { error: "That request has already been answered." };
  } else {
    const p = (req as any).player;
    const player = Array.isArray(p) ? p[0] : p;
    const name = `${player?.first_name ?? ""} ${player?.last_name ?? ""}`.trim() || "the player";

    const { error } = await supabase
      .from("transfer_requests")
      .update({
        // Agreeing hands it to the player, not to the federation. Two clubs
        // settling a move between them is not a transfer until the person
        // being moved has said yes.
        status: accept ? "with_player" : "rejected",
        club_answered_by: user?.userId ?? null,
        club_answered_at: new Date().toISOString(),
        club_note: note,
      })
      .eq("request_id", requestId);

    if (!error) await emailTransferEvent(requestId, accept ? "club_agreed" : "club_refused");
    outcome = error
      ? { error: describe(error.message) }
      : {
          note: accept
            ? `Agreed. It is ${name}'s decision now, and then the federation's.`
            : `Turned down the approach for ${name}.`,
        };
  }

  revalidatePath(PAGE);
  back(outcome, "received");
}

/**
 * Answers a player who has asked to leave.
 *
 * Agreeing does not move them anywhere — it says the club will listen to
 * offers, which is what a transfer request means. The move itself still
 * needs a club to ask, this club to agree, the player to agree and the
 * federation to sign it off.
 */
export async function answerMoveRequest(
  requestId: string,
  accept: boolean,
  fd: FormData
) {
  const { teamId } = await requireClub();
  const supabase = createAdminClient();
  const note = ((fd.get("note") as string) ?? "").trim() || null;

  const { data: r } = await supabase
    .from("player_transfer_requests")
    .select("request_id, team_id, status, player:player_id(first_name, last_name)")
    .eq("request_id", requestId)
    .maybeSingle();

  let outcome: Outcome;
  if (!r || (r as any).team_id !== teamId) {
    outcome = { error: "That request is not about one of your players." };
  } else if ((r as any).status !== "pending") {
    outcome = { error: "You have already answered that one." };
  } else {
    const p = (r as any).player;
    const person = Array.isArray(p) ? p[0] : p;
    const name = `${person?.first_name ?? ""} ${person?.last_name ?? ""}`.trim() || "The player";

    const { error } = await supabase
      .from("player_transfer_requests")
      .update({
        status: accept ? "accepted" : "rejected",
        club_note: note,
        answered_at: new Date().toISOString(),
      })
      .eq("request_id", requestId);

    outcome = error
      ? { error: describe(error.message) }
      : {
          note: accept
            ? `You have told ${name} you will listen to offers.`
            : `You have turned down ${name}'s request.`,
        };
  }

  revalidatePath(PAGE);
  revalidatePath("/player/transfers");
  back(outcome, "requests");
}
