import { p, details, button, quote, note, type EmailContent } from "./layout";

/**
 * Every email the platform sends, one builder each. A builder takes plain
 * data and returns the words; lib/email/layout.ts gives them the look.
 *
 * The catalogue at the bottom renders each one with sample data, for the
 * admin's Emails page.
 */

export type AccountRole = "federation" | "club" | "recorder" | "player" | "medic";

export function fmtDate(d: string | null | undefined): string {
  if (!d) return "";
  const date = new Date(d.length === 10 ? `${d}T12:00:00Z` : d);
  if (isNaN(date.getTime())) return d;
  return date.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Accra" });
}

/** "Accra Panthers'" and "Bulls'" but "Skolars Academy's": a name's possessive. */
export const poss = (name: string) => (/s$/i.test(name.trim()) ? `${name}'` : `${name}'s`);

const REASON = {
  account: "You are getting this because the Rugby League Federation Ghana set up an account linked to this address.",
  club: (club: string) => `You are getting this because this is ${poss(club)} contact address on the RLFG platform.`,
  player: "You are getting this because this is the email the federation has for you as a registered player.",
  federation: "You are getting this because you have a federation account on the RLFG platform.",
};

// ---------------------------------------------------------------- accounts

export function accountReady(d: {
  role: AccountRole;
  firstName?: string | null;
  club?: string | null;
  loginEmail: string;
  password: string;
  signInUrl: string;
  /** True when this went to a different address from the login (a club's contact, a player's own email). */
  forwarded?: boolean;
}): EmailContent {
  const heading: Record<AccountRole, string> = {
    club: `${d.club ? poss(d.club) : "Your club's"} RLFG login is ready`,
    recorder: "Your match-day recorder login is ready",
    medic: "Your RLFG medic login is ready",
    federation: "Your RLFG admin login is ready",
    player: "Your RLFG player account is ready",
  };
  const intro: Record<AccountRole, string> = {
    club: `The federation has set up a login for **${d.club ?? "your club"}** on the RLFG platform. Use it to register players, name your team sheets, offer contracts and follow transfers.`,
    recorder: "The federation has set up a login for you to record matches as they happen: tries, goals, cards and substitutions.",
    medic: d.club
      ? `The federation has set up a medic login for you at **${d.club}**, to log injuries and fitness so the club knows who can play.`
      : "The federation has set up a medic login for you, to log injuries and fitness for players at every club.",
    federation: "You now have access to the federation's admin on the RLFG platform.",
    player: `Hi ${d.firstName || "there"}, the federation has set up your player account. In it you can see your matches and ratings, answer contract offers and carry your digital ID card.`,
  };
  return {
    subject: d.role === "club" && d.club ? `${poss(d.club)} RLFG login is ready` : "Your RLFG account is ready",
    preheader: "Your sign-in details are inside. You'll choose your own password the first time you sign in.",
    eyebrow: "Your account",
    heading: heading[d.role],
    blocks: [
      p(intro[d.role]),
      details([
        { label: "Sign in at", value: d.signInUrl },
        { label: "Email", value: d.loginEmail },
        { label: "Temporary password", value: d.password, mono: true },
      ]),
      button("Sign in", d.signInUrl),
      p("The first time you sign in you will be asked to choose your own password, so nobody else knows it."),
      ...(d.role === "player"
        ? [note("Your sign-in email ends in @rlfg.com. It is only a username, not an inbox: emails from the federation come here instead.")]
        : d.role === "club" && d.forwarded
          ? [note(`This went to ${d.club ? poss(d.club) : "the club's"} contact address. Pass it on to whoever runs the club's portal.`)]
          : []),
      note("Not expecting this? Contact the federation."),
    ],
    reason: REASON.account,
  };
}

