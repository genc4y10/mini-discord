# Duman Kurulum ve Yayınlama Rehberi

Bu proje **yerelde**, **Render.com** üzerinde ve **Docker / VPS (`docker-compose.prod.yml`)** ortamında çalışacak şekilde hazırlanmıştır. Kullanıcılar, sunucular, metin/ses kanalları ve mesajlar **Supabase (PostgreSQL)** üzerinde kalıcı olarak saklanır.

## Hangi Veriyi Nereye Girmelisin?

| Değişken | Ne işe yarar? | Zorunlu mu? | Örnek / Nereden alınır? |
| --- | --- | --- | --- |
| `PORT` | Sunucunun dinleyeceği port | Hayır (varsayılan `3000`) | Render otomatik atar; yerelde `3000` |
| `NODE_ENV` | Çalışma modu | Üretimde **evet** | `production` |
| `JWT_SECRET` | Oturum (giriş) çerezlerini imzalayan gizli anahtar | Üretimde **evet** | `openssl rand -hex 32` ile uzun rastgele metin üret |
| `SUPABASE_URL` | Supabase proje adresi | Kalıcı DB için **evet** | Supabase → *Project Settings → API → Project URL* |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase sunucu erişim anahtarı (`service_role`) | Kalıcı DB için **evet** | Supabase → *Project Settings → API → service_role* (gizli tutun!) |
| `APP_URL` | Uygulamanın kendi URL adresi (CORS için) | Önerilir | `https://mini-discord-byvz.onrender.com` |
| `DOMAIN` | Sadece Docker + Caddy kullanırken alan adınız | Sadece Docker/VPS için | `sohbet.alanadiniz.com` (`https://` yazmayın) |
| `LIVEKIT_URL` | LiveKit ses sunucusu adresi | Hayır (yoksa dahili WebRTC P2P çalışır) | `wss://projeniz.livekit.cloud` |
| `LIVEKIT_API_KEY` | LiveKit API anahtarı | Hayır | LiveKit panelinden alınır |
| `LIVEKIT_API_SECRET` | LiveKit gizli anahtarı | Hayır | LiveKit panelinden alınır |
| `TURN_URLS` | 3-4+ kişide farklı ağlar/CGNAT için TURN sunucu adresleri | Önerilir | Örn: `turn:...,turns:...` (Metered/Cloudflare/coturn) |
| `TURN_USERNAME` | TURN kullanıcı adı | `TURN_URLS` varsa | TURN sağlayıcınızdan alınır |
| `TURN_CREDENTIAL` | TURN şifresi | `TURN_URLS` varsa | TURN sağlayıcınızdan alınır |
| `DESKTOP_EXE_URL` | Windows `.exe` kurulum dosyasının HTTPS adresi | Hayır (exe indirmeyi açmak için gerekir) | GitHub Releases veya Supabase Storage bağlantısı |

> **Güvenlik notu:** `SUPABASE_SERVICE_ROLE_KEY` yalnızca sunucu (`server.ts`) tarafında kullanılır. Asla `VITE_` önekiyle eklemeyin veya GitHub'a yüklemeyin.

---

## 1. Supabase Veritabanı Kurulumu (Bir Kez Yapılır)

