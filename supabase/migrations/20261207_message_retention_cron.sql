-- Voys — Süreli mesajlar, 2. ADIM: otomatik silmeyi başlatır.
-- Yalnızca (1) 20261207_message_retention.sql uygulandıktan VE (2) yeni sürüm
-- canlıya çıktıktan sonra çalıştırın; kullanıcılar süreyi görüp değiştirebilmeli.
create extension if not exists pg_cron;

-- Aynı isimle tekrar çağırmak işi günceller (yinelenmez).
select cron.schedule('voys-purge-expired-messages', '*/10 * * * *', 'select public.purge_expired_messages()');

-- Kontrol:  select jobname, schedule, active from cron.job where jobname = 'voys-purge-expired-messages';
-- Durdurma: select cron.unschedule('voys-purge-expired-messages');
