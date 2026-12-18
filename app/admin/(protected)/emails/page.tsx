import Link from "next/link";
import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/server";
import { getAppUser } from "@/lib/auth";
import { ListHeader } from "@/components/admin/ListHeader";
import { emailConfigured, fromAddress, isRealAddress, realAddresses } from "@/lib/email/send";
import { federationInbox } from "@/lib/email/recipients";
import { renderEmail } from "@/lib/email/layout";
import { CATALOGUE } from "@/lib/email/templates";
import { sendTestEmail } from "./actions";

import { ListControls } from "@/components/ListControls";
export const dynamic = "force-dynamic";

const when = (d: string) =>
  new Date(d).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Accra" });

/** What a log line's template key was, in words. */
function labelFor(template: string) {
  const test = template.startsWith("test:");
  const key = template.replace(/^test:/, "").split(":")[0];
  const label = CATALOGUE.find((e) => e.key === key)?.label ?? key;
  return test ? `${label} (test)` : label;
}

const STATUS: Record<string, string> = {
  sent: "bg-emerald-50 text-emerald-800 border-emerald-200",
  skipped: "bg-slate-50 text-slate-600 border-slate-200",
  failed: "bg-red-50 text-red-800 border-red-200",
};

/**
 * Every email the platform sends: how each one looks, who gets it, whether
 * sending is switched on, and what has gone out.
 */
