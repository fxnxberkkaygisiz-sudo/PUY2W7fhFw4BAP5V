import type { Message, Profile } from "@/lib/types";

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const domOf = (addr: string): string =>
  (String(addr).split("@")[1] || "").toLocaleLowerCase("tr");

// From alanı ile gönderim (altyapı) alanı farklıysa alıcının gördüğü "via" alanı
export const viaLabel = (address: string, viaDomain: string): string => {
  const v = (viaDomain || "").toLocaleLowerCase("tr");
  return v && v !== domOf(address) ? v : "";
};

export const initials = (n: string): string =>
  (n || "?")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((x) => x[0])
    .join("")
    .toLocaleUpperCase("tr");

export const hasPerm = (profile: Profile | null, p: string): boolean =>
  !!profile && profile.perms.includes(p);

export const snippet = (m: Pick<Message, "body_text">, n = 100): string =>
  (m.body_text || "").replace(/\s+/g, " ").trim().slice(0, n);

const pad = (x: number) => String(x).padStart(2, "0");

// Göreli zaman: bugünse saat, bu yılsa gün+ay, değilse tam tarih
export function fmtRel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const MONTHS = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
  if (d.getFullYear() === now.getFullYear()) return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
}

// Tam tarih-saat
export function fmtDt(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const MONTHS = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function signatureBlock(sig: string): string {
  return `\n\n--\n${sig || ""}`.replace(/\s+$/, (m) => (m.includes("\n") ? m : ""));
}

export function quote(fromName: string, m: Pick<Message, "body_text" | "created_at">): string {
  return (
    `${fmtDt(m.created_at)} tarihinde ${fromName} yazdı:\n` +
    (m.body_text || "")
      .split("\n")
      .map((l) => "> " + l)
      .join("\n")
  );
}

export interface ParsedQuery {
  text: string[];
  from?: string;
  kutu?: string;
  atanan?: string;
  ek?: boolean;
  durum?: string;
}

// Arama işleçleri: from:, kutu:, atanan:, ek:, durum:
export function parseQuery(q: string): ParsedQuery {
  const f: ParsedQuery = { text: [] };
  q.split(/\s+/)
    .filter(Boolean)
    .forEach((w) => {
      const m = w.match(/^(from|kutu|atanan|ek|durum):(.*)$/i);
      if (m) {
        const key = m[1].toLowerCase();
        const val = m[2].toLocaleLowerCase("tr");
        if (key === "ek") f.ek = true;
        else if (key === "from") f.from = val;
        else if (key === "kutu") f.kutu = val;
        else if (key === "atanan") f.atanan = val;
        else if (key === "durum") f.durum = val;
      } else {
        f.text.push(w.toLocaleLowerCase("tr"));
      }
    });
  return f;
}

export const STATUS_LABEL: Record<string, string> = {
  open: "Açık",
  awaiting: "Yanıt bekleniyor",
  resolved: "Çözüldü",
};

export const FOLDERS: [string, string][] = [
  ["inbox", "Gelen kutusu"],
  ["starred", "Yıldızlı"],
  ["sent", "Gönderilen"],
  ["draft", "Taslaklar"],
  ["archive", "Arşiv"],
  ["spam", "Spam"],
  ["trash", "Çöp"],
];
