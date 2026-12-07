# Süreli Mesajlar Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** DM ve grup mesajları varsayılan 24 saat sonra silinsin; süre sohbet başına 7 güne/30 güne uzatılabilsin ya da kapatılabilsin.

**Architecture:** Süre sohbette tutulur (`channels.message_ttl_hours`, `dm_retention`). `pg_cron` 10 dakikada bir süresi dolanları siler. İstemci aynı kuralı saf bir fonksiyonla uygulayıp süresi dolanı hemen gizler.

**Tech Stack:** React 19, Supabase (Postgres, RLS, Realtime, pg_cron), `node:assert` test scriptleri.

**Spec:** `docs/superpowers/specs/2026-12-07-sureli-mesajlar-design.md`

## Global Constraints

- İzinli süreler: `0` (Kapalı), `24` (varsayılan), `168` (7 gün), `720` (30 gün). Arayüz metni: "24 saat", "7 gün", "30 gün", "Kapalı".
- Yalnızca özelliğin açıldığı andan (`retention_meta.enabled_at`) sonra oluşan mesajlar silinir.
- `dm-control-cleared` ve `dm-friendship-requests` odaları ve `fr-` ile başlayan kayıtlar asla silinmez.
- Süre `created_at` üzerinden hesaplanır.
- Migration uygulanmamışsa uygulama bugünkü gibi çalışır; seçici ve bilgi satırı görünmez.
- Süre henüz yüklenmemişse (`null`) hiçbir mesaj gizlenmez.
- `storage-cleanup` fonksiyonuna dokunulmaz.
- Supabase çağrıları `withTimeout` ile sarılır; arayüz Türkçe.
- Commit, push ve deploy yalnızca kullanıcı onayıyla. Canlı: önce SQL, sonra doğrulama, sonra deploy.

## Review Focus

1. "Kapalı" sohbet ya da süre henüz yüklenmemiş: hiçbir mesaj gizlenmemeli (Task 2 testi).
2. Özellikten önceki mesajlar: süre ne olursa olsun kalmalı (Task 2 testi, Task 1 SQL).
3. Yeni gönderilmiş, `created_at`'i henüz olmayan mesaj: görünmeli; `sentAt`'e düşülür (Task 2 testi).
4. Süreyi kısaltmak eski mesajları geri dönüşsüz siler: kaydetmeden önce onay istenmeli (Task 4).
5. Süresi dolan mesaj önbellekten geri gelmemeli: F5 sonrası da görünmemeli (Task 3).

Bilinen sınır: yanıtlanan mesajın alıntısı (`reply_to`) yanıtın içinde kopya olarak durur; yanıt silinene kadar görünür.

## Dosyalar

| Dosya | Sorumluluk |
|---|---|
| `supabase/migrations/20261207_message_retention.sql` (yeni) | Şema, RLS, silme işi |
| `src/utils/messageRetention.js` (yeni) | Süre kuralları (saf) |
| `scripts/test_message_retention.mjs` (yeni) | Testler |
| `src/hooks/useMessageRetention.js` (yeni) | Aktif sohbetin süresini yükle/kaydet/dinle |
| `src/components/RetentionControl.jsx` (yeni) | Seçici ve bilgi satırı |
| `src/lib/supabase.js` | Veri erişimi |
| `src/hooks/useRealtimeChat.js` | Süresi dolanı state ve önbellekten at |
| `src/App.jsx`, `src/components/ChatArea.jsx` | Bağlama |

---

### Task 1: Veritabanı migration'ı

**Files:** Create `supabase/migrations/20261207_message_retention.sql`; Modify `CLAUDE.md` (yeni tablolar ve cron işi, bir madde)

**Interfaces — Produces:**
- `channels.message_ttl_hours smallint not null default 24 check (in (0,24,168,720))`
- `public.retention_meta(id boolean pk default true check (id), enabled_at timestamptz not null default now())`: tek satır, `on conflict do nothing`; `authenticated` yalnızca okur.
- `public.dm_retention(user_a text, user_b text, ttl_hours smallint not null default 24, updated_by uuid, updated_at timestamptz default now(), primary key (user_a,user_b), check (user_a collate "C" < user_b collate "C"))`; aynı süre kısıtı.
- `public.purge_expired_messages()` (`security definer`, `public, anon, authenticated` için `revoke`).

- [ ] **Step 1:** Script'i tek transaction, tekrar çalıştırılabilir yaz. `dm_retention` RLS: select/insert/update `authenticated`, koşul `auth.uid()::text in (user_a,user_b) or public.is_app_admin()`. Tabloyu `supabase_realtime` yayınına ekle. `channels` için yeni politika yok (`channels_update_admin` yeterli).
- [ ] **Step 2:** Silme gövdesi tam olarak:

