-- =====================================================================
-- Voys — Depolama ve RPC sıkılaştırma (2026-12-07)
-- =====================================================================
-- SORUN:
--   * Giriş yapmamış (anon) istemciler avatarları silebiliyor, değiştirebiliyor
--     ve iki depoya da dosya yükleyebiliyordu.
--   * get_unread_channel_counts / mark_channel_read, çağıranın kim olduğuna
--     bakmadan verilen kullanıcı kimliğiyle işlem yapıyordu (security definer).
--
-- BU SCRIPT:
--   1. Mevcut storage politikalarını public._storage_policy_backup_20261207'ye yedekler.
--   2. Avatar yazma/silme: yalnızca kendi klasörü, yöneticisi olunan grubun
--      klasörü ya da uygulama admini.
--   3. Ek dosya yükleme: yalnızca giriş yapmış kullanıcı, en fazla 50 MB.
--   4. İki RPC yalnızca çağıranın kendi kimliği için çalışır; anon çağıramaz.
--
-- Okuma politikalarına dokunulmaz (depolar herkese açık, mevcut linkler çalışır).
-- Ön koşul: 20261206_harden_rls.sql (is_app_admin, is_channel_admin).
-- Tek transaction; tekrar çalıştırmak güvenlidir.
-- =====================================================================

begin;

-- 1) Yedek -------------------------------------------------------------
create table if not exists public._storage_policy_backup_20261207 as
  select now() as backed_up_at, p.*
  from pg_policies p
  where p.schemaname = 'storage' and p.tablename = 'objects';
alter table public._storage_policy_backup_20261207 enable row level security; -- politika yok → yalnızca SQL editor

-- 2) Avatarlar ---------------------------------------------------------
-- Yol biçimi: <kullanıcı_id>/dosya  ya da  <grup_id>/dosya
drop policy if exists "Anyone can upload avatars" on storage.objects;
drop policy if exists "Anyone can upload avatars." on storage.objects;
drop policy if exists "Anyone can update avatars" on storage.objects;
drop policy if exists "Anyone can update avatars." on storage.objects;
drop policy if exists "Anyone can delete avatars" on storage.objects;
drop policy if exists "Anyone can delete avatars." on storage.objects;
drop policy if exists "Authenticated users can update avatars" on storage.objects;
drop policy if exists "avatars_insert_owner" on storage.objects;
drop policy if exists "avatars_update_owner" on storage.objects;
drop policy if exists "avatars_delete_owner" on storage.objects;

create policy "avatars_insert_owner" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'avatars' and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_channel_admin((storage.foldername(name))[1])
      or public.is_app_admin()
    )
  );

create policy "avatars_update_owner" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'avatars' and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_channel_admin((storage.foldername(name))[1])
      or public.is_app_admin()
    )
  )
  with check (
    bucket_id = 'avatars' and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_channel_admin((storage.foldername(name))[1])
      or public.is_app_admin()
    )
  );

create policy "avatars_delete_owner" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'avatars' and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_channel_admin((storage.foldername(name))[1])
      or public.is_app_admin()
    )
  );

-- 3) Sohbet ekleri -------------------------------------------------------
drop policy if exists "Anyone can upload chat attachments." on storage.objects;
drop policy if exists "chat_attachments_insert_authenticated" on storage.objects;
create policy "chat_attachments_insert_authenticated" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'chat-attachments');

-- Arayüzdeki sürükle-bırak sınırıyla aynı: 50 MB
update storage.buckets set file_size_limit = 52428800 where id = 'chat-attachments';

-- 4) RPC'ler -------------------------------------------------------------
create or replace function public.get_unread_channel_counts(p_user_id uuid)
returns table(channel_id text, unread_count bigint)
language sql security definer set search_path = public
as $$
  select
    cm.channel_id,
    count(m.id) as unread_count
  from channel_members cm
  join channel_messages m on m.channel_id = cm.channel_id
  where cm.user_id = p_user_id
    and p_user_id = auth.uid()
    and m.sender_id != p_user_id::text
    and (
      (cm.last_read_at is not null and (
        (m.sent_at is not null and m.sent_at > (extract(epoch from cm.last_read_at) * 1000)::bigint)
        or
        (m.created_at > cm.last_read_at)
      ))
      or
      (cm.last_read_at is null and (
        (m.sent_at is not null and cm.joined_at is not null and m.sent_at > (extract(epoch from cm.joined_at) * 1000)::bigint)
        or
        (cm.joined_at is not null and m.created_at > cm.joined_at)
      ))
    )
  group by cm.channel_id;
$$;

create or replace function public.mark_channel_read(p_channel_id text, p_user_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  update channel_members
  set last_read_at = timezone('utc'::text, now())
  where (channel_id = p_channel_id or channel_id = 'text-' || p_channel_id or 'text-' || channel_id = p_channel_id)
    and user_id = p_user_id
    and p_user_id = auth.uid();
end;
$$;

revoke all on function public.get_unread_channel_counts(uuid) from public, anon;
revoke all on function public.mark_channel_read(text, uuid)   from public, anon;
revoke all on function public.get_unread_dm_counts(text)      from public, anon;
grant execute on function public.get_unread_channel_counts(uuid) to authenticated;
grant execute on function public.mark_channel_read(text, uuid)   to authenticated;
grant execute on function public.get_unread_dm_counts(text)      to authenticated;
-- get_unread_dm_counts security invoker'dır (RLS uygulanır); yalnızca search_path sabitlenir.
alter function public.get_unread_dm_counts(text) set search_path = public;

commit;

-- =====================================================================
-- DOĞRULAMA (çalıştırdıktan sonra):
--   select policyname, cmd, roles from pg_policies
--   where schemaname = 'storage' order by cmd, policyname;
-- Beklenen: INSERT/UPDATE/DELETE politikalarının hepsi {authenticated};
-- yalnızca iki SELECT politikası {public}.
--
-- Uygulamada dene: profil fotoğrafı değiştir, grup fotoğrafı değiştir,
-- DM'de ve grupta dosya gönder, okunmamış sayaçları kontrol et.
--
-- GERİ ALMA: eski politikalar public._storage_policy_backup_20261207 içinde.
-- =====================================================================
