"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { MailAddress, Profile } from "@/lib/types";
import { EMAIL_RE, domOf, hasPerm } from "@/lib/mail-helpers";

export default function SettingsModal({
  profile,
  addresses,
  sendingDomain,
  onClose,
  onChanged,
  toast,
}: {
  profile: Profile;
  addresses: MailAddress[];
  sendingDomain: string;
  onClose: () => void;
  onChanged: () => void;
  toast: (msg: string, kind?: "ok" | "warn") => void;
}) {
  const supabase = createClient();
  const [name, setName] = useState("");
  const [addr, setAddr] = useState("");
  const [sig, setSig] = useState("");
  const [signature, setSignature] = useState(profile.signature || "");
  const [busy, setBusy] = useState(false);

  // Kurum adresleri yönetimi
  const canManage = hasPerm(profile, "mail.manage");
  const institution = addresses.filter((a) => !a.custom);
  const [iId, setIId] = useState<string | null>(null);
  const [iAddr, setIAddr] = useState("");
  const [iName, setIName] = useState("");
  const [iRecv, setIRecv] = useState(true);
  const [iSend, setISend] = useState(true);
  const [iActive, setIActive] = useState(true);
  const [iCatch, setICatch] = useState(false);
  const [iSig, setISig] = useState("");

  function editAddr(a: MailAddress) {
    setIId(a.id);
    setIAddr(a.address);
    setIName(a.name);
    setIRecv(a.receive);
    setISend(a.send);
    setIActive(a.active);
    setICatch(a.catch_all);
    setISig(a.signature);
  }
  function resetAddr() {
    setIId(null);
    setIAddr("");
    setIName("");
    setIRecv(true);
    setISend(true);
    setIActive(true);
    setICatch(false);
    setISig("");
  }
  async function saveAddr() {
    const a = iAddr.trim().toLocaleLowerCase("tr");
    if (!EMAIL_RE.test(a)) return toast("Geçerli bir e-posta adresi girin", "warn");
    if (!iRecv && !iSend) return toast("En az Gelen ya da Giden açık olmalı", "warn");
    const payload = {
      address: a,
      name: iName.trim() || a,
      receive: iRecv,
      send: iSend,
      active: iActive,
      signature: iSig.trim(),
      custom: false,
      system: false,
      catch_all: iCatch,
      domain: iCatch ? domOf(a) : "",
    };
    if (iId) {
      const { error } = await supabase.from("mail_addresses").update(payload).eq("id", iId);
      if (error) return toast("Güncellenemedi: " + error.message, "warn");
      toast("Adres güncellendi");
    } else {
      if (addresses.some((x) => x.address.toLocaleLowerCase("tr") === a))
        return toast("Bu adres zaten tanımlı", "warn");
      const { error } = await supabase
        .from("mail_addresses")
        .insert({ ...payload, use_template: true, via_domain: "" });
      if (error) return toast("Eklenemedi: " + error.message, "warn");
      toast("Adres eklendi");
    }
    resetAddr();
    onChanged();
  }
  async function removeAddr(id: string, address: string) {
    if (!confirm(`“${address}” adresi silinsin mi? Bu adrese ait konuşmalar da silinir.`)) return;
    const { error } = await supabase.from("mail_addresses").delete().eq("id", id);
    if (error) return toast("Silinemedi: " + error.message, "warn");
    toast("Adres silindi");
    onChanged();
  }

  const sendable = addresses.filter((a) => a.send && a.active && !a.system);

  const via = (() => {
    const d = domOf(addr);
    const sd = (sendingDomain || "").toLocaleLowerCase("tr");
    if (!addr) return null;
    if (!sd || sd === d)
      return { aligned: true as const, text: "Hizalı — alıcı “via” görmez." };
    return {
      aligned: false as const,
      text: `From (${d}) ile gönderim alanı (${sd}) farklı → alıcı “via ${sd}” görür. ${d} alanında DMARC p=reject varsa ileti reddedilebilir.`,
    };
  })();

  async function addIdentity() {
    const a = addr.trim().toLocaleLowerCase("tr");
    if (!EMAIL_RE.test(a)) return toast("Geçerli bir gönderen e-posta adresi girin", "warn");
    if (addresses.some((x) => x.address.toLocaleLowerCase("tr") === a))
      return toast("Bu adres zaten tanımlı", "warn");
    setBusy(true);
    const { error } = await supabase.from("mail_addresses").insert({
      address: a,
      name: name.trim() || a,
      receive: false,
      send: true,
      active: true,
      system: false,
      signature: sig.trim(),
      via_domain: sendingDomain || "",
      use_template: false,
      custom: true,
      owner: profile.id,
    });
    setBusy(false);
    if (error) return toast("Eklenemedi: " + error.message, "warn");
    setName("");
    setAddr("");
    setSig("");
    toast("Gönderen kimliği eklendi");
    onChanged();
  }

  async function removeIdentity(id: string, address: string) {
    if (!confirm(`“${address}” gönderen kimliği silinsin mi?`)) return;
    const { error } = await supabase.from("mail_addresses").delete().eq("id", id);
    if (error) return toast("Silinemedi: " + error.message, "warn");
    toast("Kimlik silindi");
    onChanged();
  }

  async function saveSignature() {
    const { error } = await supabase
      .from("profiles")
      .update({ signature })
      .eq("id", profile.id);
    if (error) return toast("İmza kaydedilemedi: " + error.message, "warn");
    toast("İmza kaydedildi");
    onChanged();
  }

  const inp =
    "mt-1 h-9 w-full rounded-lg border border-line bg-white px-2.5 text-[12.5px] outline-none focus:border-brand";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4">
      <div className="absolute inset-0 animate-fade-in bg-black/35" onClick={onClose} />
      <div className="animate-pop-in relative z-10 flex max-h-full w-full flex-col overflow-hidden bg-canvas shadow-2xl sm:w-[95vw] sm:max-w-2xl sm:rounded-xl">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line bg-white px-5 py-3.5">
          <h2 className="text-[14.5px] font-semibold tracking-tight">Ayarlar</h2>
          <button
            onClick={onClose}
            aria-label="Kapat"
            className="grid h-8 w-8 place-items-center rounded-lg text-[#4b4f58] hover:bg-canvas"
          >
            ✕
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto bg-white px-5 py-4 text-[12px]">
          {/* Kurum adresleri (yönetim) */}
          {canManage && (
            <section>
              <h3 className="text-[13px] font-semibold">Kurum adresleri</h3>
              <p className="mt-1 text-[11.5px] text-mute">
                Gelen/giden paylaşımlı kutular (ör. destek@sirketiniz.com). Buradan ekleyip
                düzenleyin; tüm personel erişir.
              </p>
              <div className="mt-2 divide-y divide-line rounded-lg border border-line">
                {institution.length === 0 && (
                  <p className="px-3 py-3 text-[11.5px] text-mute">Henüz kurum adresi yok.</p>
                )}
                {institution.map((a) => (
                  <div key={a.id} className="flex items-center justify-between gap-3 px-3 py-2">
                    <div className="min-w-0">
                      <b className="font-medium">{a.address}</b>
                      <span className="block truncate text-[11.5px] text-mute">
                        {a.name} ·{" "}
                        {[a.receive ? "Gelen" : "", a.send ? "Giden" : ""].filter(Boolean).join(" + ") || "—"}
                        {a.catch_all && ` · catch-all @${a.domain}`}
                        {!a.active && " · pasif"}
                        {a.system && " · sistem"}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        onClick={() => editAddr(a)}
                        className="rounded px-2 py-1 text-[11.5px] font-medium text-brand hover:bg-canvas"
                      >
                        Düzenle
                      </button>
                      <button
                        onClick={() => removeAddr(a.id, a.address)}
                        aria-label={`${a.address} sil`}
                        className="grid h-6 w-6 place-items-center rounded text-[15px] leading-none text-down hover:bg-canvas"
                      >
                        ×
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-3 rounded-lg border border-line p-3">
                <p className="mb-2 text-[12px] font-medium">{iId ? "Adresi düzenle" : "Yeni kurum adresi"}</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="block">
                    <span className="text-[11.5px] font-medium text-[#4b4f58]">E-posta adresi</span>
                    <input
                      value={iAddr}
                      onChange={(e) => setIAddr(e.target.value)}
                      placeholder="destek@sirketiniz.com"
                      disabled={!!iId}
                      className={`${inp} disabled:opacity-60`}
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11.5px] font-medium text-[#4b4f58]">Görünen ad</span>
                    <input value={iName} onChange={(e) => setIName(e.target.value)} placeholder="Destek" className={inp} />
                  </label>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-4 text-[12px]">
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={iRecv} onChange={(e) => setIRecv(e.target.checked)} className="h-4 w-4 accent-[#144B69]" />
                    Gelen
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={iSend} onChange={(e) => setISend(e.target.checked)} className="h-4 w-4 accent-[#144B69]" />
                    Giden
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={iActive} onChange={(e) => setIActive(e.target.checked)} className="h-4 w-4 accent-[#144B69]" />
                    Aktif
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={iCatch} onChange={(e) => setICatch(e.target.checked)} className="h-4 w-4 accent-[#144B69]" />
                    Catch-all
                  </label>
                </div>
                {iCatch && iAddr.includes("@") && (
                  <p className="mt-1.5 rounded-md bg-canvas px-2.5 py-1.5 text-[11px] leading-relaxed text-[#4b4f58]">
                    Bu adres, <b>@{domOf(iAddr)}</b> alanına gelen <b>tüm</b> adresleri
                    (ne@{domOf(iAddr)}) karşılar. Her ileti, geldiği gerçek adrese göre listelenir
                    ve o adresten yanıtlanır.
                  </p>
                )}
                <label className="mt-2 block">
                  <span className="text-[11.5px] font-medium text-[#4b4f58]">İmza (isteğe bağlı)</span>
                  <textarea
                    value={iSig}
                    onChange={(e) => setISig(e.target.value)}
                    rows={2}
                    className="mt-1 w-full resize-y rounded-lg border border-line bg-white px-2.5 py-1.5 text-[12.5px] outline-none focus:border-brand"
                  />
                </label>
                <div className="mt-3 flex items-center gap-2">
                  <button
                    onClick={saveAddr}
                    className="h-9 rounded-lg bg-brand px-4 text-[12.5px] font-semibold text-white hover:brightness-110"
                  >
                    {iId ? "Kaydet" : "Adres ekle"}
                  </button>
                  {iId && (
                    <button
                      onClick={resetAddr}
                      className="h-9 rounded-lg border border-line px-3 text-[12.5px] font-medium hover:bg-canvas"
                    >
                      Vazgeç
                    </button>
                  )}
                </div>
                <p className="mt-2 text-[11px] text-mute">
                  Not: Adresin gerçekten alıp göndermesi için alan adının Mailgun'da MX/DKIM kurulumu
                  gerekir.
                </p>
              </div>
            </section>
          )}

          {/* Gönderen kimlikleri */}
          <section>
            <h3 className="text-[13px] font-semibold">Gönderen kimlikleriniz</h3>
            <p className="mt-1 text-[11.5px] text-mute">
              Bir e-postayı <b>kimin adına</b> gönderdiğinizi (From) belirler. Gerçek gönderim
              altyapı alanınızdan ({sendingDomain || "ayarlanmadı"}) yapılır; From farklı bir
              alandaysa alıcı bunu <b>via</b> olarak görür.
            </p>
            <div className="mt-2 divide-y divide-line rounded-lg border border-line">
              {sendable.length === 0 && (
                <p className="px-3 py-3 text-[11.5px] text-mute">Henüz gönderen kimliği yok.</p>
              )}
              {sendable.map((a) => {
                const v = domOf(a.address) !== (a.via_domain || "").toLocaleLowerCase("tr") && a.via_domain
                  ? a.via_domain
                  : "";
                return (
                  <div key={a.id} className="flex items-center justify-between gap-3 px-3 py-2">
                    <div className="min-w-0">
                      <b className="font-medium">{a.name || a.address}</b>
                      <span className="block truncate text-[11.5px] text-mute">
                        {a.address}
                        {v ? ` · via ${v}` : ""}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="rounded bg-[#eef2f6] px-1.5 py-0.5 text-[10.5px] font-medium text-[#4b4f58]">
                        {a.custom ? "özel" : "kurum"}
                      </span>
                      {a.custom && a.owner === profile.id && (
                        <button
                          onClick={() => removeIdentity(a.id, a.address)}
                          aria-label={`${a.address} sil`}
                          className="grid h-6 w-6 place-items-center rounded text-[15px] leading-none text-down hover:bg-canvas"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-3 rounded-lg border border-line p-3">
              <p className="mb-2 text-[12px] font-medium">Yeni kimlik ekle</p>
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="block">
                  <span className="text-[11.5px] font-medium text-[#4b4f58]">Görünen ad</span>
                  <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ahmet Yılmaz" className={inp} />
                </label>
                <label className="block">
                  <span className="text-[11.5px] font-medium text-[#4b4f58]">Gönderen e-posta (From)</span>
                  <input value={addr} onChange={(e) => setAddr(e.target.value)} placeholder="ahmet@korel.com" className={inp} />
                </label>
              </div>
              <label className="mt-2 block">
                <span className="text-[11.5px] font-medium text-[#4b4f58]">İmza (isteğe bağlı)</span>
                <textarea
                  value={sig}
                  onChange={(e) => setSig(e.target.value)}
                  rows={2}
                  className="mt-1 w-full resize-y rounded-lg border border-line bg-white px-2.5 py-1.5 text-[12.5px] outline-none focus:border-brand"
                />
              </label>
              <div className="mt-3 rounded-lg border border-line bg-canvas px-3 py-2 text-[11.5px] leading-relaxed">
                {!via ? (
                  <span className="text-mute">Alıcının göreceği gönderen burada önizlenir.</span>
                ) : (
                  <>
                    <b>{name || addr}</b> <span className="text-mute">&lt;{addr}&gt;</span>
                    {!via.aligned && <span className="font-medium text-[#8a6d1a]"> via {sendingDomain}</span>}
                    <br />
                    <span className={via.aligned ? "text-up" : "text-[#8a6d1a]"}>{via.text}</span>
                  </>
                )}
              </div>
              <button
                onClick={addIdentity}
                disabled={busy}
                className="mt-3 h-9 rounded-lg bg-brand px-4 text-[12.5px] font-semibold text-white hover:brightness-110 disabled:opacity-60"
              >
                Kimlik ekle
              </button>
            </div>
          </section>

          {/* İmza */}
          <section>
            <h3 className="text-[13px] font-semibold">İmzanız</h3>
            <p className="mt-1 text-[11.5px] text-mute">Her yeni iletinin sonuna eklenir.</p>
            <textarea
              value={signature}
              onChange={(e) => setSignature(e.target.value)}
              rows={4}
              className="mt-2 w-full resize-y rounded-lg border border-line bg-white px-3 py-2 text-[12.5px] outline-none focus:border-brand"
            />
            <button
              onClick={saveSignature}
              className="mt-2 h-9 rounded-lg border border-line bg-white px-4 text-[12.5px] font-semibold hover:bg-canvas"
            >
              İmzayı kaydet
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}
