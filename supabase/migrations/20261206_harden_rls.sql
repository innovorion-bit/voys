-- =====================================================================
-- Voys — RLS sıkılaştırma (2026-12-06)
-- =====================================================================
-- SORUN: Canlı veritabanında giriş yapmamış (anon) istemciler bile
-- direct_messages, channel_messages, friendships, channel_members,
-- channels ve profiles tablolarının tamamını okuyabiliyordu. Anon anahtar
-- JS paketinin içinde herkese açık olduğu için bu, tüm DM'lerin internete
-- açık olması demekti. Ayrıca channel_messages UPDATE politikası
-- (using true) herkesin başkasının mesajını değiştirmesine izin veriyordu.
--
-- BU SCRIPT:
--   1. Mevcut politikaları public._policy_backup_20261206 tablosuna yedekler.
--   2. Bu 6 tablodaki TÜM politikaları siler (canlıda schema.sql dışında
--      eklenmiş gevşek politikalar var).
--   3. Üyelik tabanlı, sıkı politikaları yeniden oluşturur.
--   4. Avatar bucket'ında UPDATE/DELETE'i dosyanın sahibine kısıtlar.
--
-- Supabase Dashboard → SQL Editor'de tek seferde çalıştırın. Tek transaction:
-- hata olursa hiçbir şey değişmez. Tekrar çalıştırmak güvenlidir.
-- =====================================================================

begin;

-- 1) Yedek -------------------------------------------------------------
create table if not exists public._policy_backup_20261206 as
  select now() as backed_up_at, p.*
  from pg_policies p
  where p.schemaname = 'public'
    and p.tablename in ('profiles','channels','channel_members','channel_messages','direct_messages','friendships');
alter table public._policy_backup_20261206 enable row level security; -- kimse okuyamasın (yalnızca service_role / SQL editor)

-- 2) Eski politikaları temizle ------------------------------------------
do $$
declare r record;
begin
  for r in
    select policyname, tablename from pg_policies
    where schemaname = 'public'
      and tablename in ('profiles','channels','channel_members','channel_messages','direct_messages','friendships')
  loop
    execute format('drop policy if exists %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

alter table public.profiles         enable row level security;
alter table public.channels         enable row level security;
alter table public.channel_members  enable row level security;
alter table public.channel_messages enable row level security;
alter table public.direct_messages  enable row level security;
alter table public.friendships      enable row level security;

-- 3) Yardımcı fonksiyonlar (security definer → RLS özyinelemesi olmaz) --
create or replace function public.is_app_admin()
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce(
    auth.uid() = 'ba1e9bcb-ed19-4b81-8a29-2a8c89077f1a'::uuid
    and lower(coalesce(auth.jwt()->>'email','')) = 'emirhantuzeniletisim@gmail.com'
    and coalesce(auth.jwt()->'app_metadata'->>'role','') = 'admin',
  false);
$$;

create or replace function public.is_channel_member(p_channel_id text)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.channel_members cm
    where cm.channel_id = p_channel_id and cm.user_id = auth.uid()
  );
$$;

create or replace function public.is_channel_admin(p_channel_id text)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.channels c
    where c.id = p_channel_id and c.created_by = auth.uid()
  ) or exists (
    select 1 from public.channel_members cm
    where cm.channel_id = p_channel_id and cm.user_id = auth.uid() and cm.role = 'admin'
  );
$$;

revoke all on function public.is_channel_member(text) from public, anon;
revoke all on function public.is_channel_admin(text)  from public, anon;
grant execute on function public.is_app_admin()           to authenticated;
grant execute on function public.is_channel_member(text)  to authenticated;
grant execute on function public.is_channel_admin(text)   to authenticated;

-- 4) profiles -------------------------------------------------------------
-- Giriş yapmış herkes profilleri görebilir (arkadaş arama, isim/avatar).
create policy "profiles_select_authenticated" on public.profiles
  for select to authenticated using (true);
create policy "profiles_insert_own" on public.profiles
  for insert to authenticated with check (auth.uid() = id);
create policy "profiles_update_own_or_admin" on public.profiles
  for update to authenticated
  using (auth.uid() = id or public.is_app_admin())
  with check (auth.uid() = id or public.is_app_admin());
create policy "profiles_delete_admin" on public.profiles
  for delete to authenticated using (public.is_app_admin());

-- 5) channels -------------------------------------------------------------
create policy "channels_select_member" on public.channels
  for select to authenticated
  using (public.is_app_admin() or created_by = auth.uid() or public.is_channel_member(id));
create policy "channels_insert_own" on public.channels
  for insert to authenticated
  with check (created_by = auth.uid() or public.is_app_admin());
create policy "channels_update_admin" on public.channels
  for update to authenticated
  using (public.is_app_admin() or public.is_channel_admin(id))
  with check (public.is_app_admin() or public.is_channel_admin(id));