export function passwordResetByFederation(d: { loginEmail: string; password: string; signInUrl: string }): EmailContent {
  return {
    subject: "Your RLFG password has been reset",
    preheader: "The federation set a temporary password. You'll choose your own when you sign in.",
    eyebrow: "Your account",
    heading: "Your password has been reset",
    blocks: [
      p("The federation has set a new temporary password for your RLFG account."),
      details([
        { label: "Email", value: d.loginEmail },
        { label: "Temporary password", value: d.password, mono: true },
      ]),
      button("Sign in", d.signInUrl),
      p("You will be asked to choose your own password as soon as you sign in."),
      note("Didn't ask for this? Contact the federation."),
    ],
    reason: "You are getting this because the federation reset the password on an account linked to this address.",
  };
}

export function passwordResetLink(d: { loginEmail: string; url: string }): EmailContent {
  return {
    subject: "Reset your RLFG password",
    preheader: "Use the link inside to choose a new password. It works once, for an hour.",
    eyebrow: "Your account",
    heading: "Reset your password",
    blocks: [
      p(`We got a request to reset the password for **${d.loginEmail}**.`),
      button("Choose a new password", d.url),
      note("The link works once and stops working after an hour. If you didn't ask for this, ignore this email: your password stays as it is."),
    ],
    reason: "You are getting this because someone asked to reset the password on an account linked to this address.",
  };
}

export function passwordChanged(d: { loginEmail: string; when: string; resetUrl: string }): EmailContent {
  return {
    subject: "Your RLFG password was changed",
    preheader: "If this was you, there's nothing to do.",
    eyebrow: "Your account",
    heading: "Your password was changed",
    blocks: [
      p(`The password for **${d.loginEmail}** was changed on ${d.when}.`),
      p("If that was you, there is nothing more to do. If it wasn't, reset it now and let the federation know."),
      button("Reset my password", d.resetUrl),
    ],
    reason: "You are getting this because the password changed on an account linked to this address.",
  };
}

// ------------------------------------------------------------- team sheets

export type Match = { home: string; away: string; date?: string | null; competition?: string | null };
const matchName = (m: Match) => `${m.home} v ${m.away}`;
const matchRows = (m: Match) => [
  { label: "Match", value: matchName(m) },
  ...(m.date ? [{ label: "Date", value: fmtDate(m.date) }] : []),
  ...(m.competition ? [{ label: "Competition", value: m.competition }] : []),
];

export function teamSheetApproved(d: { club: string; match: Match; url: string }): EmailContent {
  return {
    subject: `Team sheet approved: ${matchName(d.match)}`,
    preheader: "The match-day recorder will work from it.",
    eyebrow: "Team sheets",
    heading: "Your team sheet is approved",
    blocks: [
      p(`The federation has approved **${poss(d.club)}** side for ${matchName(d.match)}. The match-day recorder will work from it.`),
      details(matchRows(d.match)),
      button("Print the team sheet", d.url),
      note("Need to change it? Ask the federation to reopen it."),
    ],
    reason: REASON.club(d.club),
  };
}

export function teamSheetSentBack(d: { club: string; match: Match; why: string | null; url: string }): EmailContent {
  return {
    subject: `Team sheet sent back: ${matchName(d.match)}`,
    preheader: d.why ? `What needs changing: ${d.why}` : "The federation has asked for changes.",
    eyebrow: "Team sheets",
    heading: "Your team sheet needs changes",
    blocks: [
      p(`The federation has sent back **${poss(d.club)}** side for ${matchName(d.match)}.`),
      quote(d.why || "No reason was given. Contact the federation if it isn't clear.", "What needs changing"),
      details(matchRows(d.match)),
      button("Fix the team sheet", d.url),
      note("Make the changes and submit it again before the match."),
    ],
    reason: REASON.club(d.club),
  };
}

// ----------------------------------------------------------- registrations

export function registrationApproved(d: { club: string; player: string; url: string }): EmailContent {
  return {
    subject: `Registration approved: ${d.player}`,
    preheader: `${d.player} can now be named on your team sheets.`,
    eyebrow: "Registrations",
    heading: `${d.player} is registered`,
    blocks: [
      p(`The federation has approved **${poss(d.player)}** registration with ${d.club}. They can now be named on your team sheets.`),
      button("See your squad", d.url),
    ],
    reason: REASON.club(d.club),
  };
}

