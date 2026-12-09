"use client";

import { useEffect, useRef, useState } from "react";
import type { MailAddress } from "@/lib/types";
import { sendMailAction } from "@/app/actions/mail";
import { EMAIL_RE, domOf } from "@/lib/mail-helpers";
import { Icon } from "./icons";

export interface ComposeSpec {
  key: string;
  mode: "new" | "reply";
  threadId?: string;
  from: string;
  to: string;
  subject: string;
  body: string;
}

interface WinState {
  to: string;
  cc: string;
  bcc: string;
  from: string;
  subject: string;
  body: string;
  min: boolean;
  showCc: boolean;
  sending: boolean;
}

const splitList = (s: string) =>
  s
    .split(/[,;]/)
    .map((x) => x.trim())
    .filter(Boolean);

export default function ComposeDock({
  specs,
  addresses,
  sendingDomain,
  onClose,
  onSent,
  toast,
}: {
  specs: ComposeSpec[];
  addresses: MailAddress[];
  sendingDomain: string;
  onClose: (key: string) => void;
  onSent: (threadId: string) => void;
  toast: (msg: string, kind?: "ok" | "warn") => void;
}) {
  const tx = addresses.filter((a) => a.send && a.active && !a.system);
  // Catch-all alanı varsa From serbest yazılabilir (ne@destek.eu.com)
  const catchDomains = addresses
    .filter((a) => a.catch_all && a.send && a.active)
    .map((a) => a.domain)
    .filter(Boolean);
  const allowFreeFrom = catchDomains.length > 0;
  const [state, setState] = useState<Record<string, WinState>>({});
  const seen = useRef<Set<string>>(new Set());

  // Yeni spec geldiğinde pencere durumu oluştur, kaybolanı temizle
  useEffect(() => {
    setState((prev) => {
      const next = { ...prev };
      const keys = new Set(specs.map((s) => s.key));
      for (const s of specs) {
        if (!seen.current.has(s.key)) {
          seen.current.add(s.key);
          next[s.key] = {
            to: s.to,
            cc: "",
            bcc: "",
            from: s.from || tx[0]?.address || "",
            subject: s.subject,
            body: s.body,
            min: false,
            showCc: false,
            sending: false,
          };
        }
      }
      for (const k of Object.keys(next)) if (!keys.has(k)) delete next[k];
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [specs]);

  const patch = (key: string, p: Partial<WinState>) =>
    setState((s) => ({ ...s, [key]: { ...s[key], ...p } }));

  async function send(spec: ComposeSpec) {
    const w = state[spec.key];
    if (!w) return;
    const to = w.to.trim();
    if (!EMAIL_RE.test(to)) return toast("Geçerli bir alıcı adresi girin", "warn");
    patch(spec.key, { sending: true });
    const res = await sendMailAction({
      mode: spec.mode,
      threadId: spec.threadId,
      fromAddress: w.from,
      to,
      cc: splitList(w.cc),
      bcc: splitList(w.bcc),
      subject: w.subject,
      body: w.body,
    });
    if (res.ok) {
      toast("İleti gönderildi");
      onSent(res.threadId);
      onClose(spec.key);
    } else {
      patch(spec.key, { sending: false });
      toast(res.error, "warn");
    }
  }

  if (!specs.length) return null;

  return (
    <div className="pointer-events-none fixed bottom-0 right-5 z-40 flex max-w-[calc(100vw-24px)] flex-row-reverse items-end gap-3">
      {specs.map((spec) => {
        const w = state[spec.key];
        if (!w) return null;
        const via = (() => {
          const sd = (sendingDomain || "").toLocaleLowerCase("tr");
          return sd && sd !== domOf(w.from) ? sd : "";
        })();
        return (
          <section
            key={spec.key}
            role="dialog"
            aria-label="Yeni ileti"
            className="pointer-events-auto flex flex-col rounded-t-[10px] border border-b-0 border-[#cdd5dc] bg-white shadow-[0_6px_24px_rgba(32,33,36,.22)]"
            style={{
              width: w.min ? 260 : "min(520px, calc(100vw - 16px))",
              height: w.min ? 40 : "min(560px, calc(100vh - 72px))",
            }}
          >
            <header
              className="flex h-10 shrink-0 cursor-pointer items-center justify-between rounded-t-[9px] border-b border-[#dde3e8] bg-[#eef2f6] px-3 text-[#202124]"
              onClick={(e) => {
                if ((e.target as HTMLElement).closest("button")) return;
                patch(spec.key, { min: !w.min });
              }}
            >
              <span className="truncate text-[12.5px] font-semibold">
                {w.subject.trim() || "Yeni ileti"}
              </span>
              <span className="flex items-center gap-0.5">
                <button
                  onClick={() => patch(spec.key, { min: !w.min })}
                  className="grid h-7 w-7 place-items-center rounded text-[15px] leading-none text-[#444746] hover:bg-black/10"
                  aria-label="Küçült/büyüt"
                >
                  —
                </button>
                <button
                  onClick={() => onClose(spec.key)}
                  className="grid h-7 w-7 place-items-center rounded text-[#444746] hover:bg-black/10"
                  aria-label="Kapat"
                >
                  <Icon name="close" className="h-4 w-4" />
                </button>
              </span>
            </header>

            {!w.min && (
              <div className="flex min-h-0 flex-1 flex-col">
                <div className="flex items-center gap-2 border-b border-line px-3 py-1.5 text-[12.5px]">
                  <span className="w-12 shrink-0 text-[#4b4f58]">Kime</span>
                  <input
                    value={w.to}
                    onChange={(e) => patch(spec.key, { to: e.target.value })}
                    placeholder="E-posta adresi"
                    className="h-6 w-full bg-transparent outline-none placeholder:text-mute"
                  />
                  <button
                    onClick={() => patch(spec.key, { showCc: !w.showCc })}
                    className="shrink-0 text-[11.5px] font-medium text-brand hover:underline"
                  >
                    Bilgi/Gizli
                  </button>
                </div>
                {w.showCc && (
                  <>
                    <div className="flex items-center gap-2 border-b border-line px-3 py-1.5 text-[12.5px]">
                      <span className="w-12 shrink-0 text-[#4b4f58]">Bilgi</span>
                      <input
                        value={w.cc}
                        onChange={(e) => patch(spec.key, { cc: e.target.value })}
                        className="h-6 w-full bg-transparent outline-none"
                      />
                    </div>
                    <div className="flex items-center gap-2 border-b border-line px-3 py-1.5 text-[12.5px]">
                      <span className="w-12 shrink-0 text-[#4b4f58]">Gizli</span>
                      <input
                        value={w.bcc}
                        onChange={(e) => patch(spec.key, { bcc: e.target.value })}
                        className="h-6 w-full bg-transparent outline-none"
                      />
                    </div>
                  </>
                )}
                <div className="flex items-center gap-2 border-b border-line px-3 py-1.5 text-[12.5px]">
                  <span className="w-12 shrink-0 text-[#4b4f58]">Kimden</span>
                  {allowFreeFrom ? (
                    <>
                      <input
                        value={w.from}
                        onChange={(e) => patch(spec.key, { from: e.target.value })}
                        list={`from-${spec.key}`}
                        placeholder={`ad@${catchDomains[0]}`}
                        className="h-7 min-w-0 flex-1 rounded border border-line bg-white px-1.5 text-[12.5px] font-medium outline-none focus:border-brand"
                      />
                      <datalist id={`from-${spec.key}`}>
                        {tx.map((a) => (
                          <option key={a.id} value={a.address} />
                        ))}
                      </datalist>
                    </>
                  ) : (
                    <select
                      value={w.from}
                      onChange={(e) => patch(spec.key, { from: e.target.value })}
                      className="h-7 min-w-0 flex-1 rounded border border-line bg-white px-1.5 text-[12.5px] font-medium outline-none focus:border-brand"
                    >
                      {w.from && !tx.some((a) => a.address === w.from) && (
                        <option value={w.from}>{w.from}</option>
                      )}
                      {tx.map((a) => (
                        <option key={a.id} value={a.address}>
                          {a.address}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                {via && (
                  <p className="border-b border-line px-3 py-1 text-[11px] text-[#8a6d1a]">
                    Alıcı “via {via}” görür (From: {domOf(w.from)}).
                  </p>
                )}
                <div className="flex items-center gap-2 border-b border-line px-3 py-1.5 text-[12.5px]">
                  <input
                    value={w.subject}
                    onChange={(e) => patch(spec.key, { subject: e.target.value })}
                    placeholder="Konu"
                    className="h-6 w-full bg-transparent font-medium outline-none placeholder:font-normal placeholder:text-mute"
                  />
                </div>
                <textarea
                  value={w.body}
                  onChange={(e) => patch(spec.key, { body: e.target.value })}
                  onKeyDown={(e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                      e.preventDefault();
                      send(spec);
                    }
                  }}
                  aria-label="İleti"
                  className="min-h-0 w-full flex-1 resize-none px-3 py-2.5 text-[12.5px] leading-relaxed outline-none"
                />
                <div className="flex shrink-0 items-center gap-2 border-t border-line px-3 py-2">
                  <button
                    onClick={() => send(spec)}
                    disabled={w.sending}
                    className="h-8 rounded-lg bg-brand px-4 text-[12.5px] font-semibold text-white hover:brightness-110 disabled:opacity-60"
                  >
                    {w.sending ? "Gönderiliyor…" : "Gönder"}
                  </button>
                  <span className="ml-auto text-[11px] text-mute">Ctrl+Enter gönderir</span>
                  <button
                    onClick={() => onClose(spec.key)}
                    className="h-8 rounded px-2 text-[12px] font-medium text-[#4b4f58] hover:bg-canvas"
                  >
                    Kapat
                  </button>
                </div>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
