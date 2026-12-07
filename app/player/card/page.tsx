import Link from "next/link";
import { requirePlayer } from "@/lib/auth";
import { getPlayerMatches } from "@/lib/playerSeason";

export const dynamic = "force-dynamic";

/** The player's season as a picture to share. */
export default async function SeasonCardPage({ searchParams }: { searchParams?: { season?: string } }) {
  const { playerId } = await requirePlayer();
  const { seasons } = await getPlayerMatches(playerId);
  const season = searchParams?.season === "all" ? "all" : searchParams?.season && seasons.includes(searchParams.season) ? searchParams.season : seasons[0] ?? "all";
  const src = `/api/player/season-card?season=${season}`;

  return (
    <div className="grid gap-4">
      <div>
        <h1 className="font-display text-2xl font-bold">Your season card</h1>
        <p className="text-sm text-slate-400 mt-1">Your season in one picture, with the club you played for that year and any trophies. Career shows every club you have played for. Download it and post it on WhatsApp, Instagram or anywhere.</p>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {seasons.map((s) => (
          <Link key={s} href={`/player/card?season=${s}`} className={`px-3 py-1 rounded-full text-sm border ${s === season ? "bg-white text-black border-white" : "border-white/10 text-slate-300"}`}>{s}</Link>
        ))}
        <Link href="/player/card?season=all" className={`px-3 py-1 rounded-full text-sm border ${season === "all" ? "bg-white text-black border-white" : "border-white/10 text-slate-300"}`}>Career</Link>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="Season card" className="w-full max-w-md rounded-xl border border-white/10" />
      <a href={`${src}&download=1`} className="bg-ghanaYellow-500 hover:bg-ghanaYellow-400 text-black font-semibold text-sm px-4 py-2.5 rounded w-fit">
        Download picture
      </a>
    </div>
  );
}
