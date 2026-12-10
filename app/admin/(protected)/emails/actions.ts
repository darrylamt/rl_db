"use server";

import { redirect } from "next/navigation";
import { requireFederation } from "@/lib/auth";
import { isRealAddress, sendEmail, siteOrigin } from "@/lib/email/send";
import { CATALOGUE } from "@/lib/email/templates";

const PAGE = "/admin/emails";

/** Sends one design, filled with sample details, to an inbox of the admin's choosing. */
export async function sendTestEmail(fd: FormData) {
  await requireFederation();
  const key = String(fd.get("key") ?? "");
  const to = String(fd.get("to") ?? "").trim().toLowerCase();
  const entry = CATALOGUE.find((e) => e.key === key);
  const back = (o: Record<string, string>) => redirect(`${PAGE}?${new URLSearchParams({ preview: key, ...o })}#preview`);

  if (!entry) back({ error: "Pick an email to send." });
  if (!isRealAddress(to)) back({ error: "That isn't an inbox anyone can read. Use a real address." });

  const content = entry!.sample(siteOrigin());
  const r = await sendEmail({ to, template: `test:${key}`, content: { ...content, subject: `[Test] ${content.subject}` } });
  if (r.status === "sent") back({ note: `Sent "${entry!.label}" to ${to}. It can take a minute to arrive; check spam if it doesn't.` });
  back({ error: r.detail ?? "It was not sent." });
}
