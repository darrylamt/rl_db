import { createAdminClient } from "@/lib/supabase/server";
import { getPlayerMatches, seasonTotals } from "@/lib/playerSeason";
import { ratingLabel } from "@/lib/matchRating";
import { getHonours } from "@/lib/honours";
import { C, Badge, Frame, picture, federationLogo, renderSized } from "@/lib/og";

const SIZE = { width: 1080, height: 1350 };


function Trophy({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={C.yellow} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <path d="M7.5 4.5h9v4a4.5 4.5 0 0 1-9 0v-4z" />
      <path d="M7.5 6.5H4.5a3 3 0 0 0 3 4M16.5 6.5h3a3 3 0 0 1-3 4M12 13v3.5M8.5 19.5h7M10 16.5h4v3h-4z" />
    </svg>
  );
}

/**
 * A player's season as a picture for WhatsApp, Instagram and the rest:
 * photo, the club they played for that season, the season's numbers and any
 * trophies won. season "all" gives the career card, with every club they
 * have played for. Returns null if the player does not exist.
 */
export async function renderSeasonCard(playerId: string, asked: string | null, origin: string, download = false) {
  const supabase = createAdminClient();
  const [{ data: p }, { data: history }, { data: teams }] = await Promise.all([
    supabase
      .from("players")
      .select("first_name, last_name, position, photo_url, team_id")
      .eq("player_id", playerId)
      .maybeSingle(),
    supabase
      .from("player_history")
      .select("team_id, season, joined_date")
      .eq("player_id", playerId)
      .order("joined_date", { ascending: true }),
    supabase.from("teams").select("team_id, name, logo_url"),
  ]);
  if (!p) return null;
  const player = p as any;
  const teamById = new Map(((teams ?? []) as any[]).map((t) => [t.team_id, t]));

  const { matches, seasons } = await getPlayerMatches(playerId);
  const season = asked === "all" ? null : asked && seasons.includes(asked) ? asked : seasons[0] ?? null;
  const t = seasonTotals(matches, season);
  const list = season ? matches.filter((m) => m.season === season) : matches;

  // The club for the season: where the player's history puts them that
  // year, else the club they turned out for most, else their club now.
  const hist = (history ?? []) as any[];
  let clubId: string | null = null;
  if (season) {
    clubId = hist.filter((h) => h.season === season && h.team_id).slice(-1)[0]?.team_id ?? null;
    if (!clubId) {
      const tally = new Map<string, number>();
      for (const m of list) if (m.teamId) tally.set(m.teamId, (tally.get(m.teamId) ?? 0) + 1);
      clubId = Array.from(tally.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    }
  }
  if (!clubId) clubId = player.team_id ?? null;
  const team = clubId ? teamById.get(clubId) : null;

  // Every club played for, in the order joined (career card).
  const clubIds: string[] = [];
  for (const h of hist) if (h.team_id && !clubIds.includes(h.team_id)) clubIds.push(h.team_id);
  for (const m of matches.slice().reverse()) if (m.teamId && !clubIds.includes(m.teamId)) clubIds.push(m.teamId);
  if (player.team_id && !clubIds.includes(player.team_id)) clubIds.push(player.team_id);
  const clubs = clubIds.map((id) => teamById.get(id)).filter(Boolean) as any[];

  // Trophies: a competition the player appeared in, won by the side they
  // played for in it.
  const compIds = Array.from(new Set(list.map((m) => m.competitionId).filter(Boolean))) as string[];
  const { data: comps } = compIds.length
    ? await supabase.from("competitions").select("competition_id, name, season, division").in("competition_id", compIds)
    : { data: [] as any[] };
  const honours = await getHonours(supabase, (comps ?? []) as any[]);
  const trophies = honours
    .filter((h) => list.some((m) => m.competitionId === h.comp.competition_id && m.teamId === h.champion.team_id))
    .map((h) => (season ? h.comp.name : `${h.comp.name}${h.comp.season && !String(h.comp.name).includes(h.comp.season) ? ` ${h.comp.season}` : ""}`));

  const [photo, crest, logo] = await Promise.all([
    picture(player.photo_url),
    picture(team?.logo_url),
    federationLogo(origin),
  ]);
  const name = `${player.first_name ?? ""} ${player.last_name ?? ""}`.trim();
  const stats = [
    { v: t.appearances, l: "Matches" },
    { v: t.tries, l: "Tries" },
    { v: t.conversions, l: "Conversions" },
    { v: t.points, l: "Points" },
    { v: t.avgRating != null ? t.avgRating.toFixed(1) : "—", l: "Avg rating" },
  ];

  const res = await renderSized(
    <Frame logo={logo} eyebrow={season ? `${season} season` : "Career"}>
      <div style={{ display: "flex", flexDirection: "column", width: "100%", paddingTop: 28 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 36 }}>
          <Badge src={photo} name={name} size={300} />
          <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
            <div style={{ display: "flex", fontFamily: "Anton", fontSize: name.length > 18 ? 72 : 92, lineHeight: 1, textTransform: "uppercase" }}>{name}</div>
            <div style={{ display: "flex", alignItems: "center", gap: 14, marginTop: 18 }}>
              {crest ? (
                // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
                <img src={crest} width={56} height={56} style={{ width: 56, height: 56, objectFit: "contain" }} />
              ) : null}
              <div style={{ display: "flex", fontSize: 30, color: C.slate }}>
                {[team?.name, player.position].filter(Boolean).join(" · ")}
              </div>
            </div>
            {t.avgRating != null ? (
              <div style={{ display: "flex", marginTop: 22, fontSize: 28, color: C.yellow }}>
                {ratingLabel(t.avgRating)} {season ? "season" : "career"}
              </div>
            ) : null}
          </div>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 56, padding: "34px 0", borderTop: `2px solid ${C.line}`, borderBottom: `2px solid ${C.line}` }}>
          {stats.map((s) => (
            <div key={s.l} style={{ display: "flex", flexDirection: "column", alignItems: "center", flex: 1 }}>
              <div style={{ display: "flex", fontFamily: "Anton", fontSize: 96, lineHeight: 1 }}>{String(s.v)}</div>
              <div style={{ display: "flex", fontSize: 20, color: C.slate, textTransform: "uppercase", letterSpacing: 2, marginTop: 10 }}>{s.l}</div>
            </div>
          ))}
        </div>
        {trophies.length ? (
          <div style={{ display: "flex", flexDirection: "column", marginTop: 34 }}>
            <div style={{ display: "flex", fontSize: 22, letterSpacing: 4, color: C.slate, textTransform: "uppercase" }}>Trophies</div>
            {trophies.slice(0, 4).map((name, i) => (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 14, marginTop: 12, fontSize: 32 }}>
                <Trophy />
                {name}
              </div>
            ))}
            {trophies.length > 4 ? (
              <div style={{ display: "flex", marginTop: 8, fontSize: 24, color: C.slate }}>and {trophies.length - 4} more</div>
            ) : null}
          </div>
        ) : null}
        {!season && clubs.length ? (
          <div style={{ display: "flex", flexDirection: "column", marginTop: 34 }}>
            <div style={{ display: "flex", fontSize: 22, letterSpacing: 4, color: C.slate, textTransform: "uppercase" }}>Clubs</div>
            <div style={{ display: "flex", flexWrap: "wrap", marginTop: 10, fontSize: 30 }}>
              {clubs.slice(0, 6).map((c, i) => (
                <div key={c.team_id} style={{ display: "flex", marginRight: 14 }}>
                  {c.name}{i < Math.min(clubs.length, 6) - 1 ? " ·" : ""}
                </div>
              ))}
            </div>
          </div>
        ) : null}
        {t.best ? (
          <div style={{ display: "flex", marginTop: 34, fontSize: 28, color: C.slate }}>
            Best: {t.best.rating?.toFixed(1)} v {t.best.opponent}
            {t.wins ? ` · ${t.wins} win${t.wins === 1 ? "" : "s"}` : ""}
          </div>
        ) : null}
      </div>
    </Frame>,
    SIZE
  );
  if (download) {
    res.headers.set("Content-Disposition", `attachment; filename="${name.replace(/[^a-z0-9]+/gi, "-")}-${season ?? "career"}.png"`);
  }
  return res;
}
