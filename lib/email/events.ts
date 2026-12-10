import { createAdminClient } from "@/lib/supabase/server";
import { sendToEach, describeSends, siteOrigin } from "./send";
import {
  accountInbox,
  clubInbox,
  clubName,
  federationInbox,
  playerInbox,
  type Db,
} from "./recipients";
import * as T from "./templates";

/**
 * What happened, and who hears about it.
 *
 * One function per moment, called by the action that made it happen once the
 * change is saved and before it redirects. None of them throws: whatever goes
 * wrong is written to email_log and the action carries on as if email did
 * not exist.
 */

async function safely<R>(what: string, fn: () => Promise<R>, fallback: R): Promise<R> {
  try {
    return await fn();
  } catch (e) {
    console.error(`[email] ${what}:`, e);
    return fallback;
  }
}

const one = (v: any) => (Array.isArray(v) ? v[0] ?? null : v ?? null);
const fullName = (p: any) => `${p?.first_name ?? ""} ${p?.last_name ?? ""}`.trim();

// ---------------------------------------------------------------- accounts

/**
 * The sign-in details for a login the federation has just made or reset.
 * Returns a sentence for the admin's confirmation line (with a leading space).
 */
export async function emailAccountDetails(userId: string, password: string, kind: "created" | "reset"): Promise<string> {
  return safely(
    "account details",
    async () => {
      const db = createAdminClient();
      const a = await accountInbox(db, userId);
      if (!a) return "";
      const signInUrl = `${siteOrigin()}/login`;
      const content =
        kind === "created"
          ? T.accountReady({ role: a.role, firstName: a.firstName, club: a.club, loginEmail: a.loginEmail, password, signInUrl, forwarded: a.forwarded })
          : T.passwordResetByFederation({ loginEmail: a.loginEmail, password, signInUrl });
      const template = kind === "reset" ? "password_reset_by_federation" : a.role === "player" ? "account_ready_player" : "account_ready";
      const results = await sendToEach(a.to, template, content);
      return describeSends(
        results,
        a.role === "player"
          ? "The player has no email on record, so nothing was emailed."
          : a.role === "club"
            ? "Neither the login nor the club's contact is a real inbox, so nothing was emailed."
            : "The sign-in address is not a real inbox, so nothing was emailed."
      );
    },
    ""
  );
}

/** Tells the person behind an account that its password changed. */
export async function emailPasswordChanged(userId: string): Promise<void> {
  await safely(
    "password changed",
    async () => {
      const db = createAdminClient();
      const a = await accountInbox(db, userId);
      if (!a?.to.length) return;
      const when = new Date().toLocaleString("en-GB", {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Africa/Accra",
      });
      await sendToEach(a.to, "password_changed", T.passwordChanged({ loginEmail: a.loginEmail, when, resetUrl: `${siteOrigin()}/reset-password` }));
    },
    undefined
  );
}

// ------------------------------------------------------------- team sheets

async function fixtureMatch(db: Db, fixtureId: string): Promise<T.Match | null> {
  const { data } = await db
    .from("fixtures")
    .select("scheduled_date, home:home_team_id(name), away:away_team_id(name), competition:competition_id(name)")
    .eq("fixture_id", fixtureId)
    .maybeSingle();
  if (!data) return null;
  const f = data as any;
  return {
    home: one(f.home)?.name ?? "Home",
    away: one(f.away)?.name ?? "Away",
    date: f.scheduled_date ?? null,
    competition: one(f.competition)?.name ?? null,
  };
}

/** The federation approved a side, or sent it back. To the club. */
export async function emailTeamSheetDecision(sheetId: string): Promise<void> {
  await safely(
    "team sheet decision",
    async () => {
      const db = createAdminClient();
      const { data } = await db
        .from("team_sheets")
        .select("fixture_id, team_id, status, review_note")
        .eq("sheet_id", sheetId)
        .maybeSingle();
      const s = data as any;
      if (!s || (s.status !== "approved" && s.status !== "declined")) return;
      const [club, match] = await Promise.all([clubInbox(db, s.team_id), fixtureMatch(db, s.fixture_id)]);
      if (!club?.to.length || !match) return;
      const o = siteOrigin();
      if (s.status === "approved") {
        await sendToEach(club.to, "team_sheet_approved", T.teamSheetApproved({ club: club.name, match, url: `${o}/print/team-sheet/${s.fixture_id}` }));
      } else {
        await sendToEach(
          club.to,
          "team_sheet_sent_back",
          T.teamSheetSentBack({ club: club.name, match, why: s.review_note, url: `${o}/club/team-sheets/${s.fixture_id}` })
        );
      }
    },
    undefined
  );
}

/** A club submitted its side. To the federation. */
export async function emailTeamSheetSubmitted(fixtureId: string, teamId: string): Promise<void> {
  await safely(
    "team sheet submitted",
    async () => {
      const db = createAdminClient();
      const [to, club, match] = await Promise.all([federationInbox(db), clubName(db, teamId), fixtureMatch(db, fixtureId)]);
      if (!to.length || !match) return;
      await sendToEach(
        to,
        "federation_to_review:team_sheet",
        T.federationToReview({ kind: "team_sheet", club, match, url: `${siteOrigin()}/admin/team-sheets` })
      );
    },
    undefined
  );
}

