# Mini Discord Kurulum ve Yayınlama Rehberi

Bu proje hem **yerelde (bilgisayarınızda)** hem **Render.com** hem de **Docker / VPS (`docker-compose.prod.yml`)** üzerinde çalışacak şekilde hazırlanmıştır.

## Hangi Veriyi Nereye Girmelisin?

| Değişken | Ne işe yarar? | Zorunlu mu? | Örnek / Nasıl üretilir? |
| --- | --- | --- | --- |
| `PORT` | Sunucunun dinleyeceği port | Hayır (varsayılan `3000`) | Render otomatik atar; yerelde `3000` |
| `NODE_ENV` | Çalışma modu | Üretimde evet | `production` |
| `JWT_SECRET` | Oturum (giriş) tokenlarını imzalayan gizli anahtar | Üretimde **evet** | `openssl rand -hex 32` ile uzun rastgele metin üret |
| `DOMAIN` | Sadece Docker + Caddy kullanırken alan adınız | Sadece Docker/VPS için | `sohbet.alanadiniz.com` (`https://` yazmayın) |
| `LIVEKIT_URL` | LiveKit ses sunucusu adresi | Hayır (yoksa dahili WebRTC P2P çalışır) | `wss://projeniz.livekit.cloud` |
| `LIVEKIT_API_KEY` | LiveKit API anahtarı | Hayır (LiveKit kullanırsanız evet) | LiveKit panelinden alınır |
| `LIVEKIT_API_SECRET` | LiveKit gizli anahtarı | Hayır (LiveKit kullanırsanız evet) | LiveKit panelinden alınır |
| `APP_URL` | Uygulamanın kendi URL adresi (CORS için) | İsteğe bağlı | `https://mini-discord-gh5c.onrender.com` |

---

## 1. Yerelde (Bilgisayarınızda) Çalıştırma

1. İndirdiğiniz `mini-discord.zip` dosyasını bir klasöre çıkartın.
2. Terminalde klasörün içine girin ve bağımlılıkları kurun:
   ```bash
   npm install
   ```
3. İsterseniz `.env.example` dosyasının adını `.env` olarak kopyalayıp kendi değerlerinizi doldurun (yerelde denemek için boş bıraksanız da sunucu çalışır).
4. Geliştirme sunucusunu başlatın:
   ```bash
   npm run dev
   ```
5. Tarayıcıda `http://localhost:3000` adresini açın.
   - Sağlık kontrolü: `http://localhost:3000/api/health`
   - Varsayılan sunucu davet kodu: `MERKEZ1`

*(Not: İlk kayıtta veriler otomatik olarak oluşturulan `data/db.json` dosyasına, yüklenen dosyalar `uploads/` klasörüne kaydedilir.)*

---

## 2. Render.com'a Yükleme

1. Tüm dosyaları GitHub reponuza push edin:
   ```bash
   git add .
   git commit -m "Mini Discord tum dosyalar"
   git push
   ```
2. Render panelinde servis ayarlarınızı şu şekilde güncelleyin:
   - **Build Command:** `npm run build`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/health`
3. **Environment** sekmesine şu değerleri ekleyin:
   - `NODE_ENV` = `production`
   - `JWT_SECRET` = uzun ve rastgele bir anahtar
   - `APP_URL` = `https://mini-discord-gh5c.onrender.com` *(kendi Render adresiniz)*
   - *(İsteğe bağlı sesli kanal için)* `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`

> Render ücretsiz planda UDP `50000-50099` portlarını açmadığı için `docker-compose.prod.yml` ve `livekit.yaml` yerine uygulama içi WebRTC sesli oda veya **LiveKit Cloud** kullanın.
> Kalıcı veri için Render Disk ekleyip `/app/data` ve `/app/uploads` dizinlerine bağlayabilirsiniz.

---

## 3. Docker / VPS Üzerinde Çalıştırma (Caddy + LiveKit + App)

1. Proje kök dizininde `.env` dosyası oluşturun ve doldurun:
   ```env
   DOMAIN=sohbet.alanadiniz.com
   JWT_SECRET=uzun_rastgele_bir_anahtar
   LIVEKIT_API_KEY=livekit_api_anahtariniz
   LIVEKIT_API_SECRET=livekit_gizli_anahtariniz
   ```
2. Alan adınızın DNS **A** kaydını sunucu IP adresinize yönlendirin.
3. Güvenlik duvarında `80/tcp`, `443/tcp`, `443/udp`, `7881/tcp` ve `50000-50099/udp` portlarını açın.
4. Başlatın:
   ```bash
   docker compose -f docker-compose.prod.yml up -d --build
   ```

---

## Proje Dosya Yapısı

- `server.ts` — Express + Socket.io backend, kimlik doğrulama, dosya yükleme, WebRTC sinyalleşme ve LiveKit token endpoint'i
- `src/` — React + Tailwind CSS arayüz bileşenleri
- `package.json` — Bağımlılıklar ve `dev` / `build` / `start` komutları
- `Dockerfile` — Üretim imajı
- `Caddyfile` — Otomatik HTTPS ve reverse proxy
- `docker-compose.prod.yml` — Caddy, LiveKit ve uygulama servisleri
- `livekit.yaml` — Self-hosted LiveKit yapılandırması
- `.env.example` — Girilecek ortam değişkenleri şablonu
