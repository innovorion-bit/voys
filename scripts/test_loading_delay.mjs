import assert from 'node:assert';
import { getRemainingLoadingMs } from '../src/utils/loadingDelay.js';

let failed = 0;
const test = (name, fn) => {
  try {
    fn();
    console.log(`✓ ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`✗ ${name}\n  ${err.message}`);
  }
};

test('tarayıcıda açılış bekletilmez', () => {
  assert.strictEqual(getRemainingLoadingMs({ isDesktop: false, elapsedMs: 0 }), 0);
});

test('masaüstünde açılış ekranı en az 3,2 saniye kalır', () => {
  assert.strictEqual(getRemainingLoadingMs({ isDesktop: true, elapsedMs: 0 }), 3200);
  assert.strictEqual(getRemainingLoadingMs({ isDesktop: true, elapsedMs: 1200 }), 2000);
});

test('masaüstünde süre dolduysa ek bekleme yok', () => {
  assert.strictEqual(getRemainingLoadingMs({ isDesktop: true, elapsedMs: 5000 }), 0);
});

if (failed) process.exit(1);