export function registrationDeclined(d: { club: string; player: string; why: string | null; url: string }): EmailContent {
  return {
    subject: `Registration not accepted: ${d.player}`,
    preheader: d.why ? `Reason: ${d.why}` : "The federation did not accept this registration.",
    eyebrow: "Registrations",
    heading: "A registration was not accepted",
    blocks: [
      p(`The federation did not accept **${poss(d.player)}** registration with ${d.club}.`),
      quote(d.why || "No reason was given. Contact the federation if it isn't clear.", "Reason"),
      p("If something was entered wrongly, correct it and ask the federation to look again."),
      button("Open your players", d.url),
    ],
    reason: REASON.club(d.club),
  };
}

// ---------------------------------------------------------------- contracts

type Terms = { starts?: string | null; ends?: string | null; terms?: string | null };
const termRows = (t: Terms) => [
  ...(t.starts ? [{ label: "Starts", value: fmtDate(t.starts) }] : []),
  ...(t.ends ? [{ label: "Ends", value: fmtDate(t.ends) }] : []),
  ...(t.terms ? [{ label: "Terms", value: t.terms }] : []),
];

export function contractOffer(d: Terms & { firstName: string; club: string; replyBy: string | null; url: string; revised?: boolean }): EmailContent {
  return {
    subject: d.revised ? `${d.club} has come back with new terms` : `${d.club} has offered you a contract`,
    preheader: "Accept it, turn it down, or reply with the terms you'd prefer.",
    eyebrow: "Contracts",
    heading: d.revised ? "You have new contract terms" : "You have a contract offer",
    blocks: [
      p(d.revised
        ? `Hi ${d.firstName}, **${d.club}** has answered your counter-offer with new terms.`
        : `Hi ${d.firstName}, **${d.club}** has offered you a contract.`),
      details([{ label: "Club", value: d.club }, ...termRows(d), ...(d.replyBy ? [{ label: "Answer by", value: fmtDate(d.replyBy) }] : [])]),
      button("See the offer", d.url),
      p("You can accept it, turn it down, or reply with the terms you would prefer."),
      note("Offers stay open for 30 days. After that they lapse."),
    ],
    reason: REASON.player,
  };
}

export function contractReply(d: Terms & { club: string; player: string; outcome: "accepted" | "declined" | "countered"; why?: string | null; url: string }): EmailContent {
  const words = {
    accepted: {
      subject: `${d.player} accepted your contract offer`,
      heading: `${d.player} has signed`,
      text: `**${d.player}** accepted ${poss(d.club)} contract offer. They are now under contract with you.`,
    },
    declined: {
      subject: `${d.player} turned down your contract offer`,
      heading: "Your offer was turned down",
      text: `**${d.player}** turned down ${poss(d.club)} contract offer.`,
    },
    countered: {
      subject: `${d.player} has replied with a counter-offer`,
      heading: "You have a counter-offer",
      text: `**${d.player}** has replied to ${poss(d.club)} offer with the terms they would prefer. You can agree to them or come back with your own.`,
    },
  }[d.outcome];
  const rows = termRows(d);
  return {
    subject: words.subject,
    preheader: words.text.replace(/\*\*/g, ""),
    eyebrow: "Contracts",
    heading: words.heading,
    blocks: [
      p(words.text),
      ...(d.outcome === "declined" && d.why ? [quote(d.why, "Their reason")] : []),
      ...(d.outcome === "countered" && rows.length ? [details(rows)] : []),
      ...(d.outcome === "countered" && d.why ? [quote(d.why, "Their note")] : []),
      button("Open contracts", d.url),
    ],
    reason: REASON.club(d.club),
  };
}

