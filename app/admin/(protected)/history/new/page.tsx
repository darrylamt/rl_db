import { FormShell } from "@/components/admin/FormShell";
import { HistoryFields } from "../fields";
import { createHistorySection } from "../actions";

export default function NewHistorySectionPage() {
  return (
    <FormShell title="Add history section" backHref="/admin/history" onSubmit={createHistorySection} submitLabel="Add section">
      <HistoryFields />
    </FormShell>
  );
}