```sql
delete from public.channel_messages m
 using public.channels c, public.retention_meta r
 where m.channel_id = c.id
   and c.message_ttl_hours > 0
   and m.created_at >= r.enabled_at
   and m.created_at < now() - make_interval(hours => c.message_ttl_hours::int);

delete from public.direct_messages m
 using public.retention_meta r,
 lateral (
   select coalesce((
     select d.ttl_hours from public.dm_retention d
      where d.user_a = least(m.sender_id collate "C", m.receiver_id collate "C")
        and d.user_b = greatest(m.sender_id collate "C", m.receiver_id collate "C")
   ), 24)::int as ttl
 ) t
 where m.room_id not in ('dm-control-cleared','dm-friendship-requests')
   and m.id not like 'fr-%'
   and t.ttl > 0
   and m.created_at >= r.enabled_at
   and m.created_at < now() - make_interval(hours => t.ttl);
```

PostgreSQL `using` içindeki `lateral` alt sorgunun hedef tabloya (`m`) başvurmasına izin vermez; bu durumda `ttl` ifadesini `where` içinde skaler alt sorgu olarak yaz (aynı mantık).

- [ ] **Step 3:** `create extension if not exists pg_cron;` ve `cron.schedule('voys-purge-expired-messages', '*/10 * * * *', 'select public.purge_expired_messages()')`. Dosyanın sonuna doğrulama sorguları ekle: `cron.job` satırı, `retention_meta` satırı, `select public.purge_expired_messages();` sonrası mesaj sayılarının değişmediği.
- [ ] **Step 4:** Silme sorgularını kısıtlarla karşılaştırarak gözden geçir (yerel Postgres yok; canlı doğrulama Task 5'te).

### Task 2: Süre kuralları (saf mantık)

**Files:** Create `src/utils/messageRetention.js`, `scripts/test_message_retention.mjs`

**Interfaces — Produces:**
- `RETENTION_OPTIONS: {hours:number,label:string}[]` (sıra: 24, 168, 720, 0)
- `DEFAULT_RETENTION_HOURS = 24`
- `normalizeRetentionHours(value): 0|24|168|720|null` (`null/undefined` → `null`; tanınmayan sayı → `null`)
- `retentionLabel(hours): string`
- `isMessageExpired(msg, { ttlHours, enabledAtMs, nowMs }): boolean`
- `filterExpiredMessages(list, opts): list` (hiçbir şey atılmıyorsa aynı referansı döndürür)
- `isShorterRetention(fromHours, toHours): boolean` (`0` en uzun sayılır)

- [ ] **Step 1: Failing test.** `H = 3600000`, `now = 100*24*H`, `enabledAtMs = now - 50*24*H`; mevcut scriptlerdeki `test()` kalıbı:

```js
const opts = { ttlHours: 24, enabledAtMs, nowMs: now };
const at = (ms) => ({ id: 'm', created_at: new Date(ms).toISOString() });
assert.equal(isMessageExpired(at(now - 25 * H), opts), true);
assert.equal(isMessageExpired(at(now - 23 * H), opts), false);
assert.equal(isMessageExpired(at(now - 25 * H), { ...opts, ttlHours: 0 }), false);
assert.equal(isMessageExpired(at(now - 25 * H), { ...opts, ttlHours: null }), false);
assert.equal(isMessageExpired(at(now - 25 * H), { ...opts, enabledAtMs: null }), false);
assert.equal(isMessageExpired(at(enabledAtMs - H), opts), false);
assert.equal(isMessageExpired({ sentAt: now }, opts), false);
assert.equal(isMessageExpired({ sentAt: now - 25 * H }, opts), true);
assert.equal(isMessageExpired({ id: 'x' }, opts), false);
assert.equal(isMessageExpired({ id: 'fr-1', created_at: at(now - 25 * H).created_at }, opts), false);
const list = [at(now - H)];
assert.equal(filterExpiredMessages(list, opts), list);
assert.equal(normalizeRetentionHours(48), null);
assert.equal(normalizeRetentionHours('168'), 168);
assert.equal(isShorterRetention(168, 24), true);
assert.equal(isShorterRetention(24, 0), false);
assert.equal(isShorterRetention(0, 720), true);
```

- [ ] **Step 2:** `node scripts/test_message_retention.mjs` → FAIL (modül yok).
- [ ] **Step 3:** Modülü yaz. Zaman: `created_at`, yoksa `sentAt ?? sent_at`, ikisi de yoksa süresi dolmaz.
- [ ] **Step 4:** Aynı komut → tümü PASS.
- [ ] **Step 5:** Commit (onayla): `feat(retention): add message retention rules`

### Task 3: Veri erişimi, hook ve önbellek temizliği

**Files:** Modify `src/lib/supabase.js` (`updateChannel` ~1424, DM satır eşlemeleri), `src/hooks/useRealtimeChat.js` (return ~995); Create `src/hooks/useMessageRetention.js`

**Interfaces — Produces:**
- `dbService.fetchRetentionEnabledAt(): Promise<number|null>` (hata/tablo yok/yerel mod → `null`)
- `dbService.fetchDmRetention(userId, partnerId): Promise<number|null>` (satır yok → `24`; hata → `null`)
- `dbService.setDmRetention(userId, partnerId, hours): Promise<void>` (hata fırlatır; ikili `"C"` sırasıyla, yani JS `<`, küçük harf id)
- `dbService.updateChannel(id, { message_ttl_hours })`: alanı `dbUpdates`'e ekle; güncelleme reddedilirse çağırana hata dönsün.
- `useMessageRetention({ isDm, channelData, partnerId, userId }): { supported: boolean, enabledAtMs: number|null, ttlHours: number|null, setTtl(hours): Promise<void> }`. Grup: `channelData.message_ttl_hours`. DM: `dm_retention` + realtime aboneliği; sohbet değişince önceki değeri taşımaz (`null`'a döner).
- `useRealtimeChat(...)` dönüşüne `pruneExpired(opts)`: aktif odanın süresi dolanlarını state, `voys_cached_msgs_<id>` ve `localDb` kayıtlarından atar.

- [ ] **Step 1:** `fetchChannelMessages` ve DM eşlemelerinin her yolda `created_at` taşıdığını kontrol et; `dmColumns` içinde yoksa ekle.
- [ ] **Step 2:** `dbService` fonksiyonlarını ve hook'u yaz.
- [ ] **Step 3:** `pruneExpired`'i `filterExpiredMessages` ile yaz; değişiklik yoksa state güncellemez.
- [ ] **Step 4:** `npm run build` → başarılı; `for f in scripts/test_*.mjs` → yalnızca bilinen iki ses testi FAIL.
- [ ] **Step 5:** Commit (onayla): `feat(retention): load, save and prune per-chat retention`

### Task 4: Arayüz

**Files:** Create `src/components/RetentionControl.jsx`; Modify `src/App.jsx` (~1401 ve `<ChatArea>` ~2477), `src/components/ChatArea.jsx` (seçenek menüsü ~2078, Grup Bilgisi paneli, başlık altı)

**Interfaces:**
- Consumes: Task 2 ve 3.
- Produces: `RetentionSelect({ ttlHours, canEdit, onChange })`, `RetentionBanner({ ttlHours })`; `ChatArea` yeni prop `retention` (`useMessageRetention` dönüşü).

- [ ] **Step 1:** `App.jsx`: hook'u bağla; `ChatArea`'ya giden mesajları `filterExpiredMessages`'ten geçir; 60 saniyede bir ve sohbet açılınca `pruneExpired` çağır.
- [ ] **Step 2:** Seçici: DM'de seçenek menüsünde, grupta seçenek menüsü ve Grup Bilgisi'nde. `canEdit = isDmMode || isCurrentUserGroupAdmin`; yetkisiz kullanıcı yalnızca değeri görür. `supported` false ise hiç çizilmez.
- [ ] **Step 3:** `isShorterRetention` true ise onay iste: "Bu süreden eski mesajlar kalıcı olarak silinecek. Devam edilsin mi?" Kayıt hatasında `toast.error('Süre ayarı kaydedilemedi.')` ve eski değer kalır.
- [ ] **Step 4:** Bilgi satırı: `ttlHours > 0` iken "⏱ Mesajlar {retentionLabel} sonra silinir".
- [ ] **Step 5:** `npm run build`, `npm run lint` (yeni hata yok), testler.
- [ ] **Step 6:** `npm run dev` ile yerel arayüz kontrolü mümkünse yap; giriş gerektiren adımlar kullanıcıya bırakılır.
- [ ] **Step 7:** Commit (onayla): `feat(retention): add disappearing messages setting to chats`

### Task 5: Canlıya alma

- [ ] **Step 1:** Kullanıcı migration'ı SQL Editor'de çalıştırır.
- [ ] **Step 2:** Doğrula: anon istek `dm_retention` ve `retention_meta` için 0 satır; `rpc/purge_expired_messages` anon için reddedilir; kullanıcı dosya sonundaki sorguları çalıştırıp sonucu paylaşır (mesaj sayısı değişmemiş, cron işi var).
- [ ] **Step 3:** Onayla `npx vercel --prod`; yerleşik tarayıcıda yeni paketi doğrula.
- [ ] **Step 4:** Kullanıcı: F5, bir DM ve bir grupta süreyi değiştir, diğer tarafta göründüğünü kontrol et. 24 saat sonra silinme ertesi gün doğrulanır (`cron.job_run_details`).
