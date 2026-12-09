import "server-only";
import crypto from "node:crypto";
import formData from "form-data";
import Mailgun from "mailgun.js";

// Mailgun istemcisi (sunucu-yalnız).
function client() {
  const key = process.env.MAILGUN_API_KEY;
  if (!key) throw new Error("MAILGUN_API_KEY tanımlı değil");
  const mailgun = new Mailgun(formData);
  return mailgun.client({
    username: "api",
    key,
    url: process.env.MAILGUN_API_BASE || "https://api.mailgun.net",
  });
}

export interface SendInput {
  fromName: string;
  fromAddress: string; // "kim adına" (From). via_domain'den farklıysa alıcı "via" görür.
  sendingDomain?: string; // Mailgun gönderim alanı; verilmezse env kullanılır
  to: string;
  cc?: string[];
  bcc?: string[];
  subject: string;
  text: string;
  html?: string | null;
  replyTo?: string;
}

export interface SendResult {
  id: string; // sağlayıcı Message-Id
  message: string;
}

// Mailgun ile e-posta gönderir. Gönderim, MAILGUN_SENDING_DOMAIN (altyapı /
// "via" alanı) üzerinden yapılır; From başka bir alan olabilir.
export async function sendMail(input: SendInput): Promise<SendResult> {
  const domain =
    (input.sendingDomain && input.sendingDomain.trim()) ||
    process.env.MAILGUN_SENDING_DOMAIN;
  if (!domain) throw new Error("MAILGUN_SENDING_DOMAIN tanımlı değil");
  const mg = client();

  const data: Record<string, unknown> = {
    from: `${input.fromName || input.fromAddress} <${input.fromAddress}>`,
    to: [input.to],
    subject: input.subject || "",
    text: input.text || "",
  };
  if (input.html) data.html = input.html;
  if (input.cc?.length) data.cc = input.cc;
  if (input.bcc?.length) data.bcc = input.bcc;
  if (input.replyTo) data["h:Reply-To"] = input.replyTo;

  // mailgun.js'in MailgunMessageData tipi gevşek; gönderim alanları string/array
  const res = await mg.messages.create(
    domain,
    data as unknown as Parameters<typeof mg.messages.create>[1],
  );
  // res.id "<...@domain>" biçiminde gelir
  return { id: String(res.id ?? ""), message: String(res.message ?? "") };
}

// Mailgun webhook/Inbound imzasını doğrular (HMAC-SHA256: timestamp+token).
// Güncel Mailgun "Webhook Signing Key" kullanır; bazı hesap/route türlerinde
// imza API key ile de üretilebildiğinden ikisini de deneriz (403 riskini kaldırır).
export function verifyMailgunSignature(params: {
  timestamp: string;
  token: string;
  signature: string;
}): boolean {
  const { timestamp, token, signature } = params;
  if (!timestamp || !token || !signature) return false;

  // Tekrar saldırısına karşı: 5 dakikadan eski damgaları reddet
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > 300) return false;

  const keys = [
    process.env.MAILGUN_WEBHOOK_SIGNING_KEY,
    process.env.MAILGUN_API_KEY,
  ].filter((k): k is string => !!k);

  const sig = Buffer.from(signature);
  return keys.some((key) => {
    const digest = crypto
      .createHmac("sha256", key)
      .update(timestamp + token)
      .digest("hex");
    const a = Buffer.from(digest);
    return a.length === sig.length && crypto.timingSafeEqual(a, sig);
  });
}