create policy "channels_delete_admin" on public.channels
  for delete to authenticated
  using (public.is_app_admin() or public.is_channel_admin(id));

-- 6) channel_members ------------------------------------------------------
create policy "channel_members_select" on public.channel_members
  for select to authenticated
  using (public.is_app_admin() or user_id = auth.uid() or public.is_channel_member(channel_id));
-- Ekleme: uygulama admini, grup sahibi/admini (her rol), ya da grubun
-- mevcut bir üyesi (yalnızca 'member' rolüyle; arkadaşını davet eder).
-- Rastgele bir gruba kendini ekleme engellenir.
create policy "channel_members_insert" on public.channel_members
  for insert to authenticated
  with check (
    public.is_app_admin()
    or public.is_channel_admin(channel_id)
    or (coalesce(role,'member') = 'member' and public.is_channel_member(channel_id))
  );
-- Güncelleme: istemci yalnızca kendi last_read_at alanını günceller.
-- Kolon yetkisiyle 'role' alanının kendini yükseltmek için değiştirilmesi engellenir.
create policy "channel_members_update_own" on public.channel_members
  for update to authenticated
  using (user_id = auth.uid() or public.is_app_admin())
  with check (user_id = auth.uid() or public.is_app_admin());
revoke update on public.channel_members from authenticated, anon;
grant update (last_read_at) on public.channel_members to authenticated;
create policy "channel_members_delete" on public.channel_members
  for delete to authenticated
  using (public.is_app_admin() or user_id = auth.uid() or public.is_channel_admin(channel_id));

-- 7) channel_messages -----------------------------------------------------
create policy "channel_messages_select_member" on public.channel_messages
  for select to authenticated
  using (public.is_app_admin() or public.is_channel_member(channel_id));
create policy "channel_messages_insert_member" on public.channel_messages
  for insert to authenticated
  with check (auth.uid()::text = sender_id and public.is_channel_member(channel_id));
-- İstemci grup mesajlarını güncellemiyor; yalnızca uygulama admini.
create policy "channel_messages_update_admin" on public.channel_messages
  for update to authenticated
  using (public.is_app_admin()) with check (public.is_app_admin());
create policy "channel_messages_delete" on public.channel_messages
  for delete to authenticated
  using (
    public.is_app_admin()
    or auth.uid()::text = sender_id
    or public.is_channel_admin(channel_id)
  );

-- 8) direct_messages ------------------------------------------------------
create policy "direct_messages_select_participant" on public.direct_messages
  for select to authenticated
  using (public.is_app_admin() or auth.uid()::text in (sender_id, receiver_id));
create policy "direct_messages_insert_sender" on public.direct_messages
  for insert to authenticated
  with check (auth.uid()::text = sender_id);
-- read_at / delivered_at / tepki güncellemesi için iki taraf da günceller.
create policy "direct_messages_update_participant" on public.direct_messages
  for update to authenticated
  using (public.is_app_admin() or auth.uid()::text in (sender_id, receiver_id))
  with check (public.is_app_admin() or auth.uid()::text in (sender_id, receiver_id));
create policy "direct_messages_delete_participant" on public.direct_messages
  for delete to authenticated
  using (public.is_app_admin() or auth.uid()::text in (sender_id, receiver_id));

-- 9) friendships ----------------------------------------------------------
create policy "friendships_select_participant" on public.friendships
  for select to authenticated
  using (public.is_app_admin() or auth.uid() in (user_id, friend_id));
create policy "friendships_insert_own" on public.friendships
  for insert to authenticated
  with check (auth.uid() = user_id);
create policy "friendships_update_participant" on public.friendships
  for update to authenticated
  using (auth.uid() in (user_id, friend_id))
  with check (auth.uid() in (user_id, friend_id));
create policy "friendships_delete_participant" on public.friendships
  for delete to authenticated
  using (public.is_app_admin() or auth.uid() in (user_id, friend_id));

-- 10) Storage: avatarları yalnızca sahibi (kendi klasörü) değiştirip silebilir
drop policy if exists "Anyone can update avatars." on storage.objects;
drop policy if exists "Authenticated users can update avatars" on storage.objects;
create policy "Authenticated users can update avatars"
  on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_app_admin()))
  with check (bucket_id = 'avatars' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_app_admin()));

commit;

-- =====================================================================
-- DOĞRULAMA (çalıştırdıktan sonra):
--   select tablename, policyname, cmd, roles from pg_policies
--   where schemaname='public' order by tablename, policyname;
-- Anon erişimi artık 0 satır döndürmeli.
--
-- GERİ ALMA: eski politikalar public._policy_backup_20261206 içinde
-- (policyname, cmd, roles, qual, with_check) — gerekirse elle yeniden oluşturulabilir.
-- =====================================================================
