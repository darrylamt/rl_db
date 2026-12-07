import { requirePlayer } from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * The player's ID card on their phone. For showing, not printing: the
 * picture carries a "digital copy" band, there is no download, and the page
 * prints blank. The card that counts is the one the federation issues.
 */
export default async function PlayerIdPage() {
  await requirePlayer();
  return (
    <div className="grid gap-4 no-print-zone">
      <style dangerouslySetInnerHTML={{ __html: "@media print { .no-print-zone { display: none !important; } body::after { content: 'The digital ID card cannot be printed. Ask the federation for your printed card.'; display: block; padding: 2rem; font: 14px sans-serif; } }" }} />
      <div>
        <h1 className="font-display text-2xl font-bold">Your ID card</h1>
        <p className="text-sm text-slate-400 mt-1">
          Show this on your phone when asked. Officials can scan the QR code on the back to check it. It is not valid
          printed: your printed card comes from the federation.
        </p>
      </div>
      {(["front", "back"] as const).map((side) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={side}
          src={`/api/player/id-card?side=${side}`}
          alt={`ID card, ${side}`}
          draggable={false}
          className="w-full max-w-xl rounded-xl border border-white/10 select-none pointer-events-none"
        />
      ))}
    </div>
  );
}
