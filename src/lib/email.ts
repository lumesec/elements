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
  preview: string;
  /** Mono context on the right of the header, such as "Sign-in". */
  eyebrow: string;
  heading: string;
  /** One paragraph under the heading. */
  body: string;
  /** The one button. */
  action: { label: string; url: string };
  /** Shown under the button as "Valid N minutes // single use". */
  expiresMinutes?: number;
  /** Small print after the fallback link; defaults to {@link IGNORE}. */
  note?: string;
};

/**
 * Screen Line, email-safe, as in the SecureGrid emails: white ground, zinc ink, 1px hairlines that
 * run the full width of the email (the "screen lines"), a bordered 560px column, Geist for words and
 * Geist Mono for facts with `//` asides. Electric appears exactly once: the button. Tokens are
 * inlined; email clients read neither CSS variables nor gradients.
 */
const sl = {
  background: "#ffffff",
  foreground: "#09090b",
  muted: "#71717b",
  // Translucent zinc hairlines stay quiet on a client-darkened ground, where an opaque light grey
  // would turn into a white line; border colours are the one thing dark-mode transforms leave alone.
  border: "rgba(113,113,123,0.2)",
  line: "rgba(113,113,123,0.12)",
  // Solid equivalents for the Word engine (classic Outlook for Windows), which drops rgba().
  borderSolid: "#e4e4e7",
  lineSolid: "#eeeef0",
  surface: "#fafafa",
  electric: "#6219f3",
  onElectric: "#fafafa",
};
const sans = "Geist, 'Geist Fallback', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const mono = "'Geist Mono', ui-monospace, 'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace";

const PRODUCT_LINE = "Elements is a product of LumeSec Technologies GmbH";
const LINK_FALLBACK = "Button not working? Copy this link into your browser:";
export const IGNORE = "Didn't request this? Ignore this email. Nothing will happen.";
const expires = (minutes: number) => `Valid ${minutes} minutes // single use`;

/** Twelve pixels in zinc steps, the system's pixel motif: [opacity, Word fallback]. */
const PIXELS: [number, string][] = [
  [0.2, "#e4e4e7"],
  [0.75, "#71717b"],
  [0.35, "#d4d4d8"],
  [1, "#3f3f46"],
  [0.55, "#9f9fa9"],
  [0.2, "#e4e4e7"],
  [0.9, "#52525c"],
  [0.35, "#d4d4d8"],
  [0.75, "#71717b"],
  [1, "#3f3f46"],
  [0.2, "#e4e4e7"],
  [0.55, "#9f9fa9"],
];

function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** `1px solid <fallback>` first, then the translucent colour for every client that reads rgba(). */
function hairline(side: "top" | "left" | "right", strong: boolean) {
  return `border-${side}:1px solid ${strong ? sl.borderSolid : sl.lineSolid};border-${side}-color:${strong ? sl.border : sl.line};`;
}

const table = (style: string, inner: string, attrs = 'width="100%"') =>
  `<table role="presentation" ${attrs} cellpadding="0" cellspacing="0" border="0" style="${style}"><tbody><tr><td>${inner}</td></tr></tbody></table>`;

/** A column row inside a full-width band: the band's top border is the screen line. */
function band(inner: string, { first = false, padding = "24px 28px", tone = sl.background } = {}) {
  const column = table(`max-width:560px;${hairline("left", true)}${hairline("right", true)}background-color:${tone};`, `<div style="padding:${padding};">${inner}</div>`, 'align="center" width="100%"');
  return table(`width:100%;${hairline("top", first)}`, column, 'align="center" width="100%"');
}

const text = (style: string, inner: string) => `<p style="margin:0;${style}">${inner}</p>`;

/**
 * Renders the Screen Line layout: header with wordmark and eyebrow, heading and message, the one
 * Electric button, the fallback link in a recessed well, a note, the pixel row and the footer.
 * No images and no web fonts, so opening the email does not disclose the reader's address.
 */
