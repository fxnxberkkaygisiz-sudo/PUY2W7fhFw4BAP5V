import { NextResponse, type NextRequest } from "next/server";
import { verifyMailgunSignature } from "@/lib/mailgun";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const normalizeSubject = (s: string) =>
  (s || "")
    .replace(/^(\s*(re|fwd|fw|yan|ilet|iletilen)\s*:\s*)+/i, "")
    .trim()
    .toLocaleLowerCase("tr");

const str = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v : "";
};

// Mailgun'ın "forward" / "store" aksiyonundan gelen e-posta.
export async function POST(request: NextRequest) {
  let fd: FormData;
  try {
    fd = await request.formData();
  } catch {
    return NextResponse.json({ error: "form bekleniyor" }, { status: 400 });
  }

  // 1) İmza doğrula
  const ok = verifyMailgunSignature({
    timestamp: str(fd, "timestamp"),
    token: str(fd, "token"),
    signature: str(fd, "signature"),
  });
  if (!ok) {
    return NextResponse.json({ error: "imza geçersiz" }, { status: 403 });
  }

  // 2) Alanları çıkar
  const recipient = str(fd, "recipient").trim().toLocaleLowerCase("tr");
  const senderEmail = (str(fd, "sender") || str(fd, "from")).trim();
  const fromHeader = str(fd, "from");
  const subject = str(fd, "subject") || "(konu yok)";
  const bodyText = str(fd, "body-plain") || str(fd, "stripped-text") || "";
  const bodyHtml = str(fd, "body-html") || str(fd, "stripped-html") || null;
  const messageId =
    str(fd, "Message-Id") || str(fd, "message-id") || str(fd, "Message-ID") || null;

  // "Ad <mail>" başlığından ad ve e-posta ayıkla
  const m = fromHeader.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  const fromName = (m ? m[1] : "").trim() || senderEmail.split("@")[0] || senderEmail;
  const fromEmail = (m ? m[2] : senderEmail).trim().toLocaleLowerCase("tr");

  const supabase = createAdminClient();

  // 3) Alıcı adresi tanı (receive açık, aktif)
  const { data: addr } = await supabase
    .from("mail_addresses")
    .select("*")
    .eq("address", recipient)
    .eq("active", true)
    .eq("receive", true)
    .maybeSingle();
  if (!addr) {
    // Tanımsız alıcı: kabul et ama yok say (Mailgun tekrar denemesin diye 200)
    return NextResponse.json({ ok: true, ignored: "bilinmeyen alıcı" });
  }

  // 4) Idempotency: aynı Message-Id daha önce işlendiyse çık
  if (messageId) {
    const { data: dup } = await supabase
      .from("messages")
      .select("id")
      .eq("mailgun_id", messageId)
      .maybeSingle();
    if (dup) return NextResponse.json({ ok: true, duplicate: true });
  }

  const nowIso = new Date().toISOString();
  const normSub = normalizeSubject(subject);

  // 5) Mevcut konuşmayı bul (aynı kutu + gönderen + konu), yoksa oluştur
  let threadId: string | null = null;
  const { data: candidates } = await supabase
    .from("threads")
    .select("id, subject")
    .eq("address_id", addr.id)
    .eq("from_email", fromEmail)
    .in("folder", ["inbox", "archive", "spam", "sent"])
    .order("last_ts", { ascending: false })
    .limit(10);
  if (candidates) {
    const hit = candidates.find((t) => normalizeSubject(t.subject) === normSub);
    if (hit) threadId = hit.id;
  }

  if (threadId) {
    await supabase
      .from("threads")
      .update({ folder: "inbox", read: false, status: "open", last_ts: nowIso })
      .eq("id", threadId);
  } else {
    const { data: th } = await supabase
      .from("threads")
      .insert({
        address_id: addr.id,
        subject,
        from_name: fromName,
        from_email: fromEmail,
        folder: "inbox",
        read: false,
        status: "open",
        last_ts: nowIso,
      })
      .select("id")
      .single();
    threadId = th?.id ?? null;
  }

  if (!threadId) {
    return NextResponse.json({ error: "konuşma oluşturulamadı" }, { status: 500 });
  }

  // 6) İletiyi ekle
  const { data: msg, error: msgErr } = await supabase
    .from("messages")
    .insert({
      thread_id: threadId,
      direction: "in",
      from_email: fromEmail,
      from_name: fromName,
      to_email: recipient,
      body_text: bodyText,
      body_html: bodyHtml,
      status: "delivered",
      mailgun_id: messageId,
    })
    .select("id")
    .single();
  if (msgErr || !msg) {
    return NextResponse.json({ error: "ileti kaydedilemedi" }, { status: 500 });
  }

  // 7) Ek metaverisi (bytes depolamadan)
  const count = Number(str(fd, "attachment-count") || "0");
  if (count > 0) {
    const rows: {
      message_id: string;
      name: string;
      size_label: string;
      bytes: number;
      content_type: string;
    }[] = [];
    for (let i = 1; i <= count; i++) {
      const f = fd.get(`attachment-${i}`);
      if (f && typeof f !== "string") {
        const file = f as File;
        const kb = file.size < 1048576 ? Math.max(1, Math.round(file.size / 1024)) + " KB" : (file.size / 1048576).toFixed(1) + " MB";
        rows.push({
          message_id: msg.id,
          name: file.name || `ek-${i}`,
          size_label: kb,
          bytes: file.size || 0,
          content_type: file.type || "application/octet-stream",
        });
      }
    }
    if (rows.length) await supabase.from("attachments").insert(rows);
  }

  return NextResponse.json({ ok: true, threadId });
}
