# Mailbox

Gerçek, çalışan bir e-posta kutusu uygulaması. Gmail düzeninde arayüz;
Supabase (veritabanı + kimlik doğrulama + realtime) ve Mailgun (gönderme +
gelen e-posta) ile çalışır. Next.js 15 (App Router) + TypeScript + Tailwind.

## Özellikler

- E-posta/şifre ile giriş (Supabase Auth), korumalı yollar
- Klasörler (gelen, yıldızlı, gönderilen, arşiv, spam, çöp), adres filtresi
- Konuşma görünümü, yanıt, ilet, yeni e-posta (Gmail tarzı yazma penceresi)
- **Gerçek gönderim** Mailgun ile; **gelen e-posta** Mailgun Routes → webhook
- Gönderen kimlikleri (via): bir e-postayı başka bir alan adı adına gönderme,
  alıcıya "via" olarak görünür; Ayarlar'dan eklenir
- Canlı güncelleme (Supabase realtime): yeni e-posta anında listede
- Arama işleçleri: `from:`, `kutu:`, `durum:`
- RLS ile veri izolasyonu; özel gönderen kimlikleri sahibine özel

## Kurulum

### 1. Bağımlılıklar

```bash
npm install
```

### 2. Supabase

1. [supabase.com](https://supabase.com) üzerinde yeni proje açın.
2. **SQL Editor**'da sırayla çalıştırın:
   - `supabase/migrations/0001_init.sql`
   - `supabase/seed.sql` (örnek adresler — kendi alan adınızla değiştirin)
3. **Project Settings > API**'dan URL, anon key ve service_role key'i alın.
4. **Authentication > Users**'tan en az bir kullanıcı oluşturun (personel girişi).
   - Yeni kullanıcıya otomatik `profiles` satırı oluşur (varsayılan yetkiler:
     `support.view`, `support.reply`, `comms.email`).
   - Bütün adresleri görmesi için SQL'de o kullanıcıya `mail.view_all` verin:
     `update profiles set perms = perms || '{mail.view_all}' where id = '<uuid>';`

### 3. Mailgun

1. Bir gönderim alan adı doğrulayın (ör. `mg.sirketiniz.com`) — DKIM/SPF kayıtları.
2. **Settings > API Keys**'ten private API key'i alın.
3. **Settings > Webhooks**'tan HTTP webhook signing key'i alın.
4. Gelen e-posta için **Receiving > Routes** altında bir Route ekleyin:
   - Expression: `match_recipient(".*@sirketiniz.com")`
   - Action: `forward("https://<alanınız>/api/webhooks/mailgun")` ve `store()`
5. AB bölgesindeyseniz `MAILGUN_API_BASE=https://api.eu.mailgun.net`.

### 4. Ortam değişkenleri

```bash
cp .env.example .env.local
# .env.local içini doldurun
```

### 5. Çalıştır

```bash
npm run dev
# http://localhost:3000
```

Yerelde gelen webhook'u denemek için bir tünel (ör. `cloudflared`/`ngrok`)
ile `/api/webhooks/mailgun` adresini dışarı açın ve Route'u o adrese yönlendirin.

## Güvenlik notları

- `SUPABASE_SERVICE_ROLE_KEY` yalnız sunucuda (webhook) kullanılır; istemciye sızmaz.
- Gelen webhook Mailgun imzasıyla (HMAC-SHA256, timestamp+token) doğrulanır;
  5 dakikadan eski damgalar reddedilir.
- Tüm tablolarda RLS açık; erişim `can_access_address` ile belirlenir.

## Bilinen sınırlar (bu sürüm)

- **Taslaklar** kaydedilmiyor (tablo şemada var, UI bağlı değil).
- Ek dosya **gönderimi** henüz yok; gelen eklerin yalnız meta verisi saklanır (bayt yok).
- Arama gövde metninde yalnız son ileti özetinde arar (tam metin değil).
- Adres erişimi "paylaşılan kutu" modeli: aktif kurum adreslerini tüm personel görür.
  Adres bazlı ince erişim/atama sonraki aşama.
