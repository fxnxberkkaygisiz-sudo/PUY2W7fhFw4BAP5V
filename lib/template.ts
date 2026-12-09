// Giden e-postanın temel HTML şablonu. Saf fonksiyon: hem sunucuda
// (gönderim) hem istemcide (önizleme) kullanılır. Marka nötr; ad ve
// site adresi ortam değişkeninden gelir.

const APP_NAME = process.env.NEXT_PUBLIC_APP_NAME || "Mailbox";
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "";

function escapeHtml(s: string): string {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function renderMailHtml(
  subject: string,
  body: string,
  opts: { appName?: string; siteUrl?: string; signature?: string } = {},
): string {
  const appName = opts.appName || APP_NAME;
  const siteUrl = opts.siteUrl || SITE_URL;
  const content = escapeHtml(body).replace(/\r?\n/g, "<br>");
  const site = siteUrl
    ? `<tr><td align="center" style="padding:14px 24px 22px;"><a href="${escapeHtml(
        siteUrl,
      )}" style="font-size:12.5px;font-weight:600;color:#144B69;text-decoration:none;">${escapeHtml(
        siteUrl.replace(/^https?:\/\//, ""),
      )}</a></td></tr>`
    : "";
  return (
    `<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(
      subject || "",
    )}</div>` +
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:#FFFFFF;margin:0;padding:0;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;"><tr><td align="center">` +
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" style="width:600px;max-width:100%;background:#FFFFFF;">` +
    `<tr><td style="padding:18px 24px 14px;font-size:16px;font-weight:700;color:#144B69;">${escapeHtml(
      appName,
    )}</td></tr>` +
    `<tr><td style="padding:8px 24px 6px;"><div style="font-size:14px;line-height:1.75;color:#333B47;">${content}</div></td></tr>` +
    `<tr><td style="padding:0 24px;"><div style="border-top:1px solid #E8EBEF;font-size:0;line-height:0;height:1px;">&nbsp;</div></td></tr>` +
    site +
    `</table></td></tr></table>`
  );
}
