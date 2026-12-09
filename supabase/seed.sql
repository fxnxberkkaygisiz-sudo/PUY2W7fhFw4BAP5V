-- Örnek kurum adresleri. Gerçek gönderim için adres alan adlarını
-- Mailgun'da doğruladığınız alanla değiştirin (ör. @sirketiniz.com).
-- Paylaşılan kutu: custom=false olanları tüm aktif personel görür.

insert into public.mail_addresses (address, name, receive, send, active, system, signature, via_domain, use_template, custom)
values
  ('destek@example.com',   'Destek',          true,  true,  true,  false, 'Müşteri Destek', '', true,  false),
  ('bilgi@example.com',    'Bilgi',           true,  false, true,  false, '',               '', true,  false),
  ('bildirim@example.com', 'Bildirim (sistem)', false, true, true,  true,  '',               '', true,  false)
on conflict (address) do nothing;
