"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type {
  Attachment,
  MailAddress,
  Message,
  Profile,
  Thread,
} from "@/lib/types";
import {
  FOLDERS,
  STATUS_LABEL,
  fmtDt,
  fmtRel,
  hasPerm,
  initials,
  parseQuery,
  quote,
} from "@/lib/mail-helpers";
import { Icon, FICON } from "./icons";
import ComposeDock, { type ComposeSpec } from "./ComposeDock";
import SettingsModal from "./SettingsModal";

type MsgWithAtt = Message & { attachments: Attachment[] };

export default function Mailbox({
  profile,
  addresses: initialAddresses,
  sendingDomain,
  appName,
}: {
  profile: Profile;
  addresses: MailAddress[];
  sendingDomain: string;
  appName: string;
}) {
  const supabase = useMemo(() => createClient(), []);

  const [addrs, setAddrs] = useState<MailAddress[]>(initialAddresses);
  const [folder, setFolder] = useState("inbox");
  const [box, setBox] = useState<string | null>(null);
  const [chip, setChip] = useState<"all" | "unread">("all");
  const [q, setQ] = useState("");
  const [threads, setThreads] = useState<Thread[]>([]);
  const [sentMsgs, setSentMsgs] = useState<(Message & { threads: { subject: string } | null })[]>([]);
  const [current, setCurrent] = useState<string | null>(null);
  const [curMsgs, setCurMsgs] = useState<MsgWithAtt[]>([]);
  const [specs, setSpecs] = useState<ComposeSpec[]>([]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState<boolean | null>(null);
  const [toastMsg, setToastMsg] = useState<{ msg: string; kind: "ok" | "warn" } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const addrById = useMemo(() => {
    const m = new Map<string, MailAddress>();
    addrs.forEach((a) => m.set(a.id, a));
    return m;
  }, [addrs]);

  const rxAddrs = addrs.filter((a) => a.active && a.receive && !a.system);
  const txAddrs = addrs.filter((a) => a.active && a.send && !a.system);
  const canReply = hasPerm(profile, "support.reply");

  const toast = useCallback((msg: string, kind: "ok" | "warn" = "ok") => {
    setToastMsg({ msg, kind });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(null), 4000);
  }, []);

  const sign = useCallback(
    () => `\n\n--\n${profile.signature || profile.name}`,
    [profile],
  );

  // ── veri yükleme ───────────────────────────────────────────
  const loadThreads = useCallback(async () => {
    const { data } = await supabase
      .from("threads")
      .select("*")
      .order("last_ts", { ascending: false })
      .limit(500);
    if (data) setThreads(data as Thread[]);
  }, [supabase]);

  const loadSent = useCallback(async () => {
    const { data } = await supabase
      .from("messages")
      .select("*, threads(subject)")
      .eq("direction", "out")
      .order("created_at", { ascending: false })
      .limit(500);
    if (data) setSentMsgs(data as never);
  }, [supabase]);

  const loadMessages = useCallback(
    async (id: string) => {
      const { data } = await supabase
        .from("messages")
        .select("*, attachments(*)")
        .eq("thread_id", id)
        .order("created_at", { ascending: true });
      if (data) setCurMsgs(data as MsgWithAtt[]);
    },
    [supabase],
  );

  const refetchAddrs = useCallback(async () => {
    const { data } = await supabase
      .from("mail_addresses")
      .select("*")
      .eq("active", true)
      .order("created_at", { ascending: true });
    if (data) setAddrs(data as MailAddress[]);
  }, [supabase]);

  useEffect(() => {
    loadThreads();
  }, [loadThreads]);

  useEffect(() => {
    if (folder === "sent") loadSent();
  }, [folder, loadSent]);

  // ── realtime ───────────────────────────────────────────────
  const reloadRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    const schedule = () => {
      if (reloadRef.current) clearTimeout(reloadRef.current);
      reloadRef.current = setTimeout(() => {
        loadThreads();
        if (folder === "sent") loadSent();
      }, 350);
    };
    const ch = supabase
      .channel("mailbox-rt")
      .on("postgres_changes", { event: "*", schema: "public", table: "threads" }, schedule)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "messages" },
        (p: { new?: { thread_id?: string }; old?: { thread_id?: string } }) => {
          schedule();
          const tid = p.new?.thread_id || p.old?.thread_id;
          if (current && tid === current) loadMessages(current);
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [supabase, current, folder, loadThreads, loadSent, loadMessages]);

  // ── eylemler ───────────────────────────────────────────────
  async function openThread(id: string) {
    setCurrent(id);
    await loadMessages(id);
    const t = threads.find((x) => x.id === id);
    if (t && !t.read) {
      setThreads((ts) => ts.map((x) => (x.id === id ? { ...x, read: true } : x)));
      await supabase.from("threads").update({ read: true }).eq("id", id);
    }
  }

  async function mutateThread(id: string, patch: Partial<Thread>) {
    setThreads((ts) => ts.map((x) => (x.id === id ? { ...x, ...patch } : x)));
    await supabase.from("threads").update(patch).eq("id", id);
  }

  async function toggleStar(t: Thread) {
    await mutateThread(t.id, { starred: !t.starred });
  }

  async function moveFolder(id: string, target: Thread["folder"], label: string) {
    if (target === "trash" && !confirm("Konuşma çöpe taşınsın mı?")) return;
    await mutateThread(id, { folder: target });
    if (current === id) setCurrent(null);
    toast(label);
  }

  function openCompose(spec: Omit<ComposeSpec, "key">) {
    const key = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setSpecs((s) => [...s.filter((_, i) => i >= s.length - 2), { ...spec, key }]);
  }

  function composeNew() {
    if (!canReply) return toast("E-posta gönderme yetkiniz yok", "warn");
    if (!txAddrs.length) return toast("Gönderebileceğiniz bir adres yok", "warn");
    const from = (box && addrById.get(box)?.send ? addrById.get(box)!.address : txAddrs[0].address);
    openCompose({ mode: "new", from, to: "", subject: "", body: sign() });
  }

  function replyThread(t: Thread) {
    if (!canReply) return toast("Yanıt yetkiniz yok", "warn");
    const a = addrById.get(t.address_id);
    // Yanıt, iletinin geldiği adresten gitsin (ör. yardim@destek.eu.com)
    const from = t.to_address || (a && a.send ? a.address : txAddrs[0]?.address || "");
    const lastIn = [...curMsgs].reverse().find((m) => m.direction === "in") || curMsgs[curMsgs.length - 1];
    const body = `\n${sign()}\n\n${lastIn ? quote(lastIn.direction === "out" ? "Siz" : t.from_name, lastIn) : ""}`;
    openCompose({
      mode: "reply",
      threadId: t.id,
      from,
      to: t.from_email,
      subject: /^yan:/i.test(t.subject) ? t.subject : `Yan: ${t.subject}`,
      body,
    });
  }

  function forwardThread(t: Thread) {
    if (!canReply) return toast("Yetki yok", "warn");
    const a = addrById.get(t.address_id);
    const from = t.to_address || (a && a.send ? a.address : txAddrs[0]?.address || "");
    const last = curMsgs[curMsgs.length - 1];
    const fwd = last
      ? `${sign()}\n\n---------- İletilen ileti ----------\nKimden: ${last.from_name} <${last.from_email}>\nTarih: ${fmtDt(last.created_at)}\nKonu: ${t.subject}\n\n${last.body_text}`
      : sign();
    openCompose({ mode: "new", from, to: "", subject: /^ilet:/i.test(t.subject) ? t.subject : `İlet: ${t.subject}`, body: fwd });
  }

  function onSent(threadId: string) {
    loadThreads();
    if (folder === "sent") loadSent();
    openThread(threadId);
  }

  // ── liste hesaplama ────────────────────────────────────────
  const visibleThreads = useMemo(() => {
    const pq = parseQuery(q);
    const has = !!q.trim();
    const inFolder = (t: Thread) => {
      if (folder === "inbox") return t.folder === "inbox";
      if (folder === "starred") return t.starred && t.folder !== "trash";
      if (folder === "archive") return t.folder === "archive";
      if (folder === "spam") return t.folder === "spam";
      if (folder === "trash") return t.folder === "trash";
      return false;
    };
    return threads.filter((t) => {
      if (box && t.address_id !== box) return false;
      if (has) {
        if (t.folder === "trash" && folder !== "trash") return false;
        const hay = `${t.subject} ${t.from_name} ${t.from_email} ${t.last_snippet}`.toLocaleLowerCase("tr");
        if (pq.from && !`${t.from_name} ${t.from_email}`.toLocaleLowerCase("tr").includes(pq.from)) return false;
        if (pq.kutu && !(addrById.get(t.address_id)?.address || "").toLocaleLowerCase("tr").includes(pq.kutu)) return false;
        if (pq.durum && t.status !== pq.durum) return false;
        if (!pq.text.every((w) => hay.includes(w))) return false;
        return true;
      }
      if (!inFolder(t)) return false;
      if (chip === "unread" && t.read) return false;
      return true;
    });
  }, [threads, q, folder, box, chip, addrById]);

  const unreadInbox = threads.filter((t) => t.folder === "inbox" && !t.read).length;
  const unreadSpam = threads.filter((t) => t.folder === "spam" && !t.read).length;

  // ── klavye kısayolları ─────────────────────────────────────
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Escape" && current) {
        setCurrent(null);
        return;
      }
      if (typing) return;
      if (e.key === "c") {
        e.preventDefault();
        composeNew();
      } else if (e.key === "/") {
        e.preventDefault();
        document.getElementById("q")?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, box, txAddrs.length]);

  // ── parçalar ───────────────────────────────────────────────
  const curThread = current ? threads.find((t) => t.id === current) : null;

  const IconBtn = ({
    name,
    label,
    onClick,
    disabled,
    tone,
  }: {
    name: string;
    label: string;
    onClick: () => void;
    disabled?: boolean;
    tone?: string;
  }) => (
    <button
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      className={`grid h-9 w-9 place-items-center rounded-full text-[#444746] hover:bg-[#e3eaf0] disabled:opacity-40 ${tone || ""}`}
    >
      <Icon name={name} />
    </button>
  );

  return (
    <div className="flex h-full flex-col">
      {/* üst çubuk */}
      <header className="flex h-16 shrink-0 items-center gap-2 bg-canvas px-3">
        <button
          onClick={() => setMenuOpen((v) => (v === true ? null : true))}
          aria-label="Menü"
          className="grid h-10 w-10 place-items-center rounded-full text-[#444746] hover:bg-[#e3eaf0] lg:hidden"
        >
          <Icon name="menu" />
        </button>
        <div className="flex w-[210px] items-center gap-2 pl-1 max-md:hidden">
          <svg viewBox="0 0 256 256" className="h-8 w-8 shrink-0 fill-brand" role="img" aria-label={appName}>
            <path
              fillRule="evenodd"
              d="M 1.09 111.36 A 128 128 0 1 1 1.09 144.64 L 216.04 144.64 A 89.6 89.6 0 0 0 45.33 93.44 L 95.62 93.44 A 47.36 47.36 0 0 1 172.34 111.36 Z M 46.45 165.12 A 89.6 89.6 0 0 0 209.55 165.12 L 157.41 165.12 A 47.36 47.36 0 0 1 98.59 165.12 Z"
            />
          </svg>
          <span className="text-[19px] font-semibold tracking-tight text-brand">{appName}</span>
        </div>
        <label className="flex h-12 min-w-0 max-w-[720px] flex-1 items-center gap-3 rounded-full bg-[#e8eef3] px-4 text-[#444746] focus-within:bg-white focus-within:shadow-[0_1px_4px_rgba(20,75,105,.35)]">
          <Icon name="search" className="h-5 w-5" />
          <input
            id="q"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setCurrent(null);
            }}
            placeholder="Postada ara (from: kutu: durum: ek:)"
            aria-label="Postada ara"
            className="w-full bg-transparent text-[14px] text-ink outline-none placeholder:text-[#5f6368]"
          />
        </label>
        <div className="ml-auto flex items-center gap-2">
          <button
            onClick={() => setSettingsOpen(true)}
            className="h-9 rounded-full px-3 text-[13px] font-medium text-[#444746] hover:bg-[#e3eaf0]"
          >
            Ayarlar
          </button>
          <span className="hidden text-[12.5px] text-mute sm:inline">{profile.name}</span>
          <form action="/auth/signout" method="post">
            <button className="h-9 rounded-full px-3 text-[13px] font-medium text-[#444746] hover:bg-[#e3eaf0]">
              Çıkış
            </button>
          </form>
        </div>
      </header>

      <div className="relative flex min-h-0 flex-1 gap-0 pr-3">
        {/* sol menü */}
        <aside
          className={`${
            menuOpen === true
              ? "absolute inset-y-0 left-0 z-30 block bg-canvas shadow-lg"
              : "hidden lg:block"
          } w-[256px] shrink-0 overflow-y-auto pb-4`}
        >
          <button
            onClick={() => {
              composeNew();
              setMenuOpen(null);
            }}
            className="mb-4 ml-2 mt-1 flex h-14 items-center gap-3 rounded-2xl bg-[#cfe0ec] px-6 text-[14px] font-medium text-[#0f3a52] shadow-sm hover:shadow-md"
          >
            <Icon name="pen" />
            Yeni e-posta
          </button>
          <nav className="space-y-0.5" aria-label="Klasörler">
            {FOLDERS.map(([k, l]) => {
              const on = folder === k;
              const n = k === "inbox" ? unreadInbox : k === "spam" ? unreadSpam : 0;
              return (
                <button
                  key={k}
                  onClick={() => {
                    setFolder(k);
                    setCurrent(null);
                    setChip("all");
                    setQ("");
                    setMenuOpen(null);
                  }}
                  className={`flex h-8 w-full items-center gap-4 rounded-r-full pl-6 pr-3 text-left text-[13.5px] ${
                    on ? "bg-[#d6e5f0] font-semibold text-[#0f3a52]" : "text-[#202124] hover:bg-[#e8eef3]"
                  }`}
                >
                  <Icon name={FICON[k]} className="h-5 w-5" />
                  <span className="flex-1 truncate">{l}</span>
                  {n ? <b className="num text-[12px] font-semibold">{n}</b> : null}
                </button>
              );
            })}
          </nav>
          <p className="mb-1 mt-5 pl-6 text-[12.5px] font-medium text-[#444746]">
            {folder === "sent" || folder === "draft" ? "Gönderen adresler" : "Adresler"}
          </p>
          <nav className="space-y-0.5" aria-label="Adresler">
            {(folder === "sent" || folder === "draft" ? txAddrs : rxAddrs).map((a) => {
              const on = box === a.id;
              return (
                <button
                  key={a.id}
                  onClick={() => setBox(box === a.id ? null : a.id)}
                  aria-pressed={on}
                  className={`flex h-8 w-full items-center gap-4 rounded-r-full pl-6 pr-3 text-left text-[13px] ${
                    on ? "bg-[#d6e5f0] font-semibold text-[#0f3a52]" : "text-[#202124] hover:bg-[#e8eef3]"
                  }`}
                >
                  <span className="flex-1 truncate">{a.address}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* ana panel */}
        <main className="mb-3 flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl bg-white shadow-[0_0_0_1px_#e6e7ea]">
          {curThread ? (
            <ThreadPane
              t={curThread}
              addr={addrById.get(curThread.address_id)}
              msgs={curMsgs}
              canReply={canReply}
              onBack={() => setCurrent(null)}
              onStar={() => toggleStar(curThread)}
              onArchive={() =>
                moveFolder(curThread.id, curThread.folder === "archive" ? "inbox" : "archive", "Taşındı")
              }
              onSpam={() =>
                moveFolder(curThread.id, curThread.folder === "spam" ? "inbox" : "spam", "Taşındı")
              }
              onTrash={() => moveFolder(curThread.id, "trash", "Çöpe taşındı")}
              onUnread={async () => {
                await mutateThread(curThread.id, { read: false });
                setCurrent(null);
              }}
              onReply={() => replyThread(curThread)}
              onForward={() => forwardThread(curThread)}
              IconBtn={IconBtn}
            />
          ) : folder === "sent" ? (
            <SentList rows={sentMsgs} addrById={addrById} box={box} onOpen={openThread} />
          ) : folder === "draft" ? (
            <div className="p-12 text-center text-[13px] text-[#5f6368]">
              Taslaklar bu sürümde kaydedilmiyor.
            </div>
          ) : (
            <ThreadList
              rows={visibleThreads}
              addrById={addrById}
              chip={chip}
              setChip={setChip}
              onOpen={openThread}
              onStar={toggleStar}
              q={q}
            />
          )}
        </main>
      </div>

      {/* compose + ayarlar + toast */}
      <ComposeDock
        specs={specs}
        addresses={addrs}
        sendingDomain={sendingDomain}
        onClose={(key) => setSpecs((s) => s.filter((x) => x.key !== key))}
        onSent={onSent}
        toast={toast}
      />
      {settingsOpen && (
        <SettingsModal
          profile={profile}
          addresses={addrs}
          sendingDomain={sendingDomain}
          onClose={() => setSettingsOpen(false)}
          onChanged={refetchAddrs}
          toast={toast}
        />
      )}
      {toastMsg && (
        <div
          className={`fixed bottom-4 left-4 z-[80] flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-[12.5px] text-white shadow-lg ${
            toastMsg.kind === "warn" ? "bg-[#7a1f19]" : "bg-[#16181d]"
          }`}
        >
          {toastMsg.msg}
        </div>
      )}
    </div>
  );
}

// ── liste paneli ─────────────────────────────────────────────
function ThreadList({
  rows,
  addrById,
  chip,
  setChip,
  onOpen,
  onStar,
  q,
}: {
  rows: Thread[];
  addrById: Map<string, MailAddress>;
  chip: "all" | "unread";
  setChip: (c: "all" | "unread") => void;
  onOpen: (id: string) => void;
  onStar: (t: Thread) => void;
  q: string;
}) {
  return (
    <>
      <div className="flex shrink-0 items-center gap-2 border-b border-line px-3 py-1.5">
        <div className="flex items-center gap-1 text-[12.5px] text-[#444746]">
          {([["all", "Tümü"], ["unread", "Okunmamış"]] as const).map(([k, l]) => (
            <button
              key={k}
              onClick={() => setChip(k)}
              className={`h-8 rounded-full border px-3 text-[12.5px] font-medium ${
                chip === k ? "border-[#a9c3d6] bg-[#d6e5f0] text-[#0f3a52]" : "border-line hover:bg-[#f1f5f8]"
              }`}
            >
              {l}
            </button>
          ))}
        </div>
        <span className="num ml-auto text-[12px] text-[#5f6368]">{rows.length} konuşma</span>
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto">
        {rows.length === 0 && (
          <li className="p-12 text-center text-[13px] text-[#5f6368]">
            {q ? "Aramayla eşleşen konuşma yok." : "Bu klasörde konuşma yok."}
          </li>
        )}
        {rows.map((t) => {
          const u = !t.read;
          return (
            <li
              key={t.id}
              onClick={() => onOpen(t.id)}
              className={`group relative flex h-10 cursor-pointer items-center gap-1 border-b border-line pl-2 pr-4 text-[13.5px] ${
                u ? "bg-white" : "bg-[#f4f7fa]"
              } hover:z-10 hover:shadow-[0_1px_3px_rgba(0,0,0,.25)]`}
            >
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onStar(t);
                }}
                aria-label={t.starred ? "Yıldızı kaldır" : "Yıldızla"}
                className={`grid h-8 w-8 shrink-0 place-items-center rounded-full ${
                  t.starred ? "text-[#f4b400]" : "text-[#9aa0a6] hover:text-[#5f6368]"
                }`}
              >
                <Icon name={t.starred ? "star1" : "star0"} className="h-5 w-5" />
              </button>
              <span className={`w-[190px] shrink-0 truncate pr-3 ${u ? "font-semibold" : ""}`}>
                {t.from_name || t.from_email}
                {t.msg_count > 1 ? <span className="num ml-1 text-[12px] font-normal text-[#5f6368]">{t.msg_count}</span> : null}
              </span>
              <span className="flex min-w-0 flex-1 items-center gap-2">
                <span className="truncate">
                  <span className={u ? "font-semibold" : ""}>{t.subject}</span>
                  <span className="text-[#5f6368]"> – {t.last_dir === "out" ? "Siz: " : ""}{t.last_snippet}</span>
                </span>
              </span>
              <span className="shrink-0 rounded bg-[#e3eaf0] px-1.5 text-[11.5px] text-[#444746]">
                {t.to_address || addrById.get(t.address_id)?.address}
              </span>
              <span className={`num w-20 shrink-0 whitespace-nowrap text-right text-[12px] ${u ? "font-semibold text-ink" : "text-[#5f6368]"}`}>
                {fmtRel(t.last_ts)}
              </span>
            </li>
          );
        })}
      </ul>
    </>
  );
}