1. [Supabase](https://supabase.com/) üzerinde bir proje oluşturun.
2. Sol menüden **SQL Editor → New query** bölümünü açın.
3. ZIP içindeki `supabase/schema.sql` dosyasının içeriğini kopyalayıp yapıştırın ve **Run** butonuna basın.
   - `users`, `servers`, `channels` ve `messages` tabloları oluşturulur.
   - Varsayılan **Genel Merkez** sunucusu (`MERKEZ1` davet kodu) ve kanalları otomatik eklenir.
   - Row Level Security (RLS) otomatik açılır; böylece şifre özetleri dışarıdan okunamaz.
4. **Project Settings → API** bölümünden şu iki değeri kopyalayın:
   - `Project URL` → `SUPABASE_URL`
   - `service_role` (secret) key → `SUPABASE_SERVICE_ROLE_KEY`

---

## 2. Yerelde (Bilgisayarınızda) Çalıştırma

1. İndirdiğiniz `mini-discord.zip` dosyasını bir klasöre çıkartın.
2. `.env.example` dosyasının adını `.env` olarak kopyalayıp `JWT_SECRET`, `SUPABASE_URL` ve `SUPABASE_SERVICE_ROLE_KEY` değerlerini girin.
   - *(Supabase değerlerini boş bırakırsanız uygulama yerelde geçici olarak `data/db.json` dosyasıyla da çalışır.)*
3. Terminalde klasörün içine girip kurulum ve başlatma komutlarını çalıştırın:
   ```bash
   npm install
   npm run dev
   ```
4. Tarayıcıda `http://localhost:3000` adresini açın.

---

## 3. Render.com'a Yükleme

1. Tüm dosyaları GitHub reponuza push edin:
   ```bash
   git add .
   git commit -m "Supabase, ekran paylasimi ve giris sayfasi guncellemesi"
   git push
   ```
2. Render panelinde **Environment** sekmesine şu değişkenleri ekleyin:
   - `NODE_ENV` = `production`
   - `JWT_SECRET` = uzun ve rastgele sabit bir anahtar
   - `SUPABASE_URL` = Supabase Project URL
   - `SUPABASE_SERVICE_ROLE_KEY` = Supabase `service_role` gizli anahtarı
   - `APP_URL` = `https://mini-discord-byvz.onrender.com` *(kendi Render adresiniz)*
3. Render servis ayarları:
   - **Build Command:** `npm run build`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/health`

*(Sunucu yeniden başlasa veya uyusa bile kullanıcılar, sunucular, metin/ses kanalları ve mesajlar Supabase'de korunduğu için sıfırlanmaz. Sabit `JWT_SECRET` tanımlandığı sürece giriş oturumları da korunur.)*

---

## 4. Ekran Paylaşımı ve Çoklu Sesli Oda Hakkında

- Bir sesli kanala katıldıktan sonra alt veya orta kontrol çubuğundaki **Ekran paylaş** düğmesine basarak tüm ekranınızı, bir pencereyi veya tarayıcı sekmesini paylaşabilirsiniz.
- Ekran paylaşımı masaüstü tarayıcılarda (Chrome, Edge, Firefox, Safari) ve HTTPS (Render/production) veya `localhost` üzerinde çalışır.
- 3–4+ kişi farklı ev interneti / mobil hat (CGNAT) üzerinden konuşurken bazıları birbirini duyamazsa, Render ortam değişkenlerine `TURN_URLS`, `TURN_USERNAME` ve `TURN_CREDENTIAL` (ör. ücretsiz katmanlı bir TURN sağlayıcısı) ekleyip yeniden başlatın; `/api/voice/ice-servers` bu bilgileri otomatik olarak tüm katılımcılara iletir.

---

## 5. Masaüstü Uygulaması (.exe) Oluşturma ve Yayınlama

Kullanıcılarınıza masaüstü uygulama deneyimini **iki gerçek yolla** sunabilirsiniz:

### Yöntem A — Tarayıcıdan Anında Yükleme (PWA, ek kurulum gerektirmez)
- Giriş ekranındaki **Uygulamayı yükle** düğmesi Windows, macOS, Android ve iOS'ta Duman'ı tarayıcı penceresinden bağımsız, masaüstü/ana ekran simgeli gerçek bir uygulama olarak yükler.

### Yöntem B — Gerçek Windows Kurulum Dosyası (`Duman-Setup.exe`)
Bu proje içinde gerçek bir Electron + `electron-builder` NSIS masaüstü paketleyici hazırdır (`desktop/` klasörü).

1. **Sunucu adresini kontrol edin:** `desktop/build-config.json` içindeki `serverUrl` değerini kendi canlı adresinize göre düzenleyin (varsayılan: `https://mini-discord-byvz.onrender.com`).
2. **`.exe` dosyasını üretin:**
   - **GitHub Actions ile (Windows bilgisayar gerekmez):** Depoyu GitHub'a gönderdikten sonra **Actions → Build Windows Desktop App (.exe) → Run workflow** adımını çalıştırın veya `desktop-v1.0.0` şeklinde bir etiket (tag) push edin. Derlenen `Duman-Setup.exe` dosyası Artifacts veya GitHub Releases altında hazır olur.
   - **Windows bilgisayarda yerelde:**
     ```bash
     cd desktop
     npm install
     npm run dist
     ```
     Çıktı dosyası: `desktop/dist/Duman-Setup.exe`
3. **İndirme bağlantısını giriş ekranına bağlayın (en sağlıklı yöntem):**
   - `Duman-Setup.exe` dosyasını **GitHub Releases**'e veya **Supabase Storage** (public bucket) içine yükleyin *(veritabanı tablolarına büyük ikili dosya kaydetmek yerine Storage / Release bağlantısı kullanmanız önerilir)*.
   - Render panelinde **Environment** sekmesine şu değişkeni ekleyin:
     ```
     DESKTOP_EXE_URL=https://.../Duman-Setup.exe
     ```
   - **GitHub deponuz Private (gizli) ise başkaları linkten indiremez!** İki çözümden birini seçin:
     - **Kolay çözüm:** Dosyayı **Supabase Storage** (public bucket) içine yükleyip public URL'yi `DESKTOP_EXE_URL` olarak kullanın *(ya da GitHub deponuzu Public yapın)*.
     - **Repo gizli kalsın istiyorsanız:** GitHub'da yalnızca o repo için **Contents: Read-only** izinli bir fine-grained token üretip Render'a `GITHUB_TOKEN` olarak ekleyin; `/api/download-desktop` dosyayı sizin token'ınızla sunucu üzerinden herkese güvenli şekilde indirir (token istemciye gönderilmez).
   - *(Alternatif olarak dosyayı doğrudan sunucu içinde `desktop-release/Duman-Setup.exe` veya `public/downloads/Duman-Setup.exe` konumuna koyarsanız da `/api/download-desktop` otomatik olarak sunar.)*
   - Bu ayardan sonra giriş ekranındaki **Windows (.exe) indir** düğmesi kullanıcıları doğrudan gerçek kurulum dosyasına ulaştırır.
4. **Otomatik güncelleme yayınlamak için (Önerilen GitHub Tag yöntemi):**
   - Kök klasördeki `package.json` yerine **masaüstü sürümü** `desktop/package.json` içindeki `version` değerine bağlıdır (ve kurulu `.exe` dosyasının içine derleme sırasında gömülür).
   - Yeni `.exe` sürümü çıkarırken sadece aşağıdaki komutları çalıştırmanız yeterlidir:
     ```bash
     git tag desktop-v1.0.1
     git push origin desktop-v1.0.1
     ```
   - GitHub Actions etiketten sürüm numarasını (`1.0.1`) otomatik olarak `desktop/package.json` içine yazar, yeni `Duman-Setup.exe` dosyasını derler ve **GitHub Releases (Latest)** olarak yayınlar.
   - `DESKTOP_EXE_URL` bir GitHub Release bağlantısıysa (veya Render'da `GITHUB_REPO=kullanici/repo` tanımlıysa) sunucu hem en yeni sürümü (`/api/desktop/latest-version`) hem de en yeni `.exe` dosyasını (`/api/download-desktop`) otomatik olarak bulur; Render ortam değişkenini her sürümde değiştirmeniz gerekmez.
   - *(Manuel olarak Render'da eski bir `DESKTOP_LATEST_VERSION` tanımlıysa daha güncel GitHub Release yayınlandığında otomatik olarak yeni sürüm tercih edilir.)*
   - Kullanıcılar **Profil ayarları → Güncellemeleri kontrol et → İndir ve otomatik kur** düğmesiyle yeni sürümü indirip kurulum bitince uygulamanın otomatik yeniden açılmasını sağlar.

---

## Proje Dosya Yapısı

- `desktop/` — Windows `.exe` masaüstü uygulaması (Electron + NSIS `electron-builder`, sistem tepsisi ve ekran paylaşımı desteği)
- `.github/workflows/build-windows.yml` — Windows üzerinde otomatik `.exe` üreten GitHub Actions iş akışı
- `supabase/schema.sql` — Supabase SQL Editor'de çalıştırılacak tablo ve RLS kurulum dosyası
- `server.ts` — Express + Socket.io backend, Supabase kalıcı veri katmanı, kimlik doğrulama, masaüstü indirme (`/api/download-desktop`), WebRTC ses ve ekran paylaşım sinyalleşmesi
- `src/` — React + Tailwind CSS arayüz bileşenleri
- `public/` — PWA ve masaüstü uygulama simgeleri (`icon.svg`, `pwa-*.png`, `apple-touch-icon.png`)
- `package.json` — Bağımlılıklar ve `dev` / `build` / `start` komutları
- `Dockerfile` / `Caddyfile` / `docker-compose.prod.yml` / `livekit.yaml` — Docker ve VPS kurulum dosyaları
- `.env.example` — Ortam değişkenleri şablonu
