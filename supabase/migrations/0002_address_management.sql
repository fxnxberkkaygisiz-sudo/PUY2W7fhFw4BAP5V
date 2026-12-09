-- ─────────────────────────────────────────────────────────────
-- Kurum adreslerini arayüzden yönetme yetkisi (mail.manage)
-- 0001'den sonra çalıştırın.
-- ─────────────────────────────────────────────────────────────

-- Yeni kullanıcılar bu yetkiyle gelsin (tek kurum / küçük ekip modeli)
alter table public.profiles
  alter column perms set default array['support.view','support.reply','comms.email','mail.manage'];

-- Mevcut kullanıcılara da ver
update public.profiles
  set perms = perms || array['mail.manage']
  where not ('mail.manage' = any(perms));

-- Yöneten kullanıcı pasif adresleri de görebilsin
drop policy if exists addr_read on public.mail_addresses;
create policy addr_read on public.mail_addresses
  for select to authenticated
  using (public.can_access_address(id) or public.has_perm('mail.manage'));

-- Kurum adresi (custom=false) ekle / güncelle / sil: mail.manage yetkisi ile
drop policy if exists addr_insert_manage on public.mail_addresses;
create policy addr_insert_manage on public.mail_addresses
  for insert to authenticated
  with check (not custom and public.has_perm('mail.manage'));

drop policy if exists addr_update_manage on public.mail_addresses;
create policy addr_update_manage on public.mail_addresses
  for update to authenticated
  using (not custom and public.has_perm('mail.manage'))
  with check (not custom and public.has_perm('mail.manage'));

drop policy if exists addr_delete_manage on public.mail_addresses;
create policy addr_delete_manage on public.mail_addresses
  for delete to authenticated
  using (not custom and public.has_perm('mail.manage'));
