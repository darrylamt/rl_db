import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/server";
import { ListHeader } from "@/components/admin/ListHeader";
import { DeleteRowButton } from "@/components/admin/DeleteRowButton";
import { deleteHistorySection } from "./actions";

import { ListControls } from "@/components/ListControls";
export const dynamic = "force-dynamic";

/** The History page on rlghana.com, one section per period. */
export default async function HistoryAdminPage() {
  const { data, error } = await createAdminClient()
    .from("history_sections")
    .select("section_id, period, title, body, image_urls, sort_order, published")
    .order("sort_order")
    .order("period");
  const rows = (data ?? []) as any[];

  return (
    <div className="p-4 md:p-8">
      <ListHeader title="History" addHref="/admin/history/new" addLabel="Add section" />
      <p className="text-sm text-slate-500 mb-4 -mt-2 max-w-2xl">
        The federation&rsquo;s story on the History page of rlghana.com, one section per period, in the order below.
      </p>
      {error && /does not exist|relation/i.test(error.message) ? (
        <div className="bg-amber-50 border border-amber-300 text-amber-900 text-sm px-3 py-2.5 rounded">
          Run <code className="font-mono">supabase/archive/history_sections.sql</code> to turn this on.
        </div>
      ) : error ? (
        <div className="bg-red-50 border border-red-300 text-red-800 text-sm px-3 py-2.5 rounded">{error.message}</div>
      ) : rows.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center text-slate-500">No sections yet.</div>
      ) : (
        <ListControls placeholder="Search sections…">
        <ul className="grid gap-2" data-rows>
          {rows.map((s) => (
            <li key={s.section_id} className="bg-white border border-slate-200 rounded-lg px-4 py-3 flex items-start justify-between gap-4">
              <Link href={`/admin/history/${s.section_id}`} className="min-w-0 flex-1 group">
                <p className="text-xs text-slate-500">
                  {s.period} · order {s.sort_order}
                  {!s.published && <span className="ml-2 text-amber-700">hidden</span>}
                </p>
                <p className="font-medium text-navy-900 group-hover:underline">{s.title}</p>
                <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{s.body}</p>
                <p className="text-xs text-slate-400 mt-1">{(s.image_urls ?? []).length} picture{(s.image_urls ?? []).length === 1 ? "" : "s"}</p>
              </Link>
              <DeleteRowButton id={s.section_id} action={deleteHistorySection} confirmText="Delete this history section from the website?" />
            </li>
          ))}
        </ul>
        </ListControls>
      )}
    </div>
  );
}
