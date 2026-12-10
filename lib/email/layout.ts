/**
 * The look every RLFG email shares: the flag strip, a black header with the
 * crest and RLFG in yellow, a white card for the message, and a quiet footer
 * saying why it arrived.
 *
 * Built from tables with inline styles, because that is what email clients
 * still render reliably (Outlook above all). Fonts are system fonts for the
 * same reason; only the RLFG wordmark asks for Anton, and falls back to a
 * heavy sans where it is not available.
 *
 * Every piece of text passes through esc(): names and notes come from what
 * clubs and players type, and must never become markup.
 */

export type EmailBlock =
  | { kind: "p"; text: string }
  | { kind: "details"; rows: { label: string; value: string; mono?: boolean }[] }
  | { kind: "button"; label: string; url: string }
  | { kind: "quote"; label?: string; text: string }
  | { kind: "note"; text: string };

export type EmailContent = {
  subject: string;
  /** The line inboxes show next to the subject. */
  preheader: string;
  /** A short tag above the heading: "Your account", "Team sheets". */
  eyebrow: string;
  heading: string;
  blocks: EmailBlock[];
  /** Why this person got it, for the footer. */
  reason: string;
};

export type RenderedEmail = { subject: string; html: string; text: string };

// Small builders, so the templates read as the email reads.
export const p = (text: string): EmailBlock => ({ kind: "p", text });
export const details = (rows: { label: string; value: string; mono?: boolean }[]): EmailBlock => ({ kind: "details", rows });
export const button = (label: string, url: string): EmailBlock => ({ kind: "button", label, url });
export const quote = (text: string, label?: string): EmailBlock => ({ kind: "quote", text, label });
export const note = (text: string): EmailBlock => ({ kind: "note", text });

const C = {
  page: "#f1f1ee",
  black: "#0a0a0a",
  ink: "#1f2937",
  muted: "#6b7280",
  slate: "#94a3b8",
  line: "#e7e7e2",
  panel: "#f7f7f4",
  yellow: "#ffff00",
  yellowTint: "#fffff0",
  red: "#ff0000",
  green: "#008000",
};

const FONT = "Helvetica, Arial, sans-serif";
const MONO = "Menlo, Consolas, 'Courier New', monospace";