export function renderEmail(content: EmailContent): EmailMessage {
  const url = escapeHtml(content.action.url);
  const note = content.note ?? IGNORE;

  const header = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tbody><tr>
<td style="font-family:${sans};font-size:16px;font-weight:600;letter-spacing:-0.2px;color:${sl.foreground};">LumeSec <span style="font-weight:500;color:${sl.muted};">Elements</span></td>
<td align="right" style="font-family:${mono};font-size:12px;color:${sl.muted};">${escapeHtml(content.eyebrow)}</td>
</tr></tbody></table>`;

  const message =
    text(`font-family:${sans};font-size:30px;line-height:34px;font-weight:500;letter-spacing:-0.9px;color:${sl.foreground};`, escapeHtml(content.heading)) +
    text(`margin-top:14px;font-family:${sans};font-size:16px;line-height:24px;color:${sl.muted};`, escapeHtml(content.body));

  // a bulletproof button: the cell carries the colour, so Outlook draws it without the link's padding
  const button =
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tbody><tr><td bgcolor="${sl.electric}" style="border-radius:8px;background-color:${sl.electric};">` +
    `<a href="${url}" target="_blank" style="display:inline-block;padding:12px 20px;font-family:${sans};font-size:15px;font-weight:500;line-height:20px;color:${sl.onElectric};text-decoration:none;border-radius:8px;">${escapeHtml(content.action.label)}</a>` +
    `</td></tr></tbody></table>` +
    (content.expiresMinutes ? text(`margin-top:16px;font-family:${mono};font-size:12px;line-height:16px;color:${sl.muted};`, escapeHtml(expires(content.expiresMinutes))) : "");

  const fallback =
    text(`margin-bottom:6px;font-family:${mono};font-size:12px;line-height:16px;color:${sl.muted};`, LINK_FALLBACK) +
    `<a href="${url}" target="_blank" style="font-family:${mono};font-size:12px;line-height:18px;color:${sl.foreground};text-decoration:underline;word-break:break-all;">${url}</a>`;

  const pixels = `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tbody><tr>${PIXELS.map(
    ([alpha, solid]) => `<td style="padding-right:3px;"><div style="width:0;height:0;border:3px solid ${solid};border-color:rgba(113,113,123,${alpha});font-size:0;line-height:0;"></div></td>`,
  ).join("")}</tr></tbody></table>`;

  const footer = text(
    `font-family:${mono};font-size:12px;line-height:18px;color:${sl.muted};`,
    `${PRODUCT_LINE} // <a href="https://lumesec.ai" target="_blank" style="color:${sl.muted};text-decoration:underline;">lumesec.ai</a>`,
  );

  // the open end: hairlines down the sides, nothing inside
  const tail = table(
    `width:100%;${hairline("top", true)}`,
    table(`max-width:560px;${hairline("left", true)}${hairline("right", true)}height:24px;`, "", 'align="center" width="100%" height="24"'),
    'align="center" width="100%"',
  );

  // No dark-mode stylesheet, on purpose: Outlook on the web matches prefers-color-scheme against the
  // browser and then runs its own dark transform, so dark tokens end up inverted twice.
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="color-scheme" content="light" />
<meta name="supported-color-schemes" content="light" />
<title>${escapeHtml(content.subject)}</title>
</head>
<body style="margin:0;padding:0;">
<div style="display:none;overflow:hidden;line-height:1px;opacity:0;max-height:0;max-width:0;">${escapeHtml(content.preview)}${"&#8199;&#65279;&#847;".repeat(40)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${sl.background};"><tbody><tr>
<td style="padding:40px 0 48px;font-family:${sans};color:${sl.foreground};">
${band(header, { first: true, padding: "18px 28px" })}
${band(message, { padding: "36px 28px 28px" })}
${band(button, { padding: "28px 28px" })}
${band(fallback, { padding: "20px 28px", tone: sl.surface })}
${band(text(`font-family:${sans};font-size:14px;line-height:20px;color:${sl.muted};`, escapeHtml(note)), { padding: "20px 28px" })}
${band(pixels, { padding: "16px 28px" })}
${band(footer, { padding: "18px 28px" })}
${tail}
</td>
</tr></tbody></table>
</body>
</html>
`;

  const plain = [
    content.heading,
    content.body,
    `${content.action.label}: ${content.action.url}`,
    content.expiresMinutes ? expires(content.expiresMinutes) : null,
    note,
    `--\n${PRODUCT_LINE} // lumesec.ai`,
  ]
    .filter(Boolean)
    .join("\n\n");

  return { subject: content.subject, html, text: `${plain}\n`, link: content.action.url };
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
