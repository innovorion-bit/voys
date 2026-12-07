import assert from 'node:assert/strict';
import { createSignalVerifier } from '../src/utils/signalVerification.js';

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

const make = (db = {}) =>
  createSignalVerifier({
    db: {
      hasSession: async () => true,
      profileExists: async () => false,
      messageExists: async () => false,
      channelHasMessages: async () => false,
      ...db,
    },
    sleep: async () => {},
    now: () => 5000,
  });

await test('account_deleted: profil duruyorsa yok sayılır', async () => {
  assert.equal(await make({ profileExists: async () => true }).accountDeleted({ userId: 'u1' }), null);
});

await test('account_deleted: profil yoksa uygulanır', async () => {
  assert.deepEqual(await make().accountDeleted({ userId: 'u1' }), { userId: 'u1' });
});

await test('oturum yoksa hiçbir sinyal uygulanmaz', async () => {
  const v = make({ hasSession: async () => false });
  assert.equal(await v.accountDeleted({ userId: 'u1' }), null);
  assert.equal(await v.deleteMessage({ messageId: 'm1' }), null);
  assert.equal(await v.clearChat({ channelId: 'text-a' }), null);
});

await test('sorgu hata verirse uygulanmaz', async () => {
  const boom = async () => { throw new Error('ağ'); };
  const v = make({ profileExists: boom, messageExists: boom, channelHasMessages: boom });
  assert.equal(await v.accountDeleted({ userId: 'u1' }), null);
  assert.equal(await v.deleteMessage({ messageId: 'm1' }), null);
  assert.equal(await v.clearChat({ channelId: 'text-a' }), null);
});

await test('delete_message: satır duruyorsa yok sayılır', async () => {
  assert.equal(await make({ messageExists: async () => true }).deleteMessage({ messageId: 'm1' }), null);
});

await test('delete_message: eski gönderen için ikinci denemede silinmişse uygulanır', async () => {
  let calls = 0;
  const v = make({ messageExists: async () => ++calls === 1 });
  assert.deepEqual(await v.deleteMessage({ messageId: 'm1' }), { messageId: 'm1' });
  assert.equal(calls, 2);
});

await test('clear_chat: kanalda mesaj varsa yok sayılır', async () => {
  assert.equal(await make({ channelHasMessages: async () => true }).clearChat({ channelId: 'text-a' }), null);
});

await test('clear_chat: tüm kimlik biçimleri sorulur ve zaman yerel saatten alınır', async () => {
  let asked;
  const v = make({ channelHasMessages: async (ids) => { asked = ids; return false; } });
  const out = await v.clearChat({ channelId: 'text-a', timestamp: 9e15 });
  assert.deepEqual(asked, ['text-a', 'a']);
  assert.equal(out.timestamp, 5000);
});

await test('clear_chat: DM ya da kanalsız yük yok sayılır', async () => {
  const v = make();
  assert.equal(await v.clearChat({ channelId: 'text-a', isDm: true }), null);
  assert.equal(await v.clearChat({ roomId: 'x' }), null);
});

await test('boş yükler yok sayılır', async () => {
  const v = make();
  assert.equal(await v.accountDeleted(null), null);
  assert.equal(await v.deleteMessage({}), null);
  assert.equal(await v.clearChat(undefined), null);
});

if (failed) process.exit(1);