export function contractSigned(d: Terms & { firstName: string; club: string; url: string }): EmailContent {
  return {
    subject: `You're signed with ${d.club}`,
    preheader: `${d.club} agreed to your terms.`,
    eyebrow: "Contracts",
    heading: `You're signed with ${d.club}`,
    blocks: [
      p(`Hi ${d.firstName}, **${d.club}** has agreed to your terms. Your contract is in place.`),
      ...(termRows(d).length ? [details(termRows(d))] : []),
      button("See your contract", d.url),
    ],
    reason: REASON.player,
  };
}

// ---------------------------------------------------------------- transfers

export type Move = { player: string; fromClub: string | null; toClub: string; kind: "transfer" | "loan"; loanUntil?: string | null };
const moveWords = (m: Move) =>
  m.kind === "loan" ? `a loan${m.loanUntil ? ` until ${fmtDate(m.loanUntil)}` : ""}` : "a transfer";

/** To the club that holds the player: another club has asked. */
export function transferRequest(d: Move & { message?: string | null; url: string }): EmailContent {
  return {
    subject: `${d.toClub} has asked about ${d.player}`,
    preheader: `${d.toClub} wants ${d.player} on ${moveWords(d)}.`,
    eyebrow: "Transfers",
    heading: `${d.toClub} wants ${d.player}`,
    blocks: [
      p(`**${d.toClub}** has asked ${d.fromClub ?? "you"} about **${d.player}**, on ${moveWords(d)}.`),
      ...(d.message ? [quote(d.message, "Their message")] : []),
      p("If you agree, it goes to the player to decide, and then to the federation to sign off."),
      button("Answer the request", d.url),
    ],
    reason: REASON.club(d.fromClub ?? "your club"),
  };
}

/** To the player: a club wants them, and it is their turn. */
export function transferOffer(d: Move & { firstName: string; url: string }): EmailContent {
  return {
    subject: `${d.toClub} wants to sign you`,
    preheader: "It's your decision. If you say yes, the federation signs it off.",
    eyebrow: "Transfers",
    heading: d.kind === "loan" ? `${d.toClub} wants you on loan` : `${d.toClub} wants to sign you`,
    blocks: [
      p(`Hi ${d.firstName}, **${d.toClub}** would like you on ${moveWords(d)}.${d.fromClub ? ` ${d.fromClub} has agreed to let you talk.` : ""}`),
      p("Tell them whether you want to go. If you say yes, the federation signs it off."),
      button("Answer", d.url),
    ],
    reason: REASON.player,
  };
}

export type TransferStep = "club_agreed" | "club_refused" | "player_agreed" | "player_declined";

/** To the club that asked: how its request is getting on. */
export function transferProgress(d: Move & { step: TransferStep; why?: string | null; url: string }): EmailContent {
  const w = {
    club_agreed: {
      subject: `${d.fromClub ?? "The club"} agreed: ${d.player} decides next`,
      heading: "The club has agreed",
      text: `**${d.fromClub ?? "The player's club"}** has agreed to your request for **${d.player}**. It is now with the player to decide.`,
    },
    club_refused: {
      subject: `${d.fromClub ?? "The club"} turned down your request for ${d.player}`,
      heading: "Your transfer request was turned down",
      text: `**${d.fromClub ?? "The player's club"}** turned down your request for **${d.player}**.`,
    },
    player_agreed: {
      subject: `${d.player} wants to join ${d.toClub}`,
      heading: `${d.player} has said yes`,
      text: `**${d.player}** has agreed to join ${d.toClub}. The federation signs it off next.`,
    },
    player_declined: {
      subject: `${d.player} turned down the move`,
      heading: "The player said no",
      text: `**${d.player}** has turned down the move to ${d.toClub}.`,
    },
  }[d.step];
  return {
    subject: w.subject,
    preheader: w.text.replace(/\*\*/g, ""),
    eyebrow: "Transfers",
    heading: w.heading,
    blocks: [
      p(w.text),
      ...(d.why && (d.step === "club_refused" || d.step === "player_declined") ? [quote(d.why, "Their note")] : []),
      button("Open transfers", d.url),
    ],
    reason: REASON.club(d.toClub),
  };
}