export default async function EmailsPage({
  searchParams,
}: {
  searchParams?: { preview?: string; note?: string; error?: string };
}) {
  const db = createAdminClient();
  const me = await getAppUser();
  const on = emailConfigured();

  const [{ data: log, error: logError }, federation, { data: clubs }, { data: playerLogins }] = await Promise.all([
    db.from("email_log").select("email_id, created_at, template, to_email, subject, status, detail").order("created_at", { ascending: false }).limit(1000),
    federationInbox(db),
    db.from("teams").select("name, email, is_public").eq("team_type", "club").order("name"),
    db.from("app_users").select("player_id").eq("role", "player").not("player_id", "is", null),
  ]);

  const liveClubs = ((clubs ?? []) as any[]).filter((c) => c.is_public !== false);
  const clubsWithout = liveClubs.filter((c) => !realAddresses(c.email).length).map((c) => c.name as string);
  const playerIds = ((playerLogins ?? []) as any[]).map((r) => r.player_id);
  let playersWith = 0;
  for (let i = 0; i < playerIds.length; i += 150) {
    const { data } = await db.from("players").select("email").in("player_id", playerIds.slice(i, i + 150));
    playersWith += ((data ?? []) as any[]).filter((p) => isRealAddress(p.email)).length;
  }

  // Previews load their pictures from wherever this page is being served,
  // so they show before a deployment has the files.
  const h = headers();
  const here = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
  const picked = CATALOGUE.find((e) => e.key === searchParams?.preview) ?? CATALOGUE[0];
  const preview = renderEmail(picked.sample(here), here);
  const myInbox = isRealAddress(me?.email) ? me!.email! : "";

  return (
    <div className="p-4 md:p-8">
      <ListHeader title="Emails" />
      <p className="text-sm text-slate-500 mb-6 -mt-2 max-w-3xl">
        What the platform emails people, and when. Emails only ever go to real inboxes: a club&apos;s contact
        email, a player&apos;s own email, or a staff login that is a real address. Made-up sign-ins
        (@rlfg.com, @rl.com) are never written to.
      </p>

      {searchParams?.note && (
        <div className="bg-emerald-50 border border-emerald-300 text-emerald-900 text-sm px-3 py-2.5 rounded mb-4">{searchParams.note}</div>
      )}
      {searchParams?.error && (
        <div className="bg-red-50 border border-red-300 text-red-800 text-sm px-3 py-2.5 rounded mb-4">{searchParams.error}</div>
      )}

      {/* ---------------------------------------------------------- status */}
      <section className="grid md:grid-cols-2 gap-4 mb-8">
        <div className={`rounded-lg border p-5 ${on ? "bg-emerald-50 border-emerald-200" : "bg-amber-50 border-amber-300"}`}>
          <p className={`text-xs font-display tracking-widest ${on ? "text-emerald-700" : "text-amber-700"}`}>SENDING</p>
          <p className={`font-display text-2xl font-bold ${on ? "text-emerald-900" : "text-amber-900"}`}>{on ? "On" : "Off"}</p>
          <p className={`text-sm mt-1 ${on ? "text-emerald-900" : "text-amber-900"}`}>
            {on
              ? `Emails go out from ${fromAddress()}.`
              : "Everything below is designed and wired in, and each email is logged, but nothing is sent until the email service is connected. The steps are below."}
          </p>
          {process.env.EMAIL_REPLY_TO && <p className="text-sm text-emerald-900 mt-1">Replies go to {process.env.EMAIL_REPLY_TO}.</p>}
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-5 text-sm text-slate-700 space-y-2">
          <p>
            <span className="font-medium text-navy-900">Clubs:</span> {liveClubs.length - clubsWithout.length} of {liveClubs.length} have a contact
            email.
            {clubsWithout.length > 0 && (
              <span className="text-slate-500">
                {" "}
                No email yet: {clubsWithout.join(", ")}. Add it on the club&apos;s page under{" "}
                <Link href="/admin/teams" className="underline">Teams</Link>.
              </span>
            )}
          </p>
          <p>
            <span className="font-medium text-navy-900">Players:</span> {playersWith} of {playerIds.length} with a login have their own email on
            record. The rest are not emailed; their club is told about anything that concerns it.
          </p>
          <p>
            <span className="font-medium text-navy-900">Federation notices</span> (things waiting on you) go to:{" "}
            {federation.length ? federation.join(", ") : <span className="text-slate-500">nobody yet</span>}
            {process.env.EMAIL_FEDERATION_TO ? " (set by EMAIL_FEDERATION_TO)." : ". Every federation login with a real address."}
          </p>
        </div>
      </section>

      {/* ----------------------------------------------------------- setup */}
      <details open={!on} className="bg-white border border-slate-200 rounded-lg mb-8">
        <summary className="cursor-pointer px-5 py-3 font-medium text-navy-900">Connecting the email service</summary>
        <ol className="list-decimal pl-10 pr-5 pb-5 space-y-2 text-sm text-slate-700">
          <li>
            Make a free account at <span className="font-mono">resend.com</span>. The free plan sends 100 emails a day and 3,000 a month.
          </li>
          <li>
            In Resend, open <strong>Domains</strong>, add <span className="font-mono">rlghana.com</span> and copy the DNS records it lists into
            the DNS settings wherever rlghana.com is registered. Wait until Resend says the domain is verified. This is what stops the emails
            landing in spam.
          </li>
          <li>
            Open <strong>API Keys</strong> and create one with sending access.
          </li>
          <li>
            In Vercel, open the rl-db project, then <strong>Settings → Environment Variables</strong>, and add:
            <ul className="list-disc pl-5 mt-1 space-y-1">
              <li><span className="font-mono">RESEND_API_KEY</span>: the key from step 3.</li>
              <li><span className="font-mono">EMAIL_FROM</span>: <span className="font-mono">RLFG &lt;no-reply@rlghana.com&gt;</span></li>
              <li><span className="font-mono">EMAIL_REPLY_TO</span> (optional): the inbox replies should go to, e.g. the federation&apos;s.</li>
              <li><span className="font-mono">EMAIL_FEDERATION_TO</span> (optional): one inbox for &ldquo;waiting on the federation&rdquo; notices, instead of every federation login.</li>
            </ul>
          </li>
          <li>Redeploy, come back here and send yourself a test.</li>
        </ol>
      </details>

      {/* --------------------------------------------------------- designs */}
      <section id="preview" className="grid lg:grid-cols-[18rem_1fr] gap-6 mb-10">
        <nav className="bg-white border border-slate-200 rounded-lg p-2 h-fit">
          <p className="text-xs font-display tracking-widest text-gold-600 px-2 pt-1 pb-2">EVERY EMAIL ({CATALOGUE.length})</p>
          <ul>
            {CATALOGUE.map((e) => (
              <li key={e.key}>
                <Link
                  href={`/admin/emails?preview=${e.key}#preview`}
                  scroll={false}
                  className={`block rounded px-2 py-1.5 text-sm ${e.key === picked.key ? "bg-navy-900 text-white" : "text-slate-700 hover:bg-slate-100"}`}
                >
                  {e.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div className="min-w-0">
          <div className="bg-white border border-slate-200 rounded-lg p-5 mb-4">
            <h2 className="font-display text-xl font-bold text-navy-900">{picked.label}</h2>
            <dl className="grid sm:grid-cols-[7rem_1fr] gap-x-4 gap-y-1 text-sm mt-2">
              <dt className="text-slate-500">Goes to</dt>
              <dd className="text-slate-800">{picked.to}</dd>
              <dt className="text-slate-500">When</dt>
              <dd className="text-slate-800">{picked.when}</dd>
              <dt className="text-slate-500">Subject</dt>
              <dd className="text-slate-800 font-medium">{preview.subject}</dd>
            </dl>
            <form action={sendTestEmail} className="flex flex-wrap items-center gap-2 mt-4">
              <input type="hidden" name="key" value={picked.key} />
              <input
                type="email"
                name="to"
                required
                defaultValue={myInbox}
                placeholder="you@example.com"
                className="flex-1 min-w-[14rem] px-3 py-2 rounded border border-slate-300 text-sm"
              />
              <button
                disabled={!on}
                className="bg-navy-900 hover:bg-navy-800 disabled:bg-slate-300 disabled:cursor-not-allowed text-white px-4 py-2 rounded text-sm font-medium"
                title={on ? undefined : "Connect the email service first"}
              >
                Send me a test
              </button>
            </form>
          </div>

          <div className="rounded-lg border border-slate-200 overflow-hidden bg-[#f1f1ee]">
            <iframe title={`Preview: ${picked.label}`} srcDoc={preview.html} sandbox="" className="w-full h-[900px] block" />
          </div>
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer text-slate-600">Plain-text version (for mail apps that don&apos;t show designs)</summary>
            <pre className="mt-2 whitespace-pre-wrap bg-white border border-slate-200 rounded p-4 text-xs text-slate-700">{preview.text}</pre>
          </details>
        </div>
      </section>

      {/* ------------------------------------------------------------- log */}
      <section>
        <h2 className="font-display text-xl font-bold text-navy-900 mb-1">Recently</h2>
        <p className="text-sm text-slate-500 mb-3">Newest first. Only who, what and when is kept, never the email itself.</p>
        {logError ? (
          <div className="bg-red-50 border border-red-300 text-red-800 text-sm px-3 py-2.5 rounded">{logError.message}</div>
        ) : !(log ?? []).length ? (
          <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-slate-500 text-sm">Nothing yet.</div>
        ) : (
          <ListControls placeholder="Search by address, subject or status…" filters={[{ key: "status", label: "Statuses" }, { key: "template", label: "Emails" }]}>
          <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500 uppercase tracking-wide">
                <tr>
                  <th className="px-3 py-2 font-medium">When</th>
                  <th className="px-3 py-2 font-medium">Email</th>
                  <th className="px-3 py-2 font-medium">To</th>
                  <th className="px-3 py-2 font-medium">Subject</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {((log ?? []) as any[]).map((r) => (
                  <tr key={r.email_id} className="align-top" data-f-status={r.status} data-f-template={r.template}>
                    <td className="px-3 py-2 whitespace-nowrap text-slate-500">{when(r.created_at)}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{labelFor(r.template)}</td>
                    <td className="px-3 py-2 whitespace-nowrap font-mono text-xs">{r.to_email}</td>
                    <td className="px-3 py-2 min-w-[16rem]">{r.subject}</td>
                    <td className="px-3 py-2">
                      <span className={`inline-block border rounded px-1.5 py-0.5 text-xs ${STATUS[r.status] ?? STATUS.skipped}`}>{r.status}</span>
                      {r.detail && <p className="text-xs text-slate-500 mt-1 max-w-[16rem]">{r.detail}</p>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </ListControls>
        )}
      </section>
    </div>
  );
}
