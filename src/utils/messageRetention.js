// Süreli mesaj kuralları. Sunucudaki purge_expired_messages() ile aynı kalmalı
// (supabase/migrations/20261207_message_retention.sql).

export const DEFAULT_RETENTION_HOURS = 24;

export const RETENTION_OPTIONS = [
  { hours: 24, label: '24 saat' },
  { hours: 168, label: '7 gün' },
  { hours: 720, label: '30 gün' },
  { hours: 0, label: 'Kapalı' },
];

/** Known duration or null (null = "not known yet / unsupported", which never hides anything). */
export function normalizeRetentionHours(value) {
  if (value === null || value === undefined || value === '') return null;
  const hours = Number(value);
  return RETENTION_OPTIONS.some((o) => o.hours === hours) ? hours : null;
}

export function retentionLabel(hours) {
  return RETENTION_OPTIONS.find((o) => o.hours === hours)?.label || '';
}

function toMs(value) {
  if (value === null || value === undefined || value === '') return NaN;
  if (typeof value === 'number') return value;
  const num = Number(value);
  return Number.isNaN(num) ? Date.parse(value) : num;
}

export function isMessageExpired(msg, { ttlHours, enabledAtMs, nowMs = Date.now() } = {}) {
  if (!msg || !ttlHours || !enabledAtMs) return false;
  if (typeof msg.id === 'string' && msg.id.startsWith('fr-')) return false;
  let createdMs = toMs(msg.created_at);
  if (!Number.isFinite(createdMs)) createdMs = toMs(msg.sentAt ?? msg.sent_at);
  if (!Number.isFinite(createdMs)) return false;
  if (createdMs < enabledAtMs) return false;
  return createdMs < nowMs - ttlHours * 3600000;
}

/** Returns the same array when nothing is expired, so React state/memo stays stable. */
export function filterExpiredMessages(list, opts) {
  if (!Array.isArray(list) || list.length === 0) return list;
  const nowMs = opts?.nowMs ?? Date.now();
  const kept = list.filter((m) => !isMessageExpired(m, { ...opts, nowMs }));
  return kept.length === list.length ? list : kept;
}

/** True when switching would delete messages that are currently kept (0 = forever). */
export function isShorterRetention(fromHours, toHours) {
  const asDuration = (h) => (h === 0 ? Infinity : h);
  return asDuration(toHours) < asDuration(fromHours);
}

/**
 * The group value we just saved is shown only until the channel record changes.
 * Returns null once it is obsolete, so it can never resurface after another admin's change.
 */
export function keepChannelOverride(override, channelId, channelHours) {
  return override && override.key === channelId && override.base === channelHours ? override : null;
}

/** Last known retention values, so an F5 does not flash expired messages. */
export function readCachedValue(storage, key) {
  try {
    const raw = storage?.getItem(key);
    if (raw === null || raw === undefined || raw === '') return null;
    const num = Number(raw);
    return Number.isFinite(num) ? num : null;
  } catch {
    return null;
  }
}

export function writeCachedValue(storage, key, value) {
  try {
    storage?.setItem(key, String(value));
  } catch {
    // storage full or blocked: the cache is only a convenience
  }
}
