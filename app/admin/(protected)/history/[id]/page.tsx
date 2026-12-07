import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/server";
import { FormShell } from "@/components/admin/FormShell";
import { HistoryFields } from "../fields";
import { updateHistorySection } from "../actions";

export const dynamic = "force-dynamic";

export default async function EditHistorySectionPage({ params }: { params: { id: string } }) {
  const { data: s } = await createAdminClient().from("history_sections").select("*").eq("section_id", params.id).maybeSingle();
  if (!s) notFound();
  return (
    <FormShell title={`Edit: ${s.period}`} backHref="/admin/history" onSubmit={updateHistorySection.bind(null, params.id)} submitLabel="Save changes">
      <HistoryFields s={s} />
    </FormShell>
  );
}
