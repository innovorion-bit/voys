# Özel kanallar uygulama planı

**Spec:** `docs/superpowers/specs/2026-12-07-ozel-kanallar-design.md`
**Kısıtlar:** commit/push/deploy yalnızca kullanıcı isteyince; canlıya yazan `test_multiuser_simulation.mjs` çalıştırılmaz.

## Task 1: Sinyal doğrulayıcı
- `src/utils/signalVerification.js`: `createSignalVerifier({ db, sleep, now })` → `{ accountDeleted(p), deleteMessage(p), clearChat(p) }`; her biri uygulanacak yükü ya da `null` döner.
- `db`: `hasSession()`, `profileExists(id)`, `messageExists(id)` (iki tabloya da bakar), `channelHasMessages(ids)`.
- Oturum yoksa ya da sorgu hata verirse `null`. Henüz silinmemişse 1,5 sn sonra bir kez daha denenir.
- `clearChat`: DM ya da kanalsız yük `null`; grupta hiç mesaj kalmamış olmalı; `timestamp` yerel saatle değiştirilir.
- Test: `scripts/test_signal_verification.mjs`.

## Task 2: Bağlama
- `chatService`: Supabase `account_deleted`, `delete_message`, `clear_chat` dinleyicileri doğrulayıcıdan geçer.
- `useRealtimeChat.deleteMessage`: önce veritabanından sil, sonra sinyal yolla.
- Doğrulama: `npm run build`, çevrimdışı test betikleri.

## Task 3: Aşama 2 — SQL (ayrı onayla uygulanır)
`supabase/migrations/20261208_private_realtime.sql`: `voice_topic_allowed(topic text)` (security definer) ve `realtime.messages` politikaları (spec tablosu).

## Task 4: Aşama 2 — istemci
Özel kanallar, oturuma bağlı kurulum, `voys_admin_control`, `peerService` arama kabul kontrolü. Task 1-2 canlıda doğrulandıktan sonra ayrıntılandırılır.

## Gözden geçirme odağı
- Oturumu düşmüş istemcide boş sorgu sonucu "silinmiş" sayılmamalı.
- Sahte `isDm` ya da `timestamp` alanı silme yaptıramamalı.
- Eski sürümdeki gönderen (önce sinyal, sonra silme) çalışmaya devam etmeli.
