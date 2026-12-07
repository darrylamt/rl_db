import { getAppUser } from "@/lib/auth";
import { fail } from "@/lib/api";
import { renderSeasonCard } from "@/lib/seasonCard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/player/season-card?season=2026[&download=1]
 * The signed-in player's season card (season=all for the career card).
 */
export async function GET(req: Request) {
  const user = await getAppUser();
  if (!user || user.role !== "player" || !user.playerId) return fail("Player accounts only", 403);
  const url = new URL(req.url);
  const res = await renderSeasonCard(
    user.playerId,
    url.searchParams.get("season"),
    url.origin,
    !!url.searchParams.get("download")
  );
  return res ?? fail("Not found", 404);
}
