"use server";

import { createClient } from "@/lib/supabase/server";
import { sendMail } from "@/lib/mailgun";
import { EMAIL_RE } from "@/lib/mail-helpers";

export interface SendActionInput {
  mode: "new" | "reply";
  threadId?: string;
  fromAddress: string;
  to: string;
  cc?: string[];
  bcc?: string[];
  subject: string;
  body: string;
}

type SendActionResult =
  | { ok: true; threadId: string }
  | { ok: false; error: string };

export async function sendMailAction(
  input: SendActionInput,
): Promise<SendActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Oturum yok." };

  // Yetki: yanıt/gönderme
  const { data: profile } = await supabase
    .from("profiles")
    .select("perms, name")
    .eq("id", user.id)
    .single();
  if (!profile || !profile.perms.includes("support.reply")) {
    return { ok: false, error: "E-posta gönderme yetkiniz yok (support.reply)." };
  }

  const to = (input.to || "").trim();
  if (!EMAIL_RE.test(to)) return { ok: false, error: "Geçerli bir alıcı adresi girin." };

  // Gönderen adres erişilebilir ve giden açık olmalı
  const { data: addr } = await supabase
    .from("mail_addresses")
    .select("*")
    .eq("address", input.fromAddress)
    .maybeSingle();
  if (!addr || !addr.send || !addr.active) {
    return { ok: false, error: "Bu adresten gönderemezsiniz." };
  }

  const subject = (input.subject || "").trim() || "(konu yok)";
  const body = input.body || "";

  // Mailgun ile gönder (düz metin — HTML şablon yok)
  let status: "delivered" | "failed" = "delivered";
  let mailgunId: string | null = null;
  let sendError = "";
  try {
    const res = await sendMail({
      fromName: addr.name || addr.address,
      fromAddress: addr.address,
      to,
      cc: input.cc?.filter((x) => EMAIL_RE.test(x)),
      bcc: input.bcc?.filter((x) => EMAIL_RE.test(x)),
      subject,
      text: body,
      replyTo: addr.address,
    });
    mailgunId = res.id || null;
  } catch (e) {
    status = "failed";
    // Mailgun.js hatasında message/details/status alanları olabilir
    const err = e as { message?: string; details?: string; status?: number };
    sendError = err.details || err.message || String(e);
    if (err.status) sendError = `${sendError} (HTTP ${err.status})`;
    console.error("Mailgun gönderim hatası:", sendError, e);
  }

  const nowIso = new Date().toISOString();

  // Konuşma
  let threadId = input.threadId || "";
  if (input.mode === "reply" && threadId) {
    const { error: upErr } = await supabase
      .from("threads")
      .update({ last_ts: nowIso, read: true })
      .eq("id", threadId);
    if (upErr) return { ok: false, error: "Konuşma güncellenemedi." };
  } else {
    const { data: th, error: thErr } = await supabase
      .from("threads")
      .insert({
        address_id: addr.id,
        subject,
        from_name: to,
        from_email: to,
        folder: "sent",
        read: true,
        status: "open",
        last_ts: nowIso,
      })
      .select("id")
      .single();
    if (thErr || !th) return { ok: false, error: "Konuşma oluşturulamadı." };
    threadId = th.id;
  }

  // İleti
  const { error: msgErr } = await supabase.from("messages").insert({
    thread_id: threadId,
    direction: "out",
    from_email: addr.address,
    from_name: addr.name || addr.address,
    to_email: to,
    body_text: body,
    body_html: null,
    status,
    sent_by: user.id,
    mailgun_id: mailgunId,
  });
  if (msgErr) return { ok: false, error: "İleti kaydedilemedi." };

  if (status === "failed") {
    return {
      ok: false,
      error: `E-posta gönderilemedi (Mailgun): ${sendError || "bilinmeyen hata"}`,
    };
  }
  return { ok: true, threadId };
}
