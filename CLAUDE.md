# Voys — Claude Code proje rehberi

Voys, gerçek zamanlı sesli sohbet + mesajlaşma platformudur (Discord benzeri: DM, gruplar, sesli kanal, ekran paylaşımı, push-to-talk). Proje önce Antigravity ile geliştirildi; artık Claude Code ile sürdürülüyor. Arayüz metinleri ve kullanıcıyla iletişim **Türkçe**.

## ⚠️ Canlı ortam — önce bunu oku

- Uygulama **aktif olarak canlıda kullanılıyor**.
- Masaüstü uygulaması (Tauri) yerel dosya yüklemez: pencere doğrudan `https://voys-omega.vercel.app` adresini açar (`src-tauri/tauri.conf.json` → `app.windows[0].url`).
- Bu yüzden **web tarafındaki her değişiklik, Vercel'e deploy edildiği an tüm kullanıcılara gider**; kullanıcılar uygulamada F5 yaparak yeni sürümü alır. Masaüstü kurulumunu yeniden dağıtmak gerekmez.
- Deploy: Vercel **GitHub'a bağlı değil**; `git push` canlıya çıkarmaz. Canlıya çıkış bu makineden Vercel CLI ile yapılır: `npx vercel --prod` (hesap `innovorion-4429`, proje `voys`, bkz. `.vercel/project.json`; build Vercel'de yapılır, env değişkenleri orada tanımlı). Kullanıcı açıkça istemeden commit, push ya da deploy yapma. Deploy sonrası kontrol: `npx vercel ls voys`.
- Canlı siteye curl ile sık istek atma: Vercel bot koruması IP'ye "Security Checkpoint" (403) gösterir. Doğrulamayı yerleşik tarayıcıyla yap.
- Rust/Tauri tarafındaki (`src-tauri/`) değişiklikler ise F5 ile gelmez; yeni installer (`npm run tauri:build`) gerektirir.
- Supabase şema değişiklikleri ve Edge Function'lar (`supabase/functions/`) canlı veritabanını etkiler; elle (Dashboard → SQL Editor) uygulanır, geriye uyumlu tut.
- `supabase/schema.sql` canlı veritabanıyla **birebir değil** (canlıda ek politikalar/RPC'ler vardı: `mark_channel_read`, `get_unread_channel_counts`, `get_unread_dm_counts`). Yeni DB değişikliklerini `supabase/migrations/YYYYMMDD_ad.sql` olarak, tek transaction ve tekrar çalıştırılabilir şekilde yaz. RLS politikalarının güncel kaynağı `supabase/migrations/20261206_harden_rls.sql`; depolama politikaları ve okunmamış sayaç RPC'leri için `20261207_harden_storage_rpc.sql` (2026-12-07'de uygulandı).

- **Özel gerçek zamanlı kanallar:** `supabase/migrations/20261208_private_realtime.sql` (2026-12-07'de uygulandı). Sesli oda ve ortak sinyal kanalları `private: true`; yeni bir broadcast/presence kanalı eklersen `realtime.messages` politikasına da ekle, yoksa bağlanamaz. Sesli oda anahtarı SQL (`voice_room_key`) ile istemci (`canonicalChannelId` + güvenli karakter) arasında aynı kalmalı. Yıkıcı sinyaller `src/utils/signalVerification.js` ile veritabanından doğrulanır; sinyali veritabanı işleminden **sonra** gönder. Supabase "Allow public access" ayarı açık kalmalı (tablo dinleyen kanallar açık).

- **Süreli mesajlar:** `supabase/migrations/20261207_message_retention.sql` — süre `channels.message_ttl_hours` / `dm_retention` (0, 24, 168, 720 saat); `pg_cron` işi `voys-purge-expired-messages` (`20261207_message_retention_cron.sql`, deploy sonrası) 10 dakikada bir **kalıcı siler**. İstemci kuralı `src/utils/messageRetention.js`; SQL ile aynı kalmalı.

## Teknoloji

- **Frontend:** React 19 + Vite 8 (rolldown) + Tailwind CSS 3, JavaScript/JSX (TypeScript yok), `react-router-dom` 7, `sonner` (toast), `lucide-react` (ikon).
- **Backend:** Supabase (auth, Postgres, realtime, storage) — istemci `src/lib/supabase.js`. Env: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (`.env`, git'e girmez; Vercel'de de tanımlı).
- **Ses/görüntü:** PeerJS (WebRTC) — `src/services/peerService.js`, `src/hooks/useVoiceWebRTC.js`; gürültü engelleme `@sapphi-red/web-noise-suppressor`.
- **Masaüstü:** Tauri 2 (`src-tauri/`): global push-to-talk dinleyici (`ptt.rs`, Win32 `GetAsyncKeyState`), oyun algılama/rich presence (`activity.rs`), görev çubuğu rozeti, harici URL açma.
- **TURN (ses aktarıcı):** ICE sunucuları `src/utils/iceServers.js` ile çözülür. Koda gömülü herkese açık `openrelayproject` TURN'ü birçok ağdan erişilemiyor (2026-12-06'da relay adayı alınamadı) → ses bazı kişilere gidip bazılarına gitmiyordu. Çalışan TURN için Vercel env: `VITE_ICE_SERVERS_URL` (JSON dizi döndüren URL, örn. Metered) ya da `VITE_TURN_URLS` + `VITE_TURN_USERNAME` + `VITE_TURN_CREDENTIAL`. Env değişince yeniden deploy gerekir (build-time).
- **Socket.IO:** sunucusu yalnızca Vite dev server içinde gömülü (`vite.config.js` → `socketServerPlugin`). Prod'da (Vercel) socket sunucusu yok; gerçek zamanlılık Supabase realtime + BroadcastChannel üzerinden yürür. Socket'e bağımlı yeni özellik ekleme.

## Yapı

```
src/
  App.jsx                ana uygulama + route'lar (büyük dosya, ~2.7k satır)
  components/            ChatArea, Sidebar, SettingsModal, AdminMonitorTab, ScreenShare*, ...
  context/               AuthContext, SettingsContext (+ *Def.js / use*.js ayrımı)
  hooks/                 useRealtimeChat, useVoiceWebRTC
  services/              chatService, peerService, shortcutService
  lib/supabase.js        Supabase istemcisi + veri erişim yardımcıları, admin sabitleri
  utils/                 saf mantık (DM izolasyonu, presence/üye hesapları, purge, linkify, ...)
supabase/                schema.sql + edge functions (admin-delete-user, admin-telemetry, storage-cleanup)
scripts/                 test_*.mjs (saf util testleri), dev-tauri.mjs
src-tauri/               Tauri masaüstü kabuğu (Rust)
public/                  statik dosyalar; Voys_1.0.0_x64-setup.exe indirme sayfasından sunulur
```

Admin: `ADMIN_USER_ID` / `ADMIN_EMAIL` sabitleri `src/lib/supabase.js` içinde; admin paneli `AdminMonitorTab.jsx`.

## Komutlar

```
npm run dev          # Vite dev server (5173) + gömülü socket.io
npm run build        # prod build → dist/
npm run lint         # oxlint
npm run tauri:dev    # masaüstü dev (mevcut 5173 sunucusuna bağlanır ya da başlatır)
npm run tauri:build  # Windows installer
node scripts/test_<ad>.mjs   # testler; test runner yok, her script tek başına çalışır
```

⚠️ `scripts/test_multiuser_simulation.mjs` **canlı veritabanına yazar** (test kullanıcısı kaydeder, admin hesabına arkadaşlık isteği yollar, tam temizlemez). Kullanıcı açıkça istemeden çalıştırma.

Hepsini çalıştırmak (bash, canlıya yazan hariç):
```
for f in scripts/test_*.mjs; do case "$f" in *multiuser_simulation*) continue;; esac; node "$f" >/dev/null 2>&1 && echo "OK $f" || echo "FAIL $f"; done
```

Bilinen durum (2026-12-06 devralma): `test_voice_call_leave.mjs` ve `test_voice_presence.mjs` başarısız — presence/ghost-peer budama davranışı değişmiş, testler güncellenmemiş. Lint yalnızca uyarı veriyor.

## Çalışma kuralları

- Değişiklikten sonra en azından `npm run build` ve ilgili `scripts/test_*.mjs` çalıştır; canlıya giden kodda build kırık olmamalı.
- Yeni saf mantığı `src/utils/` altına koy ve `scripts/` altında `test_*.mjs` ile test et (mevcut scriptlerdeki `test()` + `node:assert` kalıbı).
- Commit mesajları Conventional Commits: `feat(scope): ...`, `fix(scope): ...`, `ui(...)`, `perf:`, `chore:`.
- Supabase çağrılarını `withTimeout` ile sar (bkz. `src/lib/supabase.js`).
- DM oda kimlikleri her zaman `getDmRoomId` / `utils/dmIsolation.js` ile üretilmeli (iki taraf aynı oda kimliğini görmeli).
- `.env`, `*.exe` (public/ dışında), `dist/`, `.vercel/` git'e girmez.