// ----------------------------------------------------------- registrations

/** The federation approved or declined a player a club registered. To the club. */
export async function emailRegistrationDecision(playerId: string): Promise<void> {
  await safely(
    "registration decision",
    async () => {
      const db = createAdminClient();
      const { data } = await db
        .from("players")
        .select("first_name, last_name, team_id, submitted_by, approval_status, review_note")
        .eq("player_id", playerId)
        .maybeSingle();
      const p = data as any;
      if (!p || (p.approval_status !== "approved" && p.approval_status !== "declined")) return;
      // Declining takes the player off the club, so the club is found
      // through whoever submitted them.
      let teamId = p.team_id ?? null;
      if (!teamId && p.submitted_by) {
        const { data: u } = await db.from("app_users").select("team_id").eq("user_id", p.submitted_by).maybeSingle();
        teamId = (u as any)?.team_id ?? null;
      }
      const club = await clubInbox(db, teamId);
      if (!club?.to.length) return;
      const player = fullName(p) || "A player";
      const url = `${siteOrigin()}/club/players`;
      if (p.approval_status === "approved") {
        await sendToEach(club.to, "registration_approved", T.registrationApproved({ club: club.name, player, url }));
      } else {
        await sendToEach(club.to, "registration_declined", T.registrationDeclined({ club: club.name, player, why: p.review_note, url }));
      }
    },
    undefined
  );
}

/**
 * A club registered a player. To the federation, at most once every two
 * hours per inbox: a club entering a squad registers twenty at once.
 */
export async function emailRegistrationSubmitted(teamId: string, player: string): Promise<void> {
  await safely(
    "registration submitted",
    async () => {
      const db = createAdminClient();
      const [to, club, waiting] = await Promise.all([
        federationInbox(db),
        clubName(db, teamId),
        db.from("players").select("player_id", { count: "exact", head: true }).eq("approval_status", "pending"),
      ]);
      if (!to.length) return;
      await sendToEach(
        to,
        "federation_to_review:registrations",
        T.federationToReview({ kind: "registrations", club, player, waiting: waiting.count || 1, url: `${siteOrigin()}/admin/player-approvals` }),
        { throttleMinutes: 120 }
      );
    },
    undefined
  );
}

// ---------------------------------------------------------------- contracts

/**
 * offered / revised: the club made an offer, or answered a counter with new terms. To the player.
 * signed: the club agreed to the player's counter. To the player.
 * accepted / declined / countered: the player answered. To the club.
 */
export type ContractMoment = "offered" | "revised" | "signed" | "accepted" | "declined" | "countered";

const CONTRACT_STATUS: Record<ContractMoment, string> = {
  offered: "offered",
  revised: "offered",
  signed: "accepted",
  accepted: "accepted",
  declined: "declined",
  countered: "countered",
};

export async function emailContractEvent(contractId: string, moment: ContractMoment): Promise<void> {
  await safely(
    "contract",
    async () => {
      const db = createAdminClient();
      const { data } = await db
        .from("contracts")
        .select("player_id, team_id, status, starts_on, ends_on, terms, offered_at, decline_note")
        .eq("contract_id", contractId)
        .maybeSingle();
      const c = data as any;
      if (!c || c.status !== CONTRACT_STATUS[moment]) return;
      const o = siteOrigin();

      if (moment === "offered" || moment === "revised" || moment === "signed") {
        const [player, club] = await Promise.all([playerInbox(db, c.player_id), clubName(db, c.team_id)]);
        if (!player?.to.length) return;
        if (moment === "signed") {
          await sendToEach(player.to, "contract_signed", T.contractSigned({ firstName: player.firstName, club, starts: c.starts_on, ends: c.ends_on, url: `${o}/player` }));
          return;
        }
        // Offers lapse 30 days after they were first made (release_expired_contracts.sql).
        const replyBy = c.offered_at ? new Date(new Date(c.offered_at).getTime() + 30 * 86_400_000).toISOString() : null;
        await sendToEach(
          player.to,
          "contract_offer",
          T.contractOffer({ firstName: player.firstName, club, starts: c.starts_on, ends: c.ends_on, terms: c.terms, replyBy, url: `${o}/player`, revised: moment === "revised" })
        );
        return;
      }

      const [club, player] = await Promise.all([clubInbox(db, c.team_id), playerInbox(db, c.player_id)]);
      if (!club?.to.length) return;
      let why: string | null = null;
      if (moment === "declined") why = c.decline_note ?? null;
      if (moment === "countered") {
        const { data: last } = await db
          .from("contract_proposals")
          .select("note")
          .eq("contract_id", contractId)
          .eq("proposed_by", "player")
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        why = (last as any)?.note ?? null;
      }
      await sendToEach(
        club.to,
        "contract_reply",
        T.contractReply({ club: club.name, player: player?.name ?? "The player", outcome: moment, why, starts: c.starts_on, ends: c.ends_on, url: `${o}/club/contracts` })
      );
    },
    undefined
  );
}

