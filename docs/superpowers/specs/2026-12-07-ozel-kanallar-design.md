# Özel gerçek zamanlı kanallar — tasarım (2026-12-07)

## Amaç
Dışarıdan biri sesli odayı dinleyemesin, sahte sinyallerle kullanıcıları atamasın ya da sohbet sildiremesin.

**Hedef değil:** kayıt kısıtlaması (davet kodu), uçtan uca şifreleme, gruptan çıkarılan kişiyi süren aramadan anında düşürme.
**Başarısızlık sayılır:** meşru bir üyenin sesli odaya girememesi, sesin bazı kişilere gitmemesi.

## Bugünkü durum
- Sesli oda kanalı `voys_voice_standupp-call-<oda>` herkese açık; katılımcılar peer kimliklerini presence'a yazıyor.
- `peerService` gelen aramada yalnızca `metadata.room` değerine bakıyor.
- `standupp_global_calls` ve `standupp_global_presence_v2` herkese açık; `account_deleted`, `admin_voice_control`, `clear_chat`, `delete_message` sinyalleri doğrulanmadan uygulanıyor. Yönetici kontrolü yalnızca yükteki id/e-postaya bakıyor.
- `realtime.messages` üzerinde RLS açık, politika yok.

## Yaklaşımlar
- **A. Supabase özel kanalları (seçildi):** erişimi sunucu denetler. SQL + kod; bir kez F5 geçişi.
- B. Yalnızca istemci kontrolü: kesintisiz ama kanallar açık kalır, sesli oda korunmaz.
- C. Gizli oda adları: az iş, ama çıkarılan üye adı bilmeye devam eder.

## Aşama 1 — sinyal doğrulaması (yalnızca kod)
Sinyal artık "emir" değil "ipucu": uygulanmadan önce veritabanından doğrulanır. Doğrulanamazsa (hata, zaman aşımı) uygulanmaz.

| Sinyal | Kural |
|---|---|
| `account_deleted` (kendisi) | `supabase.auth.getUser()` "kullanıcı yok" derse çıkış |
| `account_deleted` (başkası) | profil artık yoksa önbellekten temizle |
| `delete_message` | satır artık yoksa kaldır. Gönderen önce siler, sonra sinyal yollar (bugün tersi) |
| `clear_chat` | grupta, sinyal zamanından eski mesaj kalmadıysa uygula |

Karar mantığı `src/utils/signalVerification.js` içinde saf fonksiyon, `scripts/test_signal_verification.mjs` ile test edilir.

## Aşama 2 — özel kanallar (SQL + kod, tek yayın)
**SQL** (`supabase/migrations/20261208_private_realtime.sql`): `realtime.messages` için `authenticated` SELECT (alma) ve INSERT (gönderme) politikaları, `extension in ('broadcast','presence')`:

| Konu | Alabilir | Gönderebilir |
|---|---|---|
| `voys_voice_standupp-call-<grup>` | grup üyesi, uygulama admini | aynı |
| `voys_voice_standupp-call-dm-<a>--<b>` | a, b, uygulama admini | aynı |
| `standupp_global_presence_v2`, `standupp_global_calls` | giriş yapmış herkes | aynı |
| `voys_admin_control` (yeni) | giriş yapmış herkes | yalnızca uygulama admini |

Grup eşlemesi istemcideki kuralla aynı olmalı: kimlik küçük harf, `text-`/`voice-` öneki atılır, `[^a-z0-9_-]` → `_`. Bunu `security definer` bir fonksiyon yapar. Politikalar herkese açık kanalları etkilemediği için SQL, koddan **önce** güvenle çalıştırılır.

**Kod**
- Bu kanallar `private: true` ile açılır; yalnızca oturum varken kurulur, giriş/çıkışta yeniden kurulur, `CHANNEL_ERROR` olursa geri çekilmeli tekrar denenir.
- `admin_voice_control` yalnızca `voys_admin_control` kanalından kabul edilir; ortak kanaldaki dinleyicisi kaldırılır.
- `peerService`: gelen ses, ekran paylaşımı ve veri bağlantısı yalnızca arayan peer kimliği özel kanalın presence listesindeyse kabul edilir. Liste henüz gelmediyse en çok 5 sn beklenir, sonra reddedilir (arayanın mevcut yeniden deneme mantığı tekrar arar).
- Özel kanala girilemezse kullanıcıya "Sesli odaya güvenli bağlantı kurulamadı" uyarısı gösterilir; herkese açık kanala **geri düşülmez**.

**Supabase "Allow public access" ayarı açık kalır:** tablo değişikliği dinleyen kanallar ona bağlı. Açık ve özel kanalların yayınları birbirine geçmez; bu, presence için de yayından önce denenerek doğrulanır.

## Yayın ve geri alma
1. Aşama 1 deploy (kesintisiz).
2. SQL → deploy, sakin bir saatte. Herkes F5 atana kadar eski ve yeni sürüm birbirini sesli odada ve çevrimiçi listesinde görmez.
3. Geri alma: önceki Vercel deploy'una dönmek yeterli; politikalar kalabilir.

Her deploy ayrıca kullanıcı onayı ister.

## Doğrulama
- Birim testleri: sinyal kuralları ve konu adı eşlemesi.
- Canlıda iki gerçek hesapla: grup araması, DM araması, ekran paylaşımı, yönetici çıkarma, sohbet temizleme, mesaj silme.
- Giriş yapmamış bir dinleyici (salt okuma) sesli odada kimseyi görememeli.

## Kalan sınırlar
- Kayıt açık olduğu için hesap açan biri çevrimiçi listesini görür ve ortak kanala sahte "yazıyor / arama durumu" gönderebilir (zararsız görünüm sinyalleri).
- Kanal yetkisi bağlantı boyunca önbelleğe alınır: gruptan çıkarılan kişi yeniden bağlanana kadar kanalda kalır.

## Uygulayıcıya bırakılan
Yeniden deneme aralıkları, yardımcı fonksiyon adları, `delete_message` doğrulamasının toplu sorguya çevrilip çevrilmeyeceği.