/** The federation's decision, to each party in their own words. */
export function transferDecision(d: Move & { approved: boolean; audience: "to_club" | "from_club" | "player"; firstName?: string; why?: string | null; url: string }): EmailContent {
  if (!d.approved) {
    return {
      subject: `Transfer not approved: ${d.player}`,
      preheader: d.why ? `Reason: ${d.why}` : "The federation did not approve the move.",
      eyebrow: "Transfers",
      heading: "The federation did not approve the move",
      blocks: [
        p(`The federation did not approve ${moveWords(d)} of **${d.player}**${d.fromClub ? ` from ${d.fromClub}` : ""} to ${d.toClub}. Nobody has moved.`),
        ...(d.why ? [quote(d.why, "Reason")] : []),
        button(d.audience === "player" ? "Open your transfers" : "Open transfers", d.url),
      ],
      reason: d.audience === "player" ? REASON.player : REASON.club(d.audience === "to_club" ? d.toClub : d.fromClub ?? "your club"),
    };
  }
  const w = {
    to_club: { subject: `${d.player} has joined ${d.toClub}`, heading: "Transfer approved", text: `The federation has approved ${moveWords(d)} of **${d.player}** to ${d.toClub}${d.fromClub ? ` from ${d.fromClub}` : ""}. They are in your squad now.` },
    from_club: { subject: `${d.player} has moved to ${d.toClub}`, heading: "Transfer approved", text: `The federation has approved ${moveWords(d)} of **${d.player}** to ${d.toClub}. They have left your squad.` },
    player: { subject: `Your move to ${d.toClub} is approved`, heading: `Welcome to ${d.toClub}`, text: `Hi ${d.firstName || "there"}, the federation has approved your move to **${d.toClub}**${d.kind === "loan" && d.loanUntil ? `, on loan until ${fmtDate(d.loanUntil)}` : ""}.` },
  }[d.audience];
  return {
    subject: w.subject,
    preheader: w.text.replace(/\*\*/g, ""),
    eyebrow: "Transfers",
    heading: w.heading,
    blocks: [p(w.text), button(d.audience === "player" ? "Open your portal" : "Open transfers", d.url)],
    reason: d.audience === "player" ? REASON.player : REASON.club(d.audience === "to_club" ? d.toClub : d.fromClub ?? "your club"),
  };
}

// ------------------------------------------------------------------ fitness

export function injuryLogged(d: {
  club: string;
  player: string;
  status: "out" | "doubtful";
  injury: string;
  bodyPart?: string | null;
  expectedReturn?: string | null;
  by: "medic" | "federation";
  url: string;
}): EmailContent {
  return {
    subject: `${d.player} is ${d.status === "out" ? "out" : "doubtful"}: ${d.injury}`,
    preheader: d.status === "out" ? "They can't be named on a team sheet until cleared." : "They can be named, but check before the match.",
    eyebrow: "Fitness",
    heading: d.status === "out" ? `${d.player} is out injured` : `${d.player} is a doubt`,
    blocks: [
      p(`${d.by === "medic" ? "A medic" : "The federation"} has logged a fitness concern for **${d.player}**.`),
      details([
        { label: "Status", value: d.status === "out" ? "Out: cannot be named on a team sheet" : "Doubtful: can be named, check before the match" },
        { label: "Injury", value: d.injury },
        ...(d.bodyPart ? [{ label: "Body part", value: d.bodyPart }] : []),
        ...(d.expectedReturn ? [{ label: "Expected back", value: fmtDate(d.expectedReturn) }] : []),
      ]),
      button("Open fitness", d.url),
    ],
    reason: REASON.club(d.club),
  };
}

// --------------------------------------------------------------- federation

export type ReviewItem =
  | { kind: "team_sheet"; club: string; match: Match }
  | { kind: "registrations"; club: string; player: string; waiting: number }
  | { kind: "transfer"; move: Move };