// ---------------------------------------------------------------- transfers

/**
 * requested: a club asked (to the holding club; to the player for a free agent).
 * club_agreed / club_refused: the holding club answered (to the asking club; the player too when agreed).
 * player_agreed / player_declined: the player answered (to the asking club; the federation when agreed).
 * approved / declined: the federation decided (to both clubs and the player).
 */
export type TransferMoment = "requested" | "club_agreed" | "club_refused" | "player_agreed" | "player_declined" | "approved" | "declined";

// The state each moment leaves a request in. An action that changed nothing
// (somebody got there first) leaves a different one, and sends nothing.
const TRANSFER_STATUS: Record<TransferMoment, string[]> = {
  requested: ["with_club", "with_player"],
  club_agreed: ["with_player"],
  club_refused: ["rejected"],
  player_agreed: ["with_federation"],
  player_declined: ["player_declined"],
  approved: ["approved"],
  declined: ["declined"],
};

export async function emailTransferEvent(requestId: string, moment: TransferMoment): Promise<void> {
  await safely(
    "transfer",
    async () => {
      const db = createAdminClient();
      const { data } = await db
        .from("transfer_requests")
        .select("player_id, from_team_id, to_team_id, kind, loan_until, message, status, club_note, player_note, review_note")
        .eq("request_id", requestId)
        .maybeSingle();
      const r = data as any;
      if (!r || !TRANSFER_STATUS[moment].includes(r.status)) return;
      const [player, from, to] = await Promise.all([playerInbox(db, r.player_id), clubInbox(db, r.from_team_id), clubInbox(db, r.to_team_id)]);
      if (!player || !to) return;

      const o = siteOrigin();
      const move: T.Move = {
        player: player.name,
        fromClub: from?.name ?? null,
        toClub: to.name,
        kind: r.kind === "loan" ? "loan" : "transfer",
        loanUntil: r.loan_until ?? null,
      };
      const url = {
        received: `${o}/club/transfers?tab=received`,
        sent: `${o}/club/transfers?tab=sent`,
        player: `${o}/player/transfers`,
        federation: `${o}/admin/transfer-requests`,
      };
      const jobs: Promise<unknown>[] = [];
      const toPlayer = () =>
        jobs.push(sendToEach(player.to, "transfer_offer", T.transferOffer({ ...move, firstName: player.firstName, url: url.player })));
      const toAskingClub = (step: T.TransferStep, why?: string | null) =>
        jobs.push(sendToEach(to.to, "transfer_progress", T.transferProgress({ ...move, step, why, url: url.sent })));

      switch (moment) {
        case "requested":
          // A free agent has no club to ask, so it goes straight to them.
          if (r.status === "with_player") toPlayer();
          else if (from) jobs.push(sendToEach(from.to, "transfer_request", T.transferRequest({ ...move, message: r.message, url: url.received })));
          break;
        case "club_agreed":
          toAskingClub("club_agreed");
          toPlayer();
          break;
        case "club_refused":
          toAskingClub("club_refused", r.club_note);
          break;
        case "player_agreed": {
          toAskingClub("player_agreed");
          const fed = await federationInbox(db);
          jobs.push(sendToEach(fed, "federation_to_review:transfer", T.federationToReview({ kind: "transfer", move, url: url.federation })));
          break;
        }
        case "player_declined":
          toAskingClub("player_declined", r.player_note);
          break;
        case "approved":
        case "declined": {
          const approved = moment === "approved";
          const why = approved ? null : r.review_note ?? null;
          jobs.push(sendToEach(to.to, "transfer_decision", T.transferDecision({ ...move, approved, audience: "to_club", why, url: url.sent })));
          if (from) {
            jobs.push(sendToEach(from.to, "transfer_decision", T.transferDecision({ ...move, approved, audience: "from_club", why, url: url.received })));
          }
          jobs.push(
            sendToEach(
              player.to,
              "transfer_decision",
              T.transferDecision({ ...move, approved, audience: "player", firstName: player.firstName, why, url: approved ? `${o}/player` : url.player })
            )
          );
          break;
        }
      }
      await Promise.all(jobs);
    },
    undefined
  );
}

// ------------------------------------------------------------------ fitness

/** A medic or the federation logged an injury. To the player's club. */
export async function emailInjuryLogged(d: {
  teamId: string | null;
  player: string;
  status: "out" | "doubtful";
  injury: string;
  bodyPart?: string | null;
  expectedReturn?: string | null;
  by: "medic" | "federation";
}): Promise<void> {
  await safely(
    "injury",
    async () => {
      const db = createAdminClient();
      const club = await clubInbox(db, d.teamId);
      if (!club?.to.length) return;
      await sendToEach(
        club.to,
        "injury_logged",
        T.injuryLogged({ ...d, club: club.name, url: `${siteOrigin()}/club/fitness` })
      );
    },
    undefined
  );
}
