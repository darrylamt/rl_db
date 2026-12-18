"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Search and pagination for a list the server has already rendered.
 *
 * Wrap any list or table in it. Rows are `tbody > tr`, the children of
 * anything marked `data-rows`, and anything marked `data-row`; the search matches a row's `data-search` attribute when it has
 * one, otherwise its visible text. Rows that do not match, or fall outside
 * the current page, are hidden — nothing is refetched, so it suits the many
 * pages that already load the whole list and only needed it to be usable.
 *
 * Filters: pass `filters={[{ key: "status", label: "Status" }]}` and give
 * each row `data-f-status="…"`; a dropdown is built from the values found.
 * A row may hold several values for one filter, separated by "|".
 *
 * A section of rows (a season, a club) can carry `data-group-head` and a
 * `data-group` value; rows inside it belong to it, and it is hidden when
 * none of its rows are on screen.
 */
export function ListControls({
  children,
  pageSize = 25,
  placeholder = "Search…",
  tone = "light",
  className = "",
  searchable = true,
  inset = false,
  filters = [],
}: {
  children: ReactNode;
  pageSize?: number;
  placeholder?: string;
  tone?: "light" | "dark";
  className?: string;
  /** Off when the page already has its own (server) search box. */
  searchable?: boolean;
  /** Pad the search bar and pager when the list sits edge to edge in a card. */
  inset?: boolean;
  filters?: { key: string; label: string }[];
}) {
  const box = useRef<HTMLDivElement>(null);
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const [options, setOptions] = useState<Record<string, string[]>>({});
  const [shown, setShown] = useState({ total: 0, matched: 0 });

  useEffect(() => {
    const root = box.current;
    if (!root) return;
    const rows = Array.from(
      root.querySelectorAll<HTMLElement>(
        "[data-row], tbody > tr, [data-rows] > *"
      )
    ).filter((r) => !r.hasAttribute("data-no-row"));
    const valuesOf = (r: HTMLElement, key: string) =>
      (r.getAttribute(`data-f-${key}`) ?? "").split("|").map((v) => v.trim()).filter(Boolean);
    const found: Record<string, string[]> = {};
    for (const f of filters) {
      const set = new Set<string>();
      for (const r of rows) valuesOf(r, f.key).forEach((v) => set.add(v));
      found[f.key] = Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    }
    setOptions((old) => (JSON.stringify(old) === JSON.stringify(found) ? old : found));
    const needle = q.trim().toLowerCase().replace(/['’]/g, "");
    const words = needle ? needle.split(/\s+/) : [];
    const matches = rows.filter((r) => {
      for (const f of filters) {
        const want = chosen[f.key];
        if (want && !valuesOf(r, f.key).includes(want)) return false;
      }
      if (!words.length) return true;
      const hay = (r.dataset.search ?? r.textContent ?? "").toLowerCase().replace(/['’]/g, "");
      return words.every((w) => hay.includes(w));
    });
    const pages = Math.max(1, Math.ceil(matches.length / pageSize));
    const p = Math.min(page, pages);
    if (p !== page) setPage(p);
    const visible = new Set(matches.slice((p - 1) * pageSize, p * pageSize));
    const liveGroups = new Set<string>();
    for (const r of rows) {
      const on = visible.has(r);
      r.hidden = !on;
      const group = r.closest<HTMLElement>("[data-group]")?.dataset.group;
      if (on && group) liveGroups.add(group);
    }
    root
      .querySelectorAll<HTMLElement>("[data-group-head]")
      .forEach((h) => {
        h.hidden = !liveGroups.has(h.dataset.group ?? "");
      });
    setShown({ total: rows.length, matched: matches.length });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, page, pageSize, children, chosen]);

  const pages = Math.max(1, Math.ceil(shown.matched / pageSize));
  const filtering = !!q || Object.values(chosen).some(Boolean);
  const dark = tone === "dark";
  const input = dark
    ? "bg-neutral-900 border-white/15 text-white placeholder:text-slate-500"
    : "bg-white border-slate-300 text-navy-900";
  const btn = dark
    ? "border-white/15 bg-neutral-900 text-white hover:border-white/40 disabled:opacity-40"
    : "border-slate-300 bg-white text-navy-900 hover:bg-slate-50 disabled:opacity-40";
  const muted = dark ? "text-slate-400" : "text-slate-600";
  const from = shown.matched === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, shown.matched);

  const pager = shown.matched > pageSize && (
    <div className={`flex items-center gap-1.5 text-sm ${muted}`}>
      <button
        type="button"
        className={`px-3 py-1.5 rounded border font-medium ${btn}`}
        disabled={page <= 1}
        onClick={() => setPage((p) => p - 1)}
      >
        ← Prev
      </button>
      <span className="px-2 text-xs whitespace-nowrap">
        Page {page} / {pages}
      </span>
      <button
        type="button"
        className={`px-3 py-1.5 rounded border font-medium ${btn}`}
        disabled={page >= pages}
        onClick={() => setPage((p) => p + 1)}
      >
        Next →
      </button>
    </div>
  );

  return (
    <div className={className}>
      {(searchable || filters.length > 0) && (
      <div className={`flex flex-wrap items-center gap-3 mb-3 ${inset ? "px-4 pt-3" : ""}`}>
        {searchable && (
        <input
          type="search"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
          placeholder={placeholder}
          aria-label="Search this list"
          className={`border rounded px-3 py-1.5 text-sm w-full sm:w-72 ${input}`}
        />
        )}
        {filters.map((f) =>
          (options[f.key] ?? []).length > 1 ? (
            <select
              key={f.key}
              aria-label={f.label}
              value={chosen[f.key] ?? ""}
              onChange={(e) => {
                setChosen((c) => ({ ...c, [f.key]: e.target.value }));
                setPage(1);
              }}
              className={`border rounded px-2 py-1.5 text-sm ${input}`}
            >
              <option value="">{`All ${f.label.toLowerCase()}`}</option>
              {options[f.key].map((v) => (
                <option key={v} value={v}>{v}</option>
              ))}
            </select>
          ) : null
        )}
        {filtering && (
          <button
            type="button"
            className={`text-xs underline ${muted}`}
            onClick={() => {
              setQ("");
              setChosen({});
              setPage(1);
            }}
          >
            clear
          </button>
        )}
        <span className={`text-xs ${muted}`}>
          {shown.total === 0
            ? ""
            : filtering
            ? `${shown.matched} of ${shown.total} match`
            : `${shown.total} in all`}
        </span>
      </div>
      )}
      <div ref={box}>{children}</div>
      {(pager || (filtering && shown.matched === 0)) && (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 text-sm mt-4 ${muted} ${inset ? "px-4 pb-3" : ""}`}
        >
          <div>
            {shown.matched === 0
              ? "Nothing matches that search."
              : `Showing ${from}–${to} of ${shown.matched}`}
          </div>
          {pager}
        </div>
      )}
    </div>
  );
}
