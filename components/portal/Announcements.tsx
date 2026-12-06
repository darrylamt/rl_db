import type { Announcement } from "@/lib/announcements";

/** Federation announcements at the top of a club or player portal. */
export function Announcements({ items, dark = false }: { items: Announcement[]; dark?: boolean }) {
  if (!items.length) return null;
  return (
    <section className="grid gap-2 mb-6">
      {items.map((a) => (
        <article
          key={a.announcement_id}
          className={
            dark
              ? "rounded-lg border border-ghanaYellow-500/40 bg-ghanaYellow-500/5 px-4 py-3"
              : "rounded-lg border border-gold-300 bg-gold-50 px-4 py-3"
          }
        >
          <p className={`text-[10px] uppercase tracking-widest ${dark ? "text-ghanaYellow-500" : "text-gold-700"}`}>
            From the federation · {new Date(a.published_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
            {a.pinned ? " · pinned" : ""}
          </p>
          <h2 className={`font-display text-lg ${dark ? "text-white" : "text-navy-900"}`}>{a.title}</h2>
          <p className={`text-sm whitespace-pre-line ${dark ? "text-slate-300" : "text-slate-700"}`}>{a.body}</p>
        </article>
      ))}
    </section>
  );
}
