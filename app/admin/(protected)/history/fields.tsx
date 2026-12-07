import { Field, Input, Select, Textarea } from "@/components/admin/FormShell";
import { UploadOrLink } from "@/components/admin/UploadOrLink";

/** The form for one history section, shared by add and edit. */
export function HistoryFields({ s }: { s?: any }) {
  const images: string[] = s?.image_urls ?? [];
  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Field label="Period" hint="e.g. 2012-2014. Shown in the timeline.">
          <Input name="period" required defaultValue={s?.period ?? ""} placeholder="2012-2014" />
        </Field>
        <Field label="Order" hint="Lower shows first">
          <Input name="sort_order" type="number" defaultValue={s?.sort_order ?? 0} />
        </Field>
        <Field label="On the website">
          <Select name="published" defaultValue={s && !s.published ? "no" : "yes"}>
            <option value="yes">Shown</option>
            <option value="no">Hidden</option>
          </Select>
        </Field>
      </div>
      <Field label="Heading">
        <Input name="title" required defaultValue={s?.title ?? ""} placeholder="Planting the Seeds: Rugby League's Birth in Ghana (2012-2014)" />
      </Field>
      <Field label="Text" hint="Leave a blank line between paragraphs.">
        <Textarea name="body" rows={12} defaultValue={s?.body ?? ""} />
      </Field>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <Field key={i} label={`Picture ${i}`} hint={i === 1 ? "Up to four, shown beside the text." : undefined}>
            <UploadOrLink urlName={`image_${i}`} bucket="content-images" prefix="history" currentUrl={images[i - 1] ?? null} />
          </Field>
        ))}
      </div>
    </>
  );
}
