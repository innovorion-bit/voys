# Süreli mesajlar — kısa tasarım (2026-12-07)

Durum: onay bekliyor.

## Amaç
Depolamayı sürekli temiz tutmak. DM ve grup mesajları varsayılan olarak 24 saat sonra silinir; süre sohbet ayarından uzatılabilir ya da kapatılabilir.

## Hedefler / hedef olmayanlar
- Hedef: süre dolan mesaj veritabanından gerçekten silinir (kimse çevrimiçi olmasa da).
- Hedef: sohbet başına süre ayarı.
- Hedef değil: gizlilik garantisi (ekran görüntüsü, kopyalama engellenmez); mesaj başına süre; dosya temizliğini değiştirmek.
- Kesinlikle olmamalı: özellik açıldığında eski geçmişin silinmesi; arkadaşlık istekleri ve "sohbeti temizle" kayıtlarının silinmesi.

## Yaklaşımlar
| | Nasıl | Artı / eksi |
|---|---|---|
| **A (seçildi)** | Sohbet "kaç saat sakla" tutar; zamanlanmış iş eskileri siler | Basit, eski istemcilerle de çalışır; süre değişikliği silinmemiş mesajları da etkiler |
| B | Her mesaja son kullanma zamanı damgalanır | WhatsApp gibi; daha fazla değişiklik, süre kısaltınca eski mesajlar yer kaplamaya devam eder |
| C (elendi) | İstemciler açıkken siler | Güvenilmez |

## Kurallar
- Seçenekler: 24 saat (varsayılan), 7 gün, 30 gün, Kapalı.
- Grupta ayarı grup sahibi/adminleri (ve uygulama admini) değiştirir; DM'de iki taraftan biri. Diğerleri değeri görür.
- Yalnızca özellik açıldıktan sonra gönderilen mesajlar silinir.
- Süre sunucunun kaydettiği `created_at` üzerinden hesaplanır (kullanıcının saati değil).
- Silme yaklaşık 10 dakikalık gecikmeyle olur; ekranda süre dolunca hemen gizlenir.
- Dosya ekleri: mevcut `storage-cleanup` (48 saat) olduğu gibi kalır. 7 gün / 30 gün / Kapalı sohbetlerde de dosyalar 48 saatte silinebilir.
- Sohbetin üstünde kalıcı küçük bir bilgi satırı geçerli süreyi gösterir (ayrı bir "süre değiştirildi" mesajı eklenmez).

## Veritabanı (`supabase/migrations/20261207_message_retention.sql`, SQL Editor'de elle)
- `channels.message_ttl_hours` (varsayılan 24; izinli: 0, 24, 168, 720; 0 = kapalı). Mevcut RLS güncellemeyi zaten grup adminlerine kısıtlıyor.
- `dm_retention(user_a, user_b, ttl_hours, updated_by, updated_at)`: `user_a < user_b`; satır yoksa 24. RLS: yalnızca iki taraf (ve uygulama admini).
- Özelliğin açıldığı an kaydedilir (script tekrar çalıştırılırsa değişmez).
- `purge_expired_messages()` + `pg_cron` ile 10 dakikada bir; istemcilere çalıştırma yetkisi yok.
- `direct_messages` içinde `dm-control-cleared` ve `dm-friendship-requests` odaları hariç tutulur.

## İstemci
- Grup Bilgisi'nde ve DM menüsünde süre seçici.
- Süre mantığı `src/utils/messageRetention.js` + `scripts/test_message_retention.mjs`: ekrandaki liste ve tarayıcı önbelleği süresi dolanları atar (önbellek silinen mesajı geri getirmemeli); dakikada bir yenilenir.
- Migration uygulanmamışsa uygulama bugünkü gibi çalışır, seçici gizlenir.

## Yayın sırası
1. SQL migration (kullanıcı çalıştırır) → 2. doğrulama → 3. deploy (kullanıcı onayıyla) → 4. silme işini başlatan ikinci SQL (`..._cron.sql`).

## Başarı ölçütü
Varsayılan sohbette gönderilen mesaj 24 saat sonra hem ekrandan hem veritabanından yok olur; "Kapalı" sohbette kalır; eski geçmiş, arkadaşlıklar ve admin paneli etkilenmez.

## Uygulayıcıya bırakılanlar
Arayüz yerleşimi ve görünümü (mevcut stile uygun), fonksiyon adları, silme sorgusunun indekslenmesi.
