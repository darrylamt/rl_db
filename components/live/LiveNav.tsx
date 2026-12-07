"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * The /live navigation.
 *
 * On a wide screen, a tab row under the header with the current page
 * underlined. On a phone, an app-style bar fixed to the bottom with the four
 * places people go most, and "More" for the rest, rather than a row of six
 * links scrolling sideways off the top of the screen.
 */

type Tab = { href: string; label: string; icon: keyof typeof ICONS; match?: (p: string) => boolean };

const TABS: Tab[] = [
  { href: "/live", label: "Matches", icon: "ball", match: (p) => p === "/live" },
  { href: "/live/standings", label: "Table", icon: "table" },
  { href: "/live/season", label: "Season", icon: "trophy" },
  { href: "/live/records", label: "Records", icon: "star" },
  { href: "/live/values", label: "Values", icon: "chart" },
  { href: "/live/discipline", label: "Discipline", icon: "card" },
  { href: "/live/officials", label: "Officials", icon: "whistle", match: (p) => p.startsWith("/live/official") },
];
const MAIN = 4;

const ICONS = {
  ball: <><ellipse cx="12" cy="12" rx="9" ry="5.5" transform="rotate(-35 12 12)" /><path d="M9 15l6-6M10.5 10.5l3 3" /></>,
  table: <><rect x="3.5" y="4.5" width="17" height="15" rx="1.5" /><path d="M3.5 9.5h17M3.5 14.5h17M9 4.5v15" /></>,
  trophy: <><path d="M7.5 4.5h9v4a4.5 4.5 0 0 1-9 0v-4z" /><path d="M7.5 6.5H4.5a3 3 0 0 0 3 4M16.5 6.5h3a3 3 0 0 1-3 4M12 13v3.5M8.5 19.5h7M10 16.5h4v3h-4z" /></>,
  star: <path d="M12 4l2.4 5 5.4.6-4 3.7 1.1 5.3L12 16l-4.9 2.6 1.1-5.3-4-3.7 5.4-.6z" />,
  chart: <path d="M4.5 19.5h15M7 16v-4M11 16V8M15 16v-6M19 16V5" />,
  card: <><rect x="6.5" y="3.5" width="9" height="13" rx="1" transform="rotate(-10 11 10)" /><rect x="9.5" y="7.5" width="9" height="13" rx="1" transform="rotate(10 14 14)" /></>,
  whistle: <><circle cx="9" cy="14.5" r="4.5" /><path d="M12.5 11.5l7.5-4v5l-6.5 1.5M5 9l-1.5-2" /></>,
  more: <><circle cx="6" cy="12" r="1.4" /><circle cx="12" cy="12" r="1.4" /><circle cx="18" cy="12" r="1.4" /></>,
};

function Icon({ name, className = "w-5 h-5" }: { name: keyof typeof ICONS; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      {ICONS[name]}
    </svg>
  );
}

export function LiveNav() {
  const path = usePathname() ?? "/live";
  const [more, setMore] = useState(false);
  const isActive = (t: Tab) => (t.match ? t.match(path) : path === t.href || path.startsWith(`${t.href}/`) || path.startsWith(`${t.href}?`));
  const extraActive = TABS.slice(MAIN).some(isActive);

  // Close the sheet when the page changes.
  useEffect(() => setMore(false), [path]);

  return (
    <>
      {/* Wide screens: a tab row under the header. */}
      <nav aria-label="Live sections" className="hidden md:block border-t border-white/5">
        <div className="max-w-5xl mx-auto px-2 flex">
          {TABS.map((t) => {
            const on = isActive(t);
            return (
              <Link
                key={t.href}
                href={t.href}
                aria-current={on ? "page" : undefined}
                className={`relative flex items-center gap-2 px-4 py-3 text-sm transition ${
                  on ? "text-white" : "text-slate-400 hover:text-white"
                }`}
              >
                <Icon name={t.icon} className={`w-4 h-4 ${on ? "text-ghanaYellow-500" : ""}`} />
                {t.label}
                <span className={`absolute left-3 right-3 -bottom-px h-0.5 rounded-full transition ${on ? "bg-ghanaYellow-500" : "bg-transparent"}`} />
              </Link>
            );
          })}
        </div>
      </nav>

      {/* Phones: a bar fixed to the bottom, thumb's reach. */}
      <nav
        aria-label="Live sections"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-black/95 backdrop-blur border-t border-white/10 pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-5">
          {TABS.slice(0, MAIN).map((t) => {
            const on = isActive(t);
            return (
              <Link
                key={t.href}
                href={t.href}
                aria-current={on ? "page" : undefined}
                className={`flex flex-col items-center gap-0.5 py-2 text-[11px] ${on ? "text-ghanaYellow-500" : "text-slate-400"}`}
              >
                <Icon name={t.icon} />
                {t.label}
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setMore((v) => !v)}
            aria-expanded={more}
            className={`flex flex-col items-center gap-0.5 py-2 text-[11px] ${more || extraActive ? "text-ghanaYellow-500" : "text-slate-400"}`}
          >
            <Icon name="more" />
            More
          </button>
        </div>
      </nav>

      {more && (
        <>
          <button aria-label="Close" onClick={() => setMore(false)} className="md:hidden fixed inset-0 z-30 bg-black/60" />
          <div className="md:hidden fixed inset-x-0 bottom-[calc(57px+env(safe-area-inset-bottom))] z-40 mx-3 mb-2 rounded-xl border border-white/10 bg-neutral-900 overflow-hidden shadow-2xl">
            {TABS.slice(MAIN).map((t) => {
              const on = isActive(t);
              return (
                <Link
                  key={t.href}
                  href={t.href}
                  className={`flex items-center gap-3 px-4 py-3.5 text-sm border-b border-white/5 last:border-0 ${on ? "text-ghanaYellow-500" : "text-white"}`}
                >
                  <Icon name={t.icon} />
                  {t.label}
                </Link>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}
