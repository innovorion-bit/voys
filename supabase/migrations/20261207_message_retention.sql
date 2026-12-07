-- =====================================================================
-- Voys — Süreli mesajlar (2026-12-07)
-- =====================================================================
-- 1. ADIM (2. adım: 20261207_message_retention_cron.sql, deploy sonrası)
-- Mesajlar varsayılan 24 saat sonra silinir. Süre sohbet başına tutulur
-- (0 = kapalı, 24, 168, 720 saat).
-- YALNIZCA bu script'in ilk çalıştırıldığı andan sonra oluşan mesajlar
-- silinir; eski geçmişe dokunulmaz.
--
-- Önce 20261206_harden_rls.sql uygulanmış olmalı (is_app_admin).
-- Supabase Dashboard → SQL Editor'de tek seferde çalıştırın.
-- Tek transaction; tekrar çalıştırmak güvenlidir.
-- =====================================================================

begin;

-- 1) Grup süresi (güncelleme yetkisi mevcut channels_update_admin politikasında)
alter table public.channels
  add column if not exists message_ttl_hours smallint not null default 24;
alter table public.channels drop constraint if exists channels_message_ttl_check;
alter table public.channels
  add constraint channels_message_ttl_check check (message_ttl_hours in (0, 24, 168, 720));

-- 2) Özelliğin açıldığı an (tek satır; tekrar çalıştırınca değişmez)
create table if not exists public.retention_meta (
  id boolean primary key default true check (id),
  enabled_at timestamptz not null default now()
);
insert into public.retention_meta (id) values (true) on conflict (id) do nothing;
alter table public.retention_meta enable row level security;
drop policy if exists "retention_meta_select" on public.retention_meta;
create policy "retention_meta_select" on public.retention_meta
  for select to authenticated using (true);
revoke insert, update, delete on public.retention_meta from anon, authenticated;
grant select on public.retention_meta to authenticated;

-- 3) DM süresi (iki kullanıcı başına bir satır; satır yoksa 24 saat)
create table if not exists public.dm_retention (
  user_a text not null,
  user_b text not null,
  ttl_hours smallint not null default 24 check (ttl_hours in (0, 24, 168, 720)),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  primary key (user_a, user_b),
  check (user_a collate "C" < user_b collate "C")
);
alter table public.dm_retention enable row level security;
drop policy if exists "dm_retention_select" on public.dm_retention;
create policy "dm_retention_select" on public.dm_retention
  for select to authenticated
  using (auth.uid()::text in (user_a, user_b) or public.is_app_admin());
drop policy if exists "dm_retention_insert" on public.dm_retention;
create policy "dm_retention_insert" on public.dm_retention
  for insert to authenticated
  with check (auth.uid()::text in (user_a, user_b) or public.is_app_admin());
drop policy if exists "dm_retention_update" on public.dm_retention;
create policy "dm_retention_update" on public.dm_retention
  for update to authenticated
  using (auth.uid()::text in (user_a, user_b) or public.is_app_admin())
  with check (auth.uid()::text in (user_a, user_b) or public.is_app_admin());
grant select, insert, update on public.dm_retention to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'dm_retention'
  ) then
    alter publication supabase_realtime add table public.dm_retention;
  end if;
end $$;

-- 4) Silme işi
create index if not exists channel_messages_channel_created_idx
  on public.channel_messages (channel_id, created_at);
create index if not exists direct_messages_created_idx
  on public.direct_messages (created_at);

create or replace function public.purge_expired_messages()
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.channel_messages m
   using public.channels c, public.retention_meta r
   where m.channel_id = c.id
     and c.message_ttl_hours > 0
     and m.created_at >= r.enabled_at
     and m.created_at < now() - make_interval(hours => c.message_ttl_hours::int);

  -- Arkadaşlık istekleri ve "sohbeti temizle" kayıtları asla silinmez.
  delete from public.direct_messages m
   using public.retention_meta r
   where m.room_id not in ('dm-control-cleared', 'dm-friendship-requests')
     and m.id::text not like 'fr-%'
     and m.sender_id <> m.receiver_id  -- kendine yazılan notların süre ayarı yok, silinmez
     and m.created_at >= r.enabled_at
     and coalesce((
           select d.ttl_hours from public.dm_retention d
            where d.user_a = least(m.sender_id collate "C", m.receiver_id collate "C")
              and d.user_b = greatest(m.sender_id collate "C", m.receiver_id collate "C")
         ), 24) > 0
     and m.created_at < now() - make_interval(hours => coalesce((
           select d.ttl_hours from public.dm_retention d
            where d.user_a = least(m.sender_id collate "C", m.receiver_id collate "C")
              and d.user_b = greatest(m.sender_id collate "C", m.receiver_id collate "C")
         ), 24)::int);
$$;

revoke all on function public.purge_expired_messages() from public, anon, authenticated;

commit;

-- NOT: Bu script silmeyi BAŞLATMAZ. Yeni sürüm canlıya çıktıktan sonra
-- 20261207_message_retention_cron.sql çalıştırılır.

-- =====================================================================
-- DOĞRULAMA (aşağıdaki sorguyu ayrıca çalıştırıp sonucu paylaşın):
--
-- select
--   (select count(*) from public.channel_messages) as grup_mesaji,
--   (select count(*) from public.direct_messages)  as dm,
--   (select enabled_at from public.retention_meta) as acilis;
--
-- Ardından:  select public.purge_expired_messages();
-- ve ilk sorguyu tekrar çalıştırın: mesaj sayıları DEĞİŞMEMELİ.
--
-- =====================================================================
