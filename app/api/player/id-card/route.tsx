import { getAppUser } from "@/lib/auth";
import { fail } from "@/lib/api";
import { getIdCardData, renderIdCard } from "@/lib/idCard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/player/id-card?side=front|back
 * The signed-in player's own ID card, for showing on their phone. Marked as
 * a digital copy; the printed card is issued by the federation.
 */
export async function GET(req: Request) {
  const user = await getAppUser();
  if (!user || user.role !== "player" || !user.playerId || user.onHold) return fail("Player accounts only", 403);
  const side = new URL(req.url).searchParams.get("side") === "back" ? "back" : "front";
  const data = await getIdCardData("player", user.playerId);
  if (!data) return fail("Not found", 404);
  return renderIdCard(data, side, { digital: true });
}
