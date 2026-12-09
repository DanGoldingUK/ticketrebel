// Outbound email through Amazon SES (API v2), signed with aws4fetch.
import { AwsClient } from "aws4fetch";

export async function sendEmail(env, { to, subject, text, replyTo }) {
  if (!env.AWS_ACCESS_KEY_ID || !env.AWS_SECRET_ACCESS_KEY) throw new Error("SES not configured");
  const region = env.AWS_REGION || "eu-west-2";
  const aws = new AwsClient({ accessKeyId: env.AWS_ACCESS_KEY_ID, secretAccessKey: env.AWS_SECRET_ACCESS_KEY, region, service: "ses" });
  const html = `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5;max-width:620px">${escapeHtml(text).replace(/\n/g, "<br>")}</div>`;
  const res = await aws.fetch(env.SES_ENDPOINT || `https://email.${region}.amazonaws.com/v2/email/outbound-emails`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      FromEmailAddress: env.FROM_EMAIL || "TicketRebel <cases@ticketrebel.co.uk>",
      Destination: { ToAddresses: [to] },
      ReplyToAddresses: replyTo ? [replyTo] : undefined,
      Content: { Simple: { Subject: { Data: subject }, Body: { Text: { Data: text }, Html: { Data: html } } } },
    }),
  });
  if (!res.ok) throw new Error(`SES ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return true;
}

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// ---- email with one attachment (SES raw MIME) ----
export function toBase64(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(out);
}
const wrap76 = (b64) => b64.replace(/.{1,76}/g, "$&\r\n");
const utf8 = (s) => new TextEncoder().encode(s);

export async function sendEmailWithAttachment(env, { to, subject, text, filename, bytes, contentType = "application/octet-stream" }) {
  if (!env.AWS_ACCESS_KEY_ID || !env.AWS_SECRET_ACCESS_KEY) throw new Error("SES not configured");
  const region = env.AWS_REGION || "eu-west-2";
  const aws = new AwsClient({ accessKeyId: env.AWS_ACCESS_KEY_ID, secretAccessKey: env.AWS_SECRET_ACCESS_KEY, region, service: "ses" });
  const boundary = "tr-" + crypto.randomUUID();
  const safeName = String(filename).replace(/[^\w.\-]/g, "_");
  const mime = [
    `From: ${env.FROM_EMAIL || "TicketRebel <cases@ticketrebel.co.uk>"}`,
    `To: ${to}`,
    `Subject: =?UTF-8?B?${toBase64(utf8(subject))}?=`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    wrap76(toBase64(utf8(text))),
    `--${boundary}`,
    `Content-Type: ${contentType}; name="${safeName}"`,
    `Content-Disposition: attachment; filename="${safeName}"`,
    "Content-Transfer-Encoding: base64",
    "",
    wrap76(toBase64(bytes)),
    `--${boundary}--`,
    "",
  ].join("\r\n");
  const res = await aws.fetch(env.SES_ENDPOINT || `https://email.${region}.amazonaws.com/v2/email/outbound-emails`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ Content: { Raw: { Data: toBase64(utf8(mime)) } } }),
  });
  if (!res.ok) throw new Error(`SES ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return true;
}
