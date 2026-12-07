import { useCallback, useEffect, useMemo, useState } from 'react';
import { dbService } from '../lib/supabase';
import {
  normalizeRetentionHours,
  keepChannelOverride,
  readCachedValue,
  writeCachedValue,
} from '../utils/messageRetention';

const ENABLED_AT_KEY = 'voys_retention_enabled_at';
const dmCacheKey = (key) => `voys_retention_dm_${key}`;
const storage = typeof window !== 'undefined' ? window.localStorage : undefined;

/**
 * Disappearing-message setting of the open chat.
 * Group chats read channels.message_ttl_hours; DMs read the dm_retention table.
 * `ttlHours` is null while unknown, which hides nothing. `confirmed` is false while a DM
 * value is only the remembered one: good enough to hide messages, not to drop them.
 */
export function useMessageRetention({ isDm, channelData, partnerId, userId }) {
  const [enabledAtMs, setEnabledAtMs] = useState(() => readCachedValue(storage, ENABLED_AT_KEY));
  // Values are tagged with the chat they belong to, so switching chats never shows a stale setting
  const [dmValue, setDmValue] = useState({ key: '', hours: null });
  const [channelOverride, setChannelOverride] = useState(null);

  const dmKey = isDm && partnerId && userId ? `${userId}|${partnerId}` : '';
  const channelId = !isDm ? channelData?.id || '' : '';
  const channelBase = normalizeRetentionHours(channelData?.message_ttl_hours);

  // Retry until known: one slow request at startup must not hide the feature for the whole session
  useEffect(() => {
    if (!userId) return undefined;
    let cancelled = false;
    let loaded = false;
    let timer = null;
    let delay = 5000;
    const load = async () => {
      clearTimeout(timer);
      const ms = await dbService.fetchRetentionEnabledAt();
      if (cancelled || loaded) return;
      if (ms) {
        loaded = true;
        writeCachedValue(storage, ENABLED_AT_KEY, ms);
        setEnabledAtMs(ms);
      } else if (delay <= 60000) {
        timer = setTimeout(load, delay);
        delay *= 4;
      }
    };
    const onFocus = () => {
      if (!loaded) load();
    };
    load();
    window.addEventListener('focus', onFocus);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [userId]);

  useEffect(() => {
    if (!dmKey || !enabledAtMs) return undefined;
    let cancelled = false;
    const apply = (value) => {
      const hours = normalizeRetentionHours(value);
      if (cancelled || hours === null) return;
      writeCachedValue(storage, dmCacheKey(dmKey), hours);
      setDmValue({ key: dmKey, hours });
    };
    dbService.fetchDmRetention(userId, partnerId).then(apply);
    const unsubscribe = dbService.subscribeDmRetention(userId, partnerId, apply);
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [dmKey, enabledAtMs, userId, partnerId]);

  const activeOverride = keepChannelOverride(channelOverride, channelId, channelBase);
  if (channelOverride && !activeOverride) setChannelOverride(null);

  let ttlHours = null;
  let confirmed = false;
  if (enabledAtMs) {
    if (dmKey) {
      confirmed = dmValue.key === dmKey;
      ttlHours = confirmed
        ? dmValue.hours
        : normalizeRetentionHours(readCachedValue(storage, dmCacheKey(dmKey)));
    } else if (channelId) {
      ttlHours = activeOverride ? activeOverride.hours : channelBase;
      confirmed = ttlHours !== null;
    }
  }

  const setTtl = useCallback(
    async (hours) => {
      if (isDm) {
        await dbService.setDmRetention(userId, partnerId, hours);
        writeCachedValue(storage, dmCacheKey(dmKey), hours);
        setDmValue({ key: dmKey, hours });
      } else {
        await dbService.setChannelRetention(channelId, hours);
        setChannelOverride({ key: channelId, hours, base: channelBase });
      }
    },
    [isDm, userId, partnerId, dmKey, channelId, channelBase]
  );

  return useMemo(
    () => ({ supported: ttlHours !== null, enabledAtMs, ttlHours, confirmed, setTtl }),
    [enabledAtMs, ttlHours, confirmed, setTtl]
  );
}
