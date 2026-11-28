import { randomBytes } from "node:crypto";

/**
 * Builds an email in MIME format (the raw text format every email uses), then
 * base64url-encodes it, which is what Gmail's API expects in `message.raw`.
 *
 *   multipart/mixed
 *   ├── multipart/alternative
 *   │   ├── text/plain   (fallback for simple mail apps)
 *   │   └── text/html    (the nice version)
 *   └── attachments (e.g. the tailored resume PDF, in Phase 5)
 */

export interface MimeAttachment {
  filename: string;
  contentType: string;
  /** raw file bytes */
  content: Buffer;
}

/** Encode non-ASCII header values (names, subjects with emoji…) per RFC 2047 */
function encodeHeader(value: string) {
  // eslint-disable-next-line no-control-regex
  return /^[\x00-\x7F]*$/.test(value) ? value : `=?UTF-8?B?${Buffer.from(value, "utf8").toString("base64")}?=`;
}

function wrap76(b64: string) {
  return b64.replace(/.{1,76}/g, "$&\r\n").trimEnd();
}

function htmlToText(html: string) {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .trim();
}

export function buildMimeMessage(msg: {
  from?: string;
  to: string;
  subject: string;
  html: string;
  text?: string;
  attachments?: MimeAttachment[];
}): string {
  const mixed = `mixed_${randomBytes(8).toString("hex")}`;
  const alt = `alt_${randomBytes(8).toString("hex")}`;
  const lines: string[] = [];

  if (msg.from) lines.push(`From: ${encodeHeader(msg.from)}`);
  lines.push(`To: ${msg.to}`, `Subject: ${encodeHeader(msg.subject)}`, "MIME-Version: 1.0", `Content-Type: multipart/mixed; boundary="${mixed}"`, "");

  lines.push(`--${mixed}`, `Content-Type: multipart/alternative; boundary="${alt}"`, "");
  lines.push(`--${alt}`, 'Content-Type: text/plain; charset="UTF-8"', "Content-Transfer-Encoding: base64", "");
  lines.push(wrap76(Buffer.from(msg.text ?? htmlToText(msg.html), "utf8").toString("base64")), "");
  lines.push(`--${alt}`, 'Content-Type: text/html; charset="UTF-8"', "Content-Transfer-Encoding: base64", "");
  lines.push(wrap76(Buffer.from(msg.html, "utf8").toString("base64")), "");
  lines.push(`--${alt}--`, "");

  for (const file of msg.attachments ?? []) {
    lines.push(
      `--${mixed}`,
      `Content-Type: ${file.contentType}; name="${file.filename}"`,
      `Content-Disposition: attachment; filename="${file.filename}"`,
      "Content-Transfer-Encoding: base64",
      "",
      wrap76(file.content.toString("base64")),
      "",
    );
  }
  lines.push(`--${mixed}--`);

  return Buffer.from(lines.join("\r\n"), "utf8").toString("base64url");
}
