-- ─────────────────────────────────────────────────────────────
-- Catch-all alan adresleri + konuşma alıcı adresi
-- 0002'den sonra çalıştırın.
--
-- catch_all=true bir satır, o alanın (domain) TÜM yerel-adlarını
-- (ne@destek.eu.com) karşılar: gelen e-posta tam eşleşen bir adres
-- bulamazsa, alanın catch-all satırına düşer. threads.to_address ise
-- konuşmanın HANGI adrese geldiğini (ör. yardim@destek.eu.com) tutar;
-- böylece listede/panelde doğru adres görünür ve yanıt o adresten gider.
-- ─────────────────────────────────────────────────────────────

alter table public.mail_addresses
  add column if not exists catch_all boolean not null default false,
  add column if not exists domain text not null default '';

-- Catch-all satırlarında domain boşsa address'ten türet
update public.mail_addresses
  set domain = lower(split_part(address, '@', 2))
  where catch_all and domain = '';

alter table public.threads
  add column if not exists to_address text not null default '';

-- Mevcut konuşmalara ait oldukları adresi yaz (geriye dönük doldurma)
update public.threads t
  set to_address = a.address
  from public.mail_addresses a
  where a.id = t.address_id and t.to_address = '';

create index if not exists threads_to_address_idx on public.threads (to_address);
create index if not exists mail_addresses_catch_idx on public.mail_addresses (catch_all, domain);
