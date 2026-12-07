import { getAppUser } from "@/lib/auth";
import { fail } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/server";
import { getPlayerMatches, seasonTotals } from "@/lib/playerSeason";
import { ratingLabel } from "@/lib/matchRating";
import { C, Badge, Frame, picture, federationLogo, renderSized } from "@/lib/og";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SIZE = { width: 1080, height: 1080 };

/**
 * GET /api/player/season-card?season=2026[&download=1]
 * The signed-in player's season as a square picture for WhatsApp, Instagram
 * and the rest: photo, club, and the season's numbers.
 */
export async function GET(req: Request) {
  const user = await getAppUser();
  if (!user || user.role !== "player" || !user.playerId) return fail("Player accounts only", 403);
  const url = new URL(req.url);

  const supabase = createAdminClient();
  const { data: p } = await supabase
    .from("players")
    .select("first_name, last_name, position, photo_url, team:team_id(name, logo_url)")
    .eq("player_id", user.playerId)
    .maybeSingle();
  if (!p) return fail("Not found", 404);
  const player = p as any;
  const team = Array.isArray(player.team) ? player.team[0] : player.team;

  const { matches, seasons } = await getPlayerMatches(user.playerId);
  const asked = url.searchParams.get("season");
  const season = asked === "all" ? null : asked && seasons.includes(asked) ? asked : seasons[0] ?? null;
  const t = seasonTotals(matches, season);

  const [photo, crest, logo] = await Promise.all([
    picture(player.photo_url),
    picture(team?.logo_url),
    federationLogo(url.origin),
  ]);
  const name = `${player.first_name ?? ""} ${player.last_name ?? ""}`.trim();
  const stats = [
    { v: t.appearances, l: "Matches" },
    { v: t.tries, l: "Tries" },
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
              <div style={{ display: "flex", marginTop: 22, fontSize: 28, color: C.yellow }}>{ratingLabel(t.avgRating)} season</div>
            ) : null}
          </div>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 60, padding: "36px 0", borderTop: `2px solid ${C.line}`, borderBottom: `2px solid ${C.line}` }}>
          {stats.map((s) => (
            <div key={s.l} style={{ display: "flex", flexDirection: "column", alignItems: "center", flex: 1 }}>
              <div style={{ display: "flex", fontFamily: "Anton", fontSize: 110, lineHeight: 1 }}>{String(s.v)}</div>
              <div style={{ display: "flex", fontSize: 24, color: C.slate, textTransform: "uppercase", letterSpacing: 2, marginTop: 10 }}>{s.l}</div>
            </div>
          ))}
        </div>
        {t.best ? (
          <div style={{ display: "flex", marginTop: 30, fontSize: 28, color: C.slate }}>
            Best: {t.best.rating?.toFixed(1)} v {t.best.opponent}
            {t.wins ? ` · ${t.wins} win${t.wins === 1 ? "" : "s"}` : ""}
          </div>
        ) : null}
      </div>
    </Frame>,
    SIZE
  );
  if (url.searchParams.get("download")) {
    res.headers.set("Content-Disposition", `attachment; filename="${name.replace(/[^a-z0-9]+/gi, "-")}-${season ?? "career"}.png"`);
  }
  return res;
}
