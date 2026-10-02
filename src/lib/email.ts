import "server-only";

import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

/** A rendered email. `link` is the main action; the development outbox logs it. */
export type EmailMessage = { subject: string; html: string; text: string; link?: string };

/** Content for {@link renderEmail}. Plain strings; the layout escapes them. */
export type EmailContent = {
  /** Sentence case, no trailing full stop. */
  subject: string;
  /** Preview line that inbox lists show next to the subject. */
  preheader: string;
  heading: string;
  /** Body paragraphs above the button. */
  paragraphs: string[];
  /** The one button. */
  action: { label: string; url: string };
  /** Small print below the button. */
  note: string;
  /** Site origin, used for the logo image. */
  origin: string;
};

const FONT_STACK = "Geist, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const INK = "#09090b";
const MUTED = "#71717b";
const BORDER = "#e4e4e7";
const PAGE = "#f4f4f5";
const ELECTRIC = "#6219f3";
const COMPANY = "LumeSec Technologies GmbH";

function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function row(content: string, padding: string) {
  return `<tr><td style="padding:${padding};font-family:${FONT_STACK};">${content}</td></tr>`;
}

/**
 * Renders the branded layout: a white card with the LumeSec mark, a heading, body text, one
 * Electric button, a copyable link and a footer. Tables and inline styles only, because most
 * email clients ignore style sheets, flexbox and SVG.
 */
export function renderEmail(content: EmailContent): EmailMessage {
  const url = escapeHtml(content.action.url);
  const paragraphs = content.paragraphs
    .map((text) => row(`<p style="margin:0;font-size:15px;line-height:24px;color:${INK};">${escapeHtml(text)}</p>`, "12px 32px 0"))
    .join("");
  const button = `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" bgcolor="${ELECTRIC}" style="border-radius:8px;background-color:${ELECTRIC};"><a href="${url}" target="_blank" style="display:inline-block;padding:12px 20px;font-family:${FONT_STACK};font-size:15px;font-weight:600;line-height:20px;color:#ffffff;text-decoration:none;border-radius:8px;">${escapeHtml(content.action.label)}</a></td></tr></table>`;
  const fallback = `<p style="margin:0;font-size:13px;line-height:20px;color:${MUTED};">If the button does not work, copy this address into your browser:<br /><a href="${url}" target="_blank" style="color:${INK};word-break:break-all;">${url}</a></p>`;
  const note = `<p style="margin:0;padding-top:20px;border-top:1px solid ${BORDER};font-size:13px;line-height:20px;color:${MUTED};">${escapeHtml(content.note)}</p>`;

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="color-scheme" content="light" />
<meta name="supported-color-schemes" content="light" />
<title>${escapeHtml(content.subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:${PAGE};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(content.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${PAGE};">
<tr><td align="center" style="padding:40px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;background-color:#ffffff;border:1px solid ${BORDER};border-radius:12px;">
${row(`<img src="${escapeHtml(content.origin)}/email/lumesec-mark.png" width="24" height="25" alt="LumeSec" style="display:block;border:0;outline:none;" />`, "32px 32px 0")}
${row(`<h1 style="margin:0;font-size:22px;line-height:28px;font-weight:600;letter-spacing:-0.02em;color:${INK};">${escapeHtml(content.heading)}</h1>`, "24px 32px 4px")}
${paragraphs}
${row(button, "24px 32px 0")}
${row(fallback, "20px 32px 0")}
${row(note, "24px 32px 32px")}
</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;">
${row(`<p style="margin:0;font-size:12px;line-height:18px;color:${MUTED};">${COMPANY}</p>`, "20px 32px 0")}
</table>
</td></tr>
</table>
</body>
</html>
`;

  const text = [
    content.heading,
    ...content.paragraphs,
    `${content.action.label}: ${content.action.url}`,
    content.note,
    `--\n${COMPANY}`,
  ].join("\n\n");

  return { subject: content.subject, html, text: `${text}\n`, link: content.action.url };
}

async function sendWithResend(to: string, message: EmailMessage, apiKey: string, from: string) {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [to], subject: message.subject, html: message.html, text: message.text }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`Resend rejected the email (HTTP ${response.status}): ${detail.slice(0, 300)}`);
  }
}

function slugify(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

/** Development transport: one HTML file per email in .data/outbox, plus the link in the server log. */
async function writeToOutbox(to: string, message: EmailMessage) {
  const dir = join(process.cwd(), ".data", "outbox");
  await mkdir(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const file = join(dir, `${stamp}-${slugify(message.subject)}.html`);
  await writeFile(file, message.html, "utf8");
  console.info(`[email] ${message.subject}\n  to:   ${to}\n  link: ${message.link ?? "(none)"}\n  file: ${file}`);
}

/**
 * Sends an email through Resend's HTTP API when RESEND_API_KEY and EMAIL_FROM are set. Without
 * them, development writes to .data/outbox and production fails, so a missing key never drops
 * sign-in links silently.
 */
export async function sendEmail(to: string, message: EmailMessage) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (apiKey && from) {
    await sendWithResend(to, message, apiKey, from);
    return;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("Email is not configured: set RESEND_API_KEY and EMAIL_FROM so sign-in links can be sent.");
  }
  await writeToOutbox(to, message);
}
