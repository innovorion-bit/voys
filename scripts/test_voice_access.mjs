import assert from 'node:assert/strict';
import { isPeerInPresence, waitUntil } from '../src/utils/voiceAccess.js';

let failed = 0;
async function test(name, fn) {
  try {
    await fn();
    console.log(`✓ ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`✗ ${name}\n  ${err.message}`);
  }
}

const state = { 'peer-a': [{ peerId: 'peer-a', room: 'standupp-call-x' }] };

await test('odada görünen peer kabul edilir', () => {
  assert.equal(isPeerInPresence(state, 'peer-a', 'standupp-call-x'), true);
});

await test('listede olmayan peer reddedilir', () => {
  assert.equal(isPeerInPresence(state, 'peer-b', 'standupp-call-x'), false);
  assert.equal(isPeerInPresence({}, 'peer-a', 'standupp-call-x'), false);
  assert.equal(isPeerInPresence(undefined, 'peer-a', 'standupp-call-x'), false);
});

await test('başka odanın kaydı ve prototip anahtarları sayılmaz', () => {
  assert.equal(isPeerInPresence(state, 'peer-a', 'standupp-call-y'), false);
  assert.equal(isPeerInPresence(state, 'constructor', 'standupp-call-x'), false);
});

await test('waitUntil koşul sonradan sağlanırsa true döner', async () => {
  let n = 0;
  assert.equal(await waitUntil(() => ++n === 3, { timeoutMs: 1000, intervalMs: 100, sleep: async () => {} }), true);
});

await test('waitUntil süre dolunca false döner', async () => {
  let n = 0;
  assert.equal(await waitUntil(() => { n += 1; return false; }, { timeoutMs: 500, intervalMs: 100, sleep: async () => {} }), false);
  assert.equal(n, 6);
});

if (failed) process.exit(1);