// ── gönderilen listesi ───────────────────────────────────────
function SentList({
  rows,
  addrById,
  box,
  onOpen,
}: {
  rows: (Message & { threads: { subject: string } | null })[];
  addrById: Map<string, MailAddress>;
  box: string | null;
  onOpen: (id: string) => void;
}) {
  const filtered = box
    ? rows.filter((m) => addrById.get(box)?.address === m.from_email)
    : rows;
  return (
    <>
      <div className="flex shrink-0 items-center gap-2 border-b border-line px-3 py-1.5">
        <span className="num ml-auto text-[12px] text-[#5f6368]">{filtered.length} ileti</span>
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto">
        {filtered.length === 0 && (
          <li className="p-12 text-center text-[13px] text-[#5f6368]">Gönderilen ileti yok.</li>
        )}
        {filtered.map((m) => (
          <li
            key={m.id}
            onClick={() => onOpen(m.thread_id)}
            className="group flex h-10 cursor-pointer items-center gap-1 border-b border-line bg-white pl-4 pr-4 text-[13.5px] hover:shadow-[0_1px_3px_rgba(0,0,0,.25)]"
          >
            <span className="w-[190px] shrink-0 truncate pr-3">Kime: {m.to_email}</span>
            <span className="min-w-0 flex-1 truncate">
              <span>{m.threads?.subject || "(konu yok)"}</span>
              <span className="text-[#5f6368]"> – {(m.body_text || "").replace(/\s+/g, " ").trim().slice(0, 90)}</span>
            </span>
            <span className="shrink-0 rounded bg-[#e3eaf0] px-1.5 text-[11.5px] text-[#444746]">{m.from_email}</span>
            <span className={`shrink-0 text-[11.5px] ${m.status === "failed" ? "text-down" : "text-up"}`}>
              {m.status === "failed" ? "Gönderilemedi" : "İletildi"}
            </span>
            <span className="num w-20 shrink-0 whitespace-nowrap text-right text-[12px] text-[#5f6368]">{fmtRel(m.created_at)}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

// ── konuşma görünümü ─────────────────────────────────────────
function ThreadPane({
  t,
  addr,
  msgs,
  canReply,
  onBack,
  onStar,
  onArchive,
  onSpam,
  onTrash,
  onUnread,
  onReply,
  onForward,
  IconBtn,
}: {
  t: Thread;
  addr?: MailAddress;
  msgs: MsgWithAtt[];
  canReply: boolean;
  onBack: () => void;
  onStar: () => void;
  onArchive: () => void;
  onSpam: () => void;
  onTrash: () => void;
  onUnread: () => void;
  onReply: () => void;
  onForward: () => void;
  IconBtn: (p: { name: string; label: string; onClick: () => void; disabled?: boolean; tone?: string }) => JSX.Element;
}) {
  const avatar = (n: string) => (
    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#dbe8f1] text-[13px] font-semibold text-brand" aria-hidden="true">
      {initials(n)}
    </span>
  );
  return (
    <>
      <div className="flex shrink-0 items-center gap-1 border-b border-line px-3 py-1.5">
        <IconBtn name="back" label="Listeye dön" onClick={onBack} />
        <span className="mx-1 h-5 w-px bg-line" />
        <IconBtn name="archive" label={t.folder === "archive" ? "Gelen kutusuna taşı" : "Arşivle"} onClick={onArchive} />
        <IconBtn name="spam" label={t.folder === "spam" ? "Spam değil" : "Spam bildir"} onClick={onSpam} />
        <IconBtn name="trash" label="Çöpe at" onClick={onTrash} />
        <span className="mx-1 h-5 w-px bg-line" />
        <IconBtn name="unread" label="Okunmadı olarak işaretle" onClick={onUnread} />
        <IconBtn name={t.starred ? "star1" : "star0"} label={t.starred ? "Yıldızı kaldır" : "Yıldızla"} onClick={onStar} tone={t.starred ? "!text-[#f4b400]" : ""} />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="flex items-center gap-3 px-4 pb-2 pt-4 pl-[68px] max-sm:pl-4">
          <h1 className="text-[22px] font-normal leading-tight">{t.subject}</h1>
          <span className="shrink-0 rounded bg-[#e3eaf0] px-1.5 py-0.5 text-[12px] text-[#444746]">{addr?.address}</span>
          <span className="shrink-0 rounded bg-[#eef2f6] px-1.5 py-0.5 text-[12px] text-[#4b4f58]">{STATUS_LABEL[t.status]}</span>
        </div>
        {msgs.map((m) => {
          const out = m.direction === "out";
          return (
            <article key={m.id} className="border-b border-line px-4 py-4">
              <header className="flex items-start gap-3">
                {avatar(m.from_name || m.from_email)}
                <div className="min-w-0 flex-1">
                  <p className="text-[13.5px]">
                    <b className="font-semibold">{m.from_name || m.from_email}</b>{" "}
                    <span className="text-[12.5px] text-[#5f6368]">&lt;{m.from_email}&gt;</span>
                  </p>
                  <p className="text-[12.5px] text-[#5f6368]">
                    Kime: {m.to_email}
                    {out ? ` · ${m.status === "failed" ? "Gönderilemedi" : "İletildi"}` : ""}
                  </p>
                </div>
                <p className="num shrink-0 text-[12px] text-[#5f6368]">{fmtDt(m.created_at)}</p>
              </header>
              <div className="whitespace-pre-wrap pl-[52px] pt-3 text-[14px] leading-relaxed">{m.body_text}</div>
              {m.attachments?.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2 pl-[52px]">
                  {m.attachments.map((f) => (
                    <span key={f.id} className="flex items-center gap-2 rounded-lg border border-line bg-canvas px-3 py-1.5 text-[12.5px]">
                      <Icon name="attach" className="h-4 w-4 text-[#5f6368]" />
                      <span className="font-medium">{f.name}</span>
                      <span className="text-[#5f6368]">{f.size_label}</span>
                    </span>
                  ))}
                </div>
              )}
            </article>
          );
        })}
        {canReply ? (
          <div className="flex gap-3 px-4 py-5 pl-[68px] max-sm:pl-4">
            <button onClick={onReply} className="flex h-10 items-center gap-2 rounded-full border border-[#c4ccd2] px-5 text-[13.5px] font-medium text-[#444746] hover:bg-[#f1f5f8]">
              <Icon name="reply" className="h-5 w-5" />
              Yanıtla
            </button>
            <button onClick={onForward} className="flex h-10 items-center gap-2 rounded-full border border-[#c4ccd2] px-5 text-[13.5px] font-medium text-[#444746] hover:bg-[#f1f5f8]">
              <Icon name="fwd" className="h-5 w-5" />
              İlet
            </button>
          </div>
        ) : (
          <p className="px-4 py-4 text-[12.5px] text-[#5f6368]">Yanıt göndermek için support.reply yetkisi gerekir.</p>
        )}
      </div>
    </>
  );
}
