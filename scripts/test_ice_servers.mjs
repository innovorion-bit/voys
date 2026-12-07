import assert from 'node:assert/strict';
import {
  DEFAULT_ICE_SERVERS,
  sanitizeIceServers,
  parseStaticTurnFromEnv,
  mergeIceServers,
  resolveIceServers,
  __resetIceServersCacheForTests,
} from '../src/utils/iceServers.js';

const test = async (name, fn) => {
  try {
    __resetIceServersCacheForTests();
    await fn();
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
};

await test('sanitize drops malformed entries and TURN without credentials', () => {
  const out = sanitizeIceServers([
    { urls: 'stun:a.example:3478' },
    { urls: 'turn:b.example:443' },
    { urls: 'http://nope' },
    null,
    { urls: ['turn:c.example:443', 'turns:c.example:5349'], username: 'u', credential: 'p' },
  ]);
  assert.equal(out.length, 2);
  assert.equal(out[0].urls, 'stun:a.example:3478');
});

await test('static TURN env is parsed; missing credentials yield nothing', () => {
  const ok = parseStaticTurnFromEnv({
    VITE_TURN_URLS: 'turn:t.example:3478, turns:t.example:5349',
    VITE_TURN_USERNAME: 'u',
    VITE_TURN_CREDENTIAL: 'p',
  });
  assert.deepEqual(ok[0].urls, ['turn:t.example:3478', 'turns:t.example:5349']);
  assert.equal(parseStaticTurnFromEnv({ VITE_TURN_URLS: 'turn:t.example:3478' }).length, 0);
});

await test('nothing configured -> defaults unchanged, no fetch', async () => {
  let called = false;
  const servers = await resolveIceServers({}, async () => {
    called = true;
  });
  assert.equal(called, false);
  assert.deepEqual(servers, DEFAULT_ICE_SERVERS);
});

await test('remote URL servers come first, defaults kept as fallback', async () => {
  const remote = [{ urls: 'turn:r.example:443', username: 'u', credential: 'p' }];
  const servers = await resolveIceServers(
    { VITE_ICE_SERVERS_URL: 'https://x.example/creds' },
    async () => ({ ok: true, json: async () => remote }),
  );
  assert.equal(servers[0].urls, 'turn:r.example:443');
  assert.equal(servers.length, remote.length + DEFAULT_ICE_SERVERS.length);
});

await test('fetch failure or bad payload falls back to defaults and is not cached', async () => {
  let calls = 0;
  const failing = async () => {
    calls += 1;
    throw new Error('network');
  };
  assert.deepEqual(await resolveIceServers({ VITE_ICE_SERVERS_URL: 'https://x.example' }, failing), DEFAULT_ICE_SERVERS);
  assert.deepEqual(await resolveIceServers({ VITE_ICE_SERVERS_URL: 'https://x.example' }, failing), DEFAULT_ICE_SERVERS);
  assert.equal(calls, 2);
  const bad = async () => ({ ok: true, json: async () => ({ nope: 1 }) });
  assert.deepEqual(await resolveIceServers({ VITE_ICE_SERVERS_URL: 'https://x.example' }, bad), DEFAULT_ICE_SERVERS);
});

await test('mergeIceServers ignores invalid configured entries', () => {
  assert.deepEqual(mergeIceServers([{ urls: 'bogus' }]), DEFAULT_ICE_SERVERS);
});