export function esc(s: string): string {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Escaped, then **bold** turned into <strong>. The only markup allowed in. */
function rich(s: string): string {
  return esc(s).replace(/\*\*(.+?)\*\*/g, `<strong style="color:${C.black};">$1</strong>`);
}

const plain = (s: string) => s.replace(/\*\*(.+?)\*\*/g, "$1");

function blockHtml(b: EmailBlock): string {
  switch (b.kind) {
    case "p":
      return `<p style="margin:0 0 16px;font-family:${FONT};font-size:15px;line-height:1.6;color:${C.ink};">${rich(b.text)}</p>`;

    case "details":
      return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 20px;background:${C.panel};border:1px solid ${C.line};border-radius:8px;">
${b.rows
  .map(
    (r, i) => `<tr><td style="padding:${i === 0 ? "14px" : "10px"} 18px ${i === b.rows.length - 1 ? "14px" : "0"};font-family:${FONT};">
<div style="font-size:11px;letter-spacing:1px;text-transform:uppercase;color:${C.muted};">${esc(r.label)}</div>
<div style="margin-top:3px;font-size:15px;font-weight:bold;color:${C.black};${r.mono ? `font-family:${MONO};letter-spacing:0.5px;` : ""}word-break:break-word;">${esc(r.value)}</div>
</td></tr>`
  )
  .join("\n")}
</table>`;

    case "button":
      return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 12px;"><tr>
<td bgcolor="${C.black}" style="background:${C.black};border-radius:6px;">
<a href="${esc(b.url)}" target="_blank" style="display:inline-block;padding:14px 26px;font-family:${FONT};font-size:15px;font-weight:bold;color:${C.yellow};text-decoration:none;border-radius:6px;">${esc(b.label)} &rarr;</a>
</td></tr></table>
<p style="margin:0 0 20px;font-family:${FONT};font-size:12px;line-height:1.5;color:${C.muted};">Button not working? Copy this link into your browser:<br><a href="${esc(b.url)}" style="color:${C.muted};word-break:break-all;">${esc(b.url)}</a></p>`;

    case "quote":
      return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 20px;"><tr>
<td style="border-left:4px solid ${C.yellow};background:${C.yellowTint};padding:12px 16px;font-family:${FONT};">
${b.label ? `<div style="font-size:11px;letter-spacing:1px;text-transform:uppercase;color:${C.muted};margin-bottom:4px;">${esc(b.label)}</div>` : ""}
<div style="font-size:15px;line-height:1.55;color:${C.black};">${esc(b.text)}</div>
</td></tr></table>`;

    case "note":
      return `<p style="margin:0 0 12px;font-family:${FONT};font-size:13px;line-height:1.55;color:${C.muted};">${rich(b.text)}</p>`;
  }
}

function blockText(b: EmailBlock): string {
  switch (b.kind) {
    case "p":
    case "note":
      return plain(b.text);
    case "details":
      return b.rows.map((r) => `${r.label}: ${r.value}`).join("\n");
    case "button":
      return `${b.label}: ${b.url}`;
    case "quote":
      return `${b.label ? `${b.label}: ` : ""}"${b.text}"`;
  }
}

/** The full email, as HTML and as plain text, for one message. */
export function renderEmail(c: EmailContent, origin: string): RenderedEmail {
  const base = origin.replace(/\/$/, "");
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${esc(c.subject)}</title>
<style>
  body { margin:0; padding:0; background:${C.page}; }
  @media (max-width: 620px) {
    .card { padding: 26px 20px !important; }
    .head { padding: 16px 20px !important; }
    .h1 { font-size: 22px !important; }
  }
</style>
</head>
<body style="margin:0;padding:0;background:${C.page};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${esc(c.preheader)}${"&#8203;&nbsp;".repeat(30)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.page};">
<tr><td align="center" style="padding:24px 12px 32px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;">

<tr><td style="font-size:0;line-height:0;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td width="33%" height="6" style="height:6px;background:${C.red};font-size:0;line-height:0;">&nbsp;</td>
<td width="34%" height="6" style="height:6px;background:${C.yellow};font-size:0;line-height:0;">&nbsp;</td>
<td width="33%" height="6" style="height:6px;background:${C.green};font-size:0;line-height:0;">&nbsp;</td>
</tr></table>
</td></tr>

<tr><td class="head" bgcolor="${C.black}" style="background:${C.black};padding:18px 28px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td style="vertical-align:middle;padding-right:14px;"><img src="${base}/email/crest.png" width="41" height="48" alt="RLFG crest" style="display:block;border:0;outline:none;"></td>
<td style="vertical-align:middle;">
<div style="font-family:Anton, Impact, 'Arial Black', ${FONT};font-size:22px;letter-spacing:3px;line-height:1;color:${C.yellow};">RLFG</div>
<div style="font-family:${FONT};font-size:12px;line-height:1.3;color:${C.slate};padding-top:4px;">Rugby League Federation Ghana</div>
</td>
</tr></table>
</td></tr>

<tr><td class="card" bgcolor="#ffffff" style="background:#ffffff;padding:32px 28px 20px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 14px;"><tr>
<td bgcolor="${C.yellow}" style="background:${C.yellow};padding:4px 9px;font-family:${FONT};font-size:11px;font-weight:bold;letter-spacing:1.5px;text-transform:uppercase;color:${C.black};">${esc(c.eyebrow)}</td>
</tr></table>
<h1 class="h1" style="margin:0 0 18px;font-family:${FONT};font-size:26px;line-height:1.25;font-weight:bold;color:${C.black};">${esc(c.heading)}</h1>
${c.blocks.map(blockHtml).join("\n")}
</td></tr>

<tr><td style="padding:20px 28px 0;font-family:${FONT};font-size:12px;line-height:1.6;color:${C.muted};text-align:center;">
${esc(c.reason)}<br>
Rugby League Federation Ghana &middot; <a href="https://rlghana.com" style="color:${C.muted};">rlghana.com</a>
</td></tr>

</table>
</td></tr>
</table>
</body>
</html>`;

  const text = [
    "RLFG · Rugby League Federation Ghana",
    "",
    c.eyebrow.toUpperCase(),
    c.heading,
    "",
    ...c.blocks.map(blockText).flatMap((t) => [t, ""]),
    "--",
    c.reason,
    "Rugby League Federation Ghana · rlghana.com",
  ].join("\n");

  return { subject: c.subject, html, text };
}
