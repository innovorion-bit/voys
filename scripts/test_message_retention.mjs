import assert from 'node:assert/strict';
import {
  RETENTION_OPTIONS,
  DEFAULT_RETENTION_HOURS,
  normalizeRetentionHours,
  retentionLabel,
  isMessageExpired,
  filterExpiredMessages,
  isShorterRetention,
  keepChannelOverride,
  readCachedValue,
  writeCachedValue,
} from '../src/utils/messageRetention.js';

const test = (name, fn) => {
  try {
    fn();
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
};

const H = 3600000;
const now = 100 * 24 * H;
const enabledAtMs = now - 50 * 24 * H;
const opts = { ttlHours: 24, enabledAtMs, nowMs: now };
const at = (ms) => ({ id: 'm', created_at: new Date(ms).toISOString() });

test('options, default and labels', () => {
  assert.deepEqual(RETENTION_OPTIONS.map((o) => o.hours), [24, 168, 720, 0]);
  assert.equal(DEFAULT_RETENTION_HOURS, 24);
  assert.equal(retentionLabel(168), '7 gün');
  assert.equal(retentionLabel(0), 'Kapalı');
});

test('expires only past the ttl', () => {
  assert.equal(isMessageExpired(at(now - 25 * H), opts), true);
  assert.equal(isMessageExpired(at(now - 23 * H), opts), false);
});

test('off, unknown ttl or inactive feature never expire', () => {
  assert.equal(isMessageExpired(at(now - 25 * H), { ...opts, ttlHours: 0 }), false);
  assert.equal(isMessageExpired(at(now - 25 * H), { ...opts, ttlHours: null }), false);
  assert.equal(isMessageExpired(at(now - 25 * H), { ...opts, enabledAtMs: null }), false);
});

test('history from before activation is kept', () => {
  assert.equal(isMessageExpired(at(enabledAtMs - H), opts), false);
});

test('falls back to sentAt; no timestamp never expires', () => {
  assert.equal(isMessageExpired({ sentAt: now }, opts), false);
  assert.equal(isMessageExpired({ sentAt: now - 25 * H }, opts), true);
  assert.equal(isMessageExpired({ sent_at: String(now - 25 * H) }, opts), true);
  assert.equal(isMessageExpired({ id: 'x' }, opts), false);
});

test('friend request records are never expired', () => {
  assert.equal(isMessageExpired({ ...at(now - 25 * H), id: 'fr-1' }, opts), false);
});

test('filter keeps the same reference when nothing is removed', () => {
  const list = [at(now - H)];
  assert.equal(filterExpiredMessages(list, opts), list);
  assert.equal(filterExpiredMessages([at(now - 25 * H), list[0]], opts).length, 1);
});

test('normalize accepts only known durations', () => {
  assert.equal(normalizeRetentionHours(48), null);
  assert.equal(normalizeRetentionHours('168'), 168);
  assert.equal(normalizeRetentionHours(0), 0);
  assert.equal(normalizeRetentionHours(null), null);
  assert.equal(normalizeRetentionHours(undefined), null);
  assert.equal(normalizeRetentionHours(''), null);
});

test('shorter retention detection treats off as longest', () => {
  assert.equal(isShorterRetention(168, 24), true);
  assert.equal(isShorterRetention(24, 168), false);
  assert.equal(isShorterRetention(24, 0), false);
  assert.equal(isShorterRetention(0, 720), true);
});

test('own saved group value is dropped once the channel record moves on', () => {
  const mine = { key: 'c1', hours: 168, base: 24 };
  assert.equal(keepChannelOverride(mine, 'c1', 24), mine); // echo not arrived yet
  assert.equal(keepChannelOverride(mine, 'c1', 168), null); // echo arrived
  assert.equal(keepChannelOverride(mine, 'c2', 24), null); // other chat
  assert.equal(keepChannelOverride(null, 'c1', 24), null);
});

test('last known values survive reload; broken storage is ignored', () => {
  const mem = new Map();
  const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  assert.equal(readCachedValue(storage, 'a'), null);
  writeCachedValue(storage, 'a', 0);
  assert.equal(readCachedValue(storage, 'a'), 0);
  const broken = { getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('x'); } };
  writeCachedValue(broken, 'a', 24);
  assert.equal(readCachedValue(broken, 'a'), null);
  assert.equal(readCachedValue(undefined, 'a'), null);
});