export function federationToReview(d: ReviewItem & { url: string }): EmailContent {
  const w =
    d.kind === "team_sheet"
      ? {
          subject: `${d.club} submitted a team sheet`,
          heading: "A team sheet is waiting",
          text: `**${d.club}** has submitted its side for ${matchName(d.match)}${d.match.date ? ` on ${fmtDate(d.match.date)}` : ""}. It is waiting for approval.`,
          action: "Review team sheets",
        }
      : d.kind === "registrations"
        ? {
            subject: `Registrations to approve: ${d.waiting} waiting`,
            heading: "Player registrations are waiting",
            text: `**${d.club}** has just registered **${d.player}**. ${d.waiting === 1 ? "1 registration is" : `${d.waiting} registrations are`} waiting for approval.`,
            action: "Review registrations",
          }
        : {
            subject: `Transfer to sign off: ${d.move.player} to ${d.move.toClub}`,
            heading: "A transfer is ready to sign off",
            text: `Everyone has agreed ${moveWords(d.move)} of **${d.move.player}**${d.move.fromClub ? ` from ${d.move.fromClub}` : ""} to ${d.move.toClub}. It needs the federation to sign it off.`,
            action: "Review transfers",
          };
  return {
    subject: w.subject,
    preheader: w.text.replace(/\*\*/g, ""),
    eyebrow: "Waiting on the federation",
    heading: w.heading,
    blocks: [p(w.text), button(w.action, d.url)],
    reason: REASON.federation,
  };
}

// ---------------------------------------------------------------- catalogue

export type CatalogueEntry = {
  key: string;
  label: string;
  to: string;
  when: string;
  sample: (origin: string) => EmailContent;
};

const MATCH: Match = { home: "Accra Panthers", away: "Nungua Tigers", date: "2026-12-13", competition: "Men's 13s Championship" };
const MOVE: Move = { player: "Kwame Mensah", fromClub: "Skolars", toClub: "Bulls", kind: "transfer" };

