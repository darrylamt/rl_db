"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  clockState,
  clockTime,
  displayMinute,
  pauseFields,
  resumeFields,
  resumeFromHalfTimeFields,
  currentHalf,
  WALKOVER_SCORE,
  type MatchClock,
} from "@/lib/matchClock";
import { EVENT_POINTS, normaliseType } from "@/lib/matchStats";

type Fixture = MatchClock & {
  fixture_id: string;
  status?: string | null;
  home_team_id: string;
  away_team_id: string;
  home_team?: { name: string } | null;
  away_team?: { name: string } | null;
  forfeited_by_team_id?: string | null;
};

/**
 * Start, stop and finish a match.
 *
 * The buttons write timestamps and nothing else — the minute everyone sees
 * is worked out from those, so this panel going quiet (a dead phone, a lost
 * signal) does not stop the clock for the people watching.
 */
export function MatchClockPanel({
  fixture,
  onChange,
}: {
  fixture: Fixture;
  onChange: () => void;
}) {
  const supabase = createClient();
  const [busy, setBusy] = useState(false);
  const [askWalkover, setAskWalkover] = useState(false);
  const [askAbandon, setAskAbandon] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, tick] = useState(0);

  const state = clockState(fixture);
  const running = state === "running";

  // Re-render once a second so the clock moves. Only while it is running:
  // a stopped clock shows the same thing every second.
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [running]);

  async function write(fields: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    const { error } = await supabase
      .from("fixtures")
      .update(fields)
      .eq("fixture_id", fixture.fixture_id);
    setBusy(false);
    if (error) {
      setError(
        /column .* does not exist/i.test(error.message)
          ? "The clock needs supabase/archive/match_clock.sql to be run first."
          : error.message
      );
      return;
    }
    onChange();
  }

  const start = () =>
    write({
      kickoff_at: new Date().toISOString(),
      clock_state: "running",
      paused_at: null,
      stoppage_seconds: 0,
      status: "live",
    });

  const resume = () => write(resumeFields(fixture));
  // The second half begins on 40, whatever the whistle actually went on.
  const secondHalf = () => write(resumeFromHalfTimeFields(fixture));
  const pause = () => write(pauseFields("paused"));
  const halfTime = () => write(pauseFields("half_time"));
  /**
   * Full time, and the result that goes with it.
   *
   * Marking the fixture completed was not enough: the admin's Results page
   * joins match_results, so a match with no row there simply was not in the
   * list. Every event had been recorded and the result still had to be typed
   * in a second time by hand.
   *
   * The score is added up from the events, which are the same numbers the
   * live page has been showing all match. A result already entered is left
   * alone — someone has typed it deliberately and it outranks a tally.
   */
  async function fullTime() {
    setBusy(true);
    setError(null);

    const { data: events, error: eventsError } = await supabase
      .from("match_events")
      .select("event_type, team_id, player:player_id(team_id)")
      .eq("fixture_id", fixture.fixture_id);

    if (eventsError) {
      setBusy(false);
      setError(eventsError.message);
      return;
    }

    // An event can land without a team_id; the player it is credited to says
    // which side it belongs to.
    const points = (teamId: string) =>
      (events ?? []).reduce((sum: number, e: any) => {
        const side = e.team_id ?? (Array.isArray(e.player) ? e.player[0] : e.player)?.team_id;
        if (side !== teamId) return sum;
        return sum + (EVENT_POINTS[normaliseType(e.event_type)] ?? 0);
      }, 0);

    const count = (teamId: string, type: string) =>
      (events ?? []).filter((e: any) => {
        const side = e.team_id ?? (Array.isArray(e.player) ? e.player[0] : e.player)?.team_id;
        return side === teamId && normaliseType(e.event_type) === type;
      }).length;

    const { data: existing } = await supabase
      .from("match_results")
      .select("result_id")
      .eq("fixture_id", fixture.fixture_id)
      .maybeSingle();

    if (!existing) {
      const { error: resultError } = await supabase.from("match_results").insert({
        fixture_id: fixture.fixture_id,
        home_score: points(fixture.home_team_id),
        away_score: points(fixture.away_team_id),
        home_tries: count(fixture.home_team_id, "try"),
        away_tries: count(fixture.away_team_id, "try"),
        home_conversions: count(fixture.home_team_id, "conversion"),
        away_conversions: count(fixture.away_team_id, "conversion"),
        home_penalties: count(fixture.home_team_id, "penalty_goal"),
        away_penalties: count(fixture.away_team_id, "penalty_goal"),
        home_drop_goals: count(fixture.home_team_id, "drop_goal"),
        away_drop_goals: count(fixture.away_team_id, "drop_goal"),
        recorded_by: "match day entry",
      });
      if (resultError) {
        setBusy(false);
        setError(resultError.message);
        return;
      }
    }

    setBusy(false);
    await write({ ...pauseFields("finished"), status: "completed" });
  }

  /**
   * A match that started and could not be finished.
   *
   * Not the same as a walkover, where nobody turned up, and not the same as
   * full time. What was recorded before it stopped stays on record — those
   * events happened — but there is no result, because there was no result.
   * Any result already written is removed, so an abandoned match cannot go
   * on standing as a scoreline in the tables.
   */
  async function abandon() {
    setBusy(true);
    setError(null);

    const { error: fixtureError } = await supabase
      .from("fixtures")
      .update({
        status: "abandoned",
        clock_state: "finished",
        paused_at: new Date().toISOString(),
      })
      .eq("fixture_id", fixture.fixture_id);

    if (fixtureError) {
      setBusy(false);
      setError(fixtureError.message);
      return;
    }

    const { error: resultError } = await supabase
      .from("match_results")
      .delete()
      .eq("fixture_id", fixture.fixture_id);

    setBusy(false);
    setAskAbandon(false);
    if (resultError) { setError(resultError.message); return; }
    onChange();
  }

  /** The side that turned up is awarded the match; nothing is played. */
  async function walkover(forfeitingTeamId: string) {
    const homeForfeited = forfeitingTeamId === fixture.home_team_id;
    setBusy(true);
    setError(null);

    const { error: fixtureError } = await supabase
      .from("fixtures")
      .update({
        status: "completed",
        clock_state: "finished",
        forfeited_by_team_id: forfeitingTeamId,
      })
      .eq("fixture_id", fixture.fixture_id);

    if (fixtureError) {
      setBusy(false);
      setError(fixtureError.message);
      return;
    }

    const { error: resultError } = await supabase.from("match_results").upsert(
      {
        fixture_id: fixture.fixture_id,
        home_score: homeForfeited ? 0 : WALKOVER_SCORE,
        away_score: homeForfeited ? WALKOVER_SCORE : 0,
        notes: `Walkover — ${
          (homeForfeited ? fixture.home_team?.name : fixture.away_team?.name) ?? "one side"
        } did not turn up.`,
      },
      { onConflict: "fixture_id" }
    );

    setBusy(false);
    setAskWalkover(false);
    if (resultError) { setError(resultError.message); return; }
    onChange();
  }

  const Btn = ({
    onClick,
    children,
    tone = "plain",
  }: {
    onClick: () => void;
    children: React.ReactNode;
    tone?: "go" | "stop" | "plain";
  }) => (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className={`px-3 py-2 rounded text-sm font-medium disabled:opacity-50 ${
        tone === "go"
          ? "bg-emerald-600 hover:bg-emerald-700 text-white"
          : tone === "stop"
          ? "bg-amber-600 hover:bg-amber-700 text-white"
          : "border border-white/20 text-slate-200 hover:border-white/50"
      }`}
    >
      {children}
    </button>
  );

  return (
    <div className="bg-neutral-950 border border-white/10 rounded-lg p-3 mb-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-baseline gap-2">
          <span className="font-display tabular-nums text-3xl text-ghanaYellow-500">
            {state === "not_started"
              ? "—"
              : state === "half_time"
              ? "HT"
              : state === "finished"
              ? "FT"
              : clockTime(fixture)}
          </span>
          <span className="text-xs text-slate-400">
            {state === "not_started" && "not started"}
            {state === "running" && `${displayMinute(fixture)}' · half ${currentHalf(fixture)}`}
            {state === "paused" && "paused"}
            {state === "half_time" &&
              `half time · ${clockTime(fixture)} played · second half starts on 40'`}
            {state === "finished" && "full time"}
          </span>
        </div>

        <div className="flex gap-2 flex-wrap justify-end">
          {state === "not_started" && (
            <>
              <Btn onClick={start} tone="go">Start match</Btn>
              <Btn onClick={() => setAskWalkover(!askWalkover)}>Walkover</Btn>
            </>
          )}
          {state === "running" && (
            <>
              <Btn onClick={pause} tone="stop">Pause</Btn>
              <Btn onClick={halfTime} tone="stop">Half time</Btn>
              <Btn onClick={fullTime}>Full time</Btn>
              <Btn onClick={() => setAskAbandon(!askAbandon)}>Abandon</Btn>
            </>
          )}
          {state === "paused" && (
            <>
              <Btn onClick={resume} tone="go">Resume</Btn>
              <Btn onClick={fullTime}>Full time</Btn>
              <Btn onClick={() => setAskAbandon(!askAbandon)}>Abandon</Btn>
            </>
          )}
          {state === "half_time" && (
            <>
              <Btn onClick={secondHalf} tone="go">Start second half</Btn>
              <Btn onClick={fullTime}>Full time</Btn>
              <Btn onClick={() => setAskAbandon(!askAbandon)}>Abandon</Btn>
            </>
          )}
          {state === "finished" && (
            <>
              <span className="text-xs text-slate-500 self-center">
                {fixture.forfeited_by_team_id
                  ? "Awarded — walkover"
                  : fixture.status === "abandoned"
                  ? "Abandoned"
                  : "Match over"}
              </span>
              {fixture.status !== "abandoned" && (
                <Btn onClick={() => setAskAbandon(!askAbandon)}>Abandon</Btn>
              )}
            </>
          )}
        </div>
      </div>

      {askWalkover && state === "not_started" && (
        <div className="mt-3 pt-3 border-t border-white/10">
          <p className="text-xs text-slate-400 mb-2">
            Which side did not turn up? The other is awarded the match {WALKOVER_SCORE}–0.
          </p>
          <div className="flex gap-2 flex-wrap">
            <Btn onClick={() => walkover(fixture.home_team_id)}>
              {fixture.home_team?.name ?? "Home"} did not turn up
            </Btn>
            <Btn onClick={() => walkover(fixture.away_team_id)}>
              {fixture.away_team?.name ?? "Away"} did not turn up
            </Btn>
          </div>
        </div>
      )}

      {askAbandon && (
        <div className="mt-3 pt-3 border-t border-white/10">
          <p className="text-xs text-slate-400 mb-2">
            The match started but cannot be finished. Everything recorded so
            far stays — those things happened — but no result is kept, and any
            score already saved for it is removed.
          </p>
          <div className="flex gap-2 flex-wrap">
            <Btn onClick={abandon} tone="stop">Yes, abandon this match</Btn>
            <Btn onClick={() => setAskAbandon(false)}>Keep it as it is</Btn>
          </div>
        </div>
      )}

      {state === "running" && (
        <p className="text-[11px] text-slate-500 mt-2">
          Events are stamped with the clock minute, and you can change it —
          record something that happened five minutes ago with the minute it
          happened.
        </p>
      )}

      {error && (
        <p className="text-xs text-red-400 mt-2">{error}</p>
      )}
    </div>
  );
}
