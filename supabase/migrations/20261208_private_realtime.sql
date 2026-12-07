-- =====================================================================
-- Voys — Özel gerçek zamanlı kanallar (2026-12-08)
-- Spec: docs/superpowers/specs/2026-12-07-ozel-kanallar-design.md
-- =====================================================================
-- Yalnızca `private: true` kanalları etkiler; canlıdaki eski (açık) kanallar
-- çalışmaya devam eder. Bu yüzden koddan ÖNCE güvenle çalıştırılır.
-- Ön koşul: 20261206_harden_rls.sql (is_app_admin).
-- Tek transaction; tekrar çalıştırmak güvenlidir.
-- =====================================================================

begin;

-- Grup kimliğinden sesli oda anahtarı. İstemciyle aynı kural:
-- canonicalChannelId (küçük harf, text-/voice- öneki yok) + güvenli karakterler.
create or replace function public.voice_room_key(p_channel_id text)
returns text
language sql immutable set search_path = public
as $$
  select regexp_replace(
    regexp_replace(lower(btrim(p_channel_id)), '^(text-|voice-)', ''),
    '[^a-z0-9_-]', '_', 'g'
  );
$$;

-- İki grup aynı odaya düşemez. Yoksa biri "voice-<ad>" grubu açıp başkasının
-- "text-<ad>" odasına üye sayılırdı.
create unique index if not exists channels_voice_room_key_idx
  on public.channels (public.voice_room_key(id));

create or replace function public.voice_topic_allowed(p_topic text)
returns boolean
language plpgsql stable security definer set search_path = public
as $$
declare
  prefix constant text := 'voys_voice_standupp-call-';
  uuid_re constant text := '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
  room text;
  pair text[];
begin
  if auth.uid() is null or p_topic is null or left(p_topic, length(prefix)) <> prefix then
    return false;
  end if;
  if public.is_app_admin() then
    return true;
  end if;
  room := substr(p_topic, length(prefix) + 1);

  -- DM odası: yalnızca iki taraf. "dm-" ile başlayan ad grup üyeliğiyle açılamaz.
  if left(room, 3) = 'dm-' then
    pair := regexp_match(room, '^dm-(' || uuid_re || ')--(' || uuid_re || ')$');
    if pair is not null then
      return auth.uid()::text in (pair[1], pair[2]);
    end if;
  end if;

  return exists (
    select 1
    from public.channels c
    join public.channel_members m on m.channel_id = c.id
    where m.user_id = auth.uid() and public.voice_room_key(c.id) = room
  );
end;
$$;

revoke all on function public.voice_topic_allowed(text) from public, anon;
grant execute on function public.voice_topic_allowed(text) to authenticated;

drop policy if exists "voys_realtime_receive" on realtime.messages;
create policy "voys_realtime_receive" on realtime.messages
  for select to authenticated
  using (
    extension in ('broadcast', 'presence') and (
      (select realtime.topic()) in ('standupp_global_presence_v2', 'standupp_global_calls', 'voys_admin_control')
      or public.voice_topic_allowed((select realtime.topic()))
    )
  );

drop policy if exists "voys_realtime_send" on realtime.messages;
create policy "voys_realtime_send" on realtime.messages
  for insert to authenticated
  with check (
    extension in ('broadcast', 'presence') and (
      (select realtime.topic()) in ('standupp_global_presence_v2', 'standupp_global_calls')
      or ((select realtime.topic()) = 'voys_admin_control' and public.is_app_admin())
      or public.voice_topic_allowed((select realtime.topic()))
    )
  );

commit;

-- GERİ ALMA:
--   drop policy "voys_realtime_receive" on realtime.messages;
--   drop policy "voys_realtime_send" on realtime.messages;
--   drop index public.channels_voice_room_key_idx;