export const CATALOGUE: CatalogueEntry[] = [
  {
    key: "account_ready",
    label: "Account ready",
    to: "The new account holder: a club's contact address, a player's own email, or the address of a federation, recorder or medic login",
    when: "The federation creates a login",
    sample: (o) => accountReady({ role: "club", club: "Accra Panthers", loginEmail: "panthers@rlfg.com", password: "Panthers-2026", signInUrl: `${o}/login`, forwarded: true }),
  },
  {
    key: "account_ready_player",
    label: "Account ready (player)",
    to: "The player's own email",
    when: "The federation gives a player a login",
    sample: (o) => accountReady({ role: "player", firstName: "Kwame", loginEmail: "kwame.mensah@rlfg.com", password: "RLFG@08", signInUrl: `${o}/login` }),
  },
  {
    key: "password_reset_by_federation",
    label: "Password reset by the federation",
    to: "The account holder",
    when: "The federation sets a new password for someone",
    sample: (o) => passwordResetByFederation({ loginEmail: "panthers@rlfg.com", password: "Temp-4821", signInUrl: `${o}/login` }),
  },
  {
    key: "password_reset_link",
    label: "Forgot password",
    to: "The account holder",
    when: "Someone uses \"Forgot your password?\" on the sign-in page",
    sample: (o) => passwordResetLink({ loginEmail: "panthers@rlfg.com", url: `${o}/reset-password/confirm?token_hash=example` }),
  },
  {
    key: "password_changed",
    label: "Password changed",
    to: "The account holder",
    when: "Someone changes their password",
    sample: (o) => passwordChanged({ loginEmail: "panthers@rlfg.com", when: "Thu, 10 Dec 2026, 14:32", resetUrl: `${o}/reset-password` }),
  },
  {
    key: "team_sheet_approved",
    label: "Team sheet approved",
    to: "The club",
    when: "The federation approves a team sheet",
    sample: (o) => teamSheetApproved({ club: "Accra Panthers", match: MATCH, url: `${o}/print/team-sheet/example` }),
  },
  {
    key: "team_sheet_sent_back",
    label: "Team sheet sent back",
    to: "The club",
    when: "The federation sends a team sheet back",
    sample: (o) => teamSheetSentBack({ club: "Accra Panthers", match: MATCH, why: "Number 9 is suspended for this match. Name someone else.", url: `${o}/club/team-sheets/example` }),
  },
  {
    key: "registration_approved",
    label: "Registration approved",
    to: "The club",
    when: "The federation approves a player the club registered",
    sample: (o) => registrationApproved({ club: "Accra Panthers", player: "Kwame Mensah", url: `${o}/club/players` }),
  },
  {
    key: "registration_declined",
    label: "Registration not accepted",
    to: "The club",
    when: "The federation declines a registration",
    sample: (o) => registrationDeclined({ club: "Accra Panthers", player: "Kwame Mensah", why: "Already registered with Skolars.", url: `${o}/club/players` }),
  },
  {
    key: "contract_offer",
    label: "Contract offer",
    to: "The player",
    when: "A club offers a contract, or comes back with new terms",
    sample: (o) => contractOffer({ firstName: "Kwame", club: "Accra Panthers", starts: "2027-01-01", ends: "2027-12-31", terms: "Match fee per appearance; kit provided.", replyBy: "2027-01-09", url: `${o}/player` }),
  },
  {
    key: "contract_reply",
    label: "Contract answered",
    to: "The club",
    when: "A player accepts, turns down or counters an offer",
    sample: (o) => contractReply({ club: "Accra Panthers", player: "Kwame Mensah", outcome: "countered", starts: "2027-01-01", ends: "2028-12-31", url: `${o}/club/contracts` }),
  },
  {
    key: "contract_signed",
    label: "Contract signed",
    to: "The player",
    when: "A club agrees to the player's counter-offer",
    sample: (o) => contractSigned({ firstName: "Kwame", club: "Accra Panthers", starts: "2027-01-01", ends: "2028-12-31", url: `${o}/player` }),
  },
  {
    key: "transfer_request",
    label: "Transfer request",
    to: "The club that holds the player",
    when: "Another club asks about one of its players",
    sample: (o) => transferRequest({ ...MOVE, message: "We'd like him for the new season.", url: `${o}/club/transfers?tab=received` }),
  },
  {
    key: "transfer_offer",
    label: "Transfer offer",
    to: "The player",
    when: "A move is waiting for the player's answer",
    sample: (o) => transferOffer({ ...MOVE, firstName: "Kwame", url: `${o}/player/transfers` }),
  },
  {
    key: "transfer_progress",
    label: "Transfer progress",
    to: "The club that asked",
    when: "The other club or the player answers",
    sample: (o) => transferProgress({ ...MOVE, step: "player_agreed", url: `${o}/club/transfers?tab=sent` }),
  },
  {
    key: "transfer_decision",
    label: "Transfer decided",
    to: "Both clubs and the player",
    when: "The federation approves or refuses a move",
    sample: (o) => transferDecision({ ...MOVE, approved: true, audience: "player", firstName: "Kwame", url: `${o}/player/transfers` }),
  },
  {
    key: "injury_logged",
    label: "Injury logged",
    to: "The club",
    when: "A medic or the federation logs an injury for one of its players",
    sample: (o) => injuryLogged({ club: "Accra Panthers", player: "Kwame Mensah", status: "out", injury: "Hamstring strain", bodyPart: "Thigh", expectedReturn: "2027-01-10", by: "medic", url: `${o}/club/fitness` }),
  },
  {
    key: "federation_to_review",
    label: "Waiting on the federation",
    to: "Federation staff",
    when: "A team sheet is submitted, a player is registered (at most every 2 hours), or a transfer is ready to sign off",
    sample: (o) => federationToReview({ kind: "team_sheet", club: "Accra Panthers", match: MATCH, url: `${o}/admin/team-sheets` }),
  },
];
