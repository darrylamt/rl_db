"use client";

import { useEffect, useRef, useState } from "react";

/**
 * A "select all" box for a list of checkboxes. The boxes it controls carry
 * data-group="<group>" (a space-separated list, so one box can be in several); it ticks or clears every one, shows a dash when only
 * some are ticked, and counts them.
 */
export function SelectAll({ group, label = "Select all" }: { group: string; label?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [state, setState] = useState({ ticked: 0, total: 0 });

  const boxes = () =>
    Array.from(document.querySelectorAll<HTMLInputElement>(`input[type=checkbox][data-group~="${group}"]`));

  useEffect(() => {
    const sync = () => {
      const all = boxes();
      const ticked = all.filter((b) => b.checked).length;
      setState({ ticked, total: all.length });
      if (ref.current) {
        ref.current.checked = all.length > 0 && ticked === all.length;
        ref.current.indeterminate = ticked > 0 && ticked < all.length;
      }
    };
    sync();
    document.addEventListener("change", sync);
    return () => document.removeEventListener("change", sync);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [group]);

  return (
    <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
      <input
        ref={ref}
        type="checkbox"
        className="h-4 w-4"
        onChange={(e) => {
          for (const b of boxes()) b.checked = e.target.checked;
          document.dispatchEvent(new Event("change"));
        }}
      />
      {label}
      {state.ticked > 0 && <span className="text-slate-400">({state.ticked} of {state.total} ticked)</span>}
    </label>
  );
}
