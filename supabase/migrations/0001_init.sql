-- ─────────────────────────────────────────────────────────────
-- Mailbox — şema (Supabase / PostgreSQL)
-- Tek kurum kutusu modeli. Paylaşılan gelen/giden; özel gönderen
-- kimlikleri (via) yalnız sahibine aittir. Tüm tablolarda RLS açık.
-- ─────────────────────────────────────────────────────────────

create extension if not exists "pgcrypto";

-- ── Personel profilleri (auth.users ile 1-1) ──────────────────
create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  name        text not null default '',
  perms       text[] not null default array['support.view','support.reply','comms.email'],
  signature   text not null default '',
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);

-- ── E-posta adresleri / gönderen kimlikleri ───────────────────
-- custom=false: kurum adresi (paylaşılan). custom=true: Ayarlar'dan
-- eklenen kişisel gönderen kimliği (owner'a özel). via_domain: "via".
create table if not exists public.mail_addresses (
  id          uuid primary key default gen_random_uuid(),
  address     text not null unique,
  name        text not null default '',
  receive     boolean not null default true,
  send        boolean not null default true,
  active      boolean not null default true,
  system      boolean not null default false,   -- giden-yalnız sistem adresi; Mailbox'ta gizli
  signature   text not null default '',
  via_domain  text not null default '',          -- gönderim/altyapı alanı (From'dan farklıysa alıcı "via" görür)
  use_template boolean not null default true,     -- giden e-posta temel HTML şablonuyla mı gitsin
  custom      boolean not null default false,
  owner       uuid references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now()
);
create index if not exists mail_addresses_owner_idx on public.mail_addresses (owner);

-- ── Konuşmalar ────────────────────────────────────────────────
create table if not exists public.threads (
  id          uuid primary key default gen_random_uuid(),
  address_id  uuid not null references public.mail_addresses (id) on delete cascade,
  subject     text not null default '(konu yok)',
  from_name   text not null default '',
  from_email  text not null default '',
  folder      text not null default 'inbox' check (folder in ('inbox','sent','archive','spam','trash')),
  starred     boolean not null default false,
  read        boolean not null default false,
  status      text not null default 'open' check (status in ('open','awaiting','resolved')),
  assignee    uuid references public.profiles (id) on delete set null,
  replying_by uuid references public.profiles (id) on delete set null,
  replying_at timestamptz,
  last_ts      timestamptz not null default now(),
  last_snippet text not null default '',          -- son iletinin kısa özeti (liste için)
  last_dir     text not null default 'in',         -- son iletinin yönü (in/out)
  msg_count    integer not null default 0,
  created_at   timestamptz not null default now()
);
create index if not exists threads_address_idx on public.threads (address_id);
create index if not exists threads_folder_ts_idx on public.threads (folder, last_ts desc);

-- ── İletiler ──────────────────────────────────────────────────
create table if not exists public.messages (
  id          uuid primary key default gen_random_uuid(),
  thread_id   uuid not null references public.threads (id) on delete cascade,
  direction   text not null check (direction in ('in','out')),
  from_email  text not null default '',
  from_name   text not null default '',
  to_email    text not null default '',
  body_text   text not null default '',
  body_html   text,
  status      text not null default 'delivered' check (status in ('queued','delivered','failed')),
  sent_by     uuid references public.profiles (id) on delete set null,
  mailgun_id  text unique,                         -- sağlayıcı Message-Id; gelen webhook idempotency
  created_at  timestamptz not null default now()
);
create index if not exists messages_thread_idx on public.messages (thread_id, created_at);
create index if not exists messages_dir_idx on public.messages (direction, created_at desc);

-- ── Ekler ─────────────────────────────────────────────────────
create table if not exists public.attachments (
  id            uuid primary key default gen_random_uuid(),
  message_id    uuid not null references public.messages (id) on delete cascade,
  name          text not null,
  size_label    text not null default '',
  bytes         bigint not null default 0,
  content_type  text not null default 'application/octet-stream',
  storage_path  text,
  created_at    timestamptz not null default now()
);
create index if not exists attachments_message_idx on public.attachments (message_id);

-- ── Taslaklar (kişiye özel) ───────────────────────────────────
create table if not exists public.drafts (
  id           uuid primary key default gen_random_uuid(),
  owner        uuid not null references public.profiles (id) on delete cascade,
  reply_to     uuid references public.threads (id) on delete set null,
  from_address text not null default '',
  to_json      jsonb not null default '[]',
  cc_json      jsonb not null default '[]',
  bcc_json     jsonb not null default '[]',
  subject      text not null default '',
  body         text not null default '',
  files_json   jsonb not null default '[]',
  updated_at   timestamptz not null default now()
);
create index if not exists drafts_owner_idx on public.drafts (owner, updated_at desc);

-- ─────────────────────────────────────────────────────────────
-- Yardımcılar (SECURITY DEFINER): RLS politikalarında kullanılır
-- ─────────────────────────────────────────────────────────────

create or replace function public.has_perm(p text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and p = any(perms) and is_active
  );
$$;

-- Bir adrese erişim: kurum adresi aktifse herkese açık (paylaşılan kutu);
-- özel kimlik yalnız sahibine; view_all her şeyi görür.
create or replace function public.can_access_address(addr uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.mail_addresses a
    where a.id = addr and (
      public.has_perm('mail.view_all')
      or (a.active and not a.custom)
      or a.owner = auth.uid()
    )
  );
$$;

-- ─────────────────────────────────────────────────────────────
-- Yeni auth kullanıcısı → profil satırı
-- ─────────────────────────────────────────────────────────────
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, name)
  values (new.id, coalesce(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Yeni ileti → konuşmanın özet alanlarını güncelle
create or replace function public.on_message_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.threads set
    last_ts      = new.created_at,
    last_snippet = left(regexp_replace(coalesce(new.body_text, ''), '\s+', ' ', 'g'), 140),
    last_dir     = new.direction,
    msg_count    = msg_count + 1
  where id = new.thread_id;
  return new;
end;
$$;

drop trigger if exists messages_after_insert on public.messages;
create trigger messages_after_insert
  after insert on public.messages
  for each row execute function public.on_message_insert();

-- ─────────────────────────────────────────────────────────────
-- RLS
-- ─────────────────────────────────────────────────────────────
alter table public.profiles       enable row level security;
alter table public.mail_addresses  enable row level security;
alter table public.threads         enable row level security;
alter table public.messages        enable row level security;
alter table public.attachments     enable row level security;
alter table public.drafts          enable row level security;

-- profiles: giriş yapmış herkes personel adlarını okuyabilir; kendi satırını güncelleyebilir
create policy profiles_read on public.profiles
  for select to authenticated using (true);
create policy profiles_update_self on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- mail_addresses: erişilebilen adresler okunur; özel kimliği sahibi ekler/siler/günceller
create policy addr_read on public.mail_addresses
  for select to authenticated using (public.can_access_address(id));
create policy addr_insert_custom on public.mail_addresses
  for insert to authenticated with check (custom and owner = auth.uid());
create policy addr_update_custom on public.mail_addresses
  for update to authenticated using (custom and owner = auth.uid()) with check (custom and owner = auth.uid());
create policy addr_delete_custom on public.mail_addresses
  for delete to authenticated using (custom and owner = auth.uid());

-- threads: erişilebilen adrese ait konuşmalar okunur/güncellenir
create policy threads_read on public.threads
  for select to authenticated using (public.can_access_address(address_id));
create policy threads_insert on public.threads
  for insert to authenticated with check (public.can_access_address(address_id));
create policy threads_update on public.threads
  for update to authenticated using (public.can_access_address(address_id)) with check (public.can_access_address(address_id));

-- messages: ait olduğu konuşmaya erişim varsa
create policy messages_read on public.messages
  for select to authenticated using (
    exists (select 1 from public.threads t where t.id = thread_id and public.can_access_address(t.address_id))
  );
create policy messages_insert on public.messages
  for insert to authenticated with check (
    exists (select 1 from public.threads t where t.id = thread_id and public.can_access_address(t.address_id))
  );

-- attachments: iletisine erişim varsa
create policy attachments_read on public.attachments
  for select to authenticated using (
    exists (
      select 1 from public.messages m join public.threads t on t.id = m.thread_id
      where m.id = message_id and public.can_access_address(t.address_id)
    )
  );
create policy attachments_insert on public.attachments
  for insert to authenticated with check (
    exists (
      select 1 from public.messages m join public.threads t on t.id = m.thread_id
      where m.id = message_id and public.can_access_address(t.address_id)
    )
  );

-- drafts: yalnız sahibinin
create policy drafts_all on public.drafts
  for all to authenticated using (owner = auth.uid()) with check (owner = auth.uid());

-- ── Realtime yayını (canlı güncelleme + "X yanıtlıyor") ──
alter publication supabase_realtime add table public.threads;
alter publication supabase_realtime add table public.messages;
