import assert from 'node:assert';
import { existsSync } from 'node:fs';
import {
  DOWNLOAD_URL,
  NAV_LINKS,
  FEATURES,
  SECURITY_POINTS,
  FAQ,
  FOOTER_COLUMNS,
} from '../src/utils/landingContent.js';

let passed = 0;
const test = (name, fn) => {
  try {
    fn();
    passed += 1;
    console.log(`✓ ${name}`);
  } catch (error) {
    console.error(`✗ ${name}\n`, error.message);
    process.exitCode = 1;
  }
};

const inPublic = (path) => existsSync(new URL(`../public${path}`, import.meta.url));
const footerLinks = FOOTER_COLUMNS.flatMap((column) => column.links);
const anchors = new Set(['#ozellikler', '#guvenlik', '#sss', ...FEATURES.map((f) => `#${f.id}`)]);

test('dört özellik paneli sırayla gelir', () => {
  assert.deepStrictEqual(FEATURES.map((f) => f.mockup), ['voice', 'screen', 'chat', 'retention']);
});

test('doğrulanmamış iddialar yazılmaz', () => {
  const text = JSON.stringify([NAV_LINKS, FEATURES, SECURITY_POINTS, FAQ, FOOTER_COLUMNS]);
  const banned = /25\s?ms|%\s?1\b|%\s?100|sıfır günlük|kurumsal|voys inc|uçtan uca|ücretsiz/iu;
  assert.doesNotMatch(text, banned);
});

test('her ikon dosyası public altında vardır', () => {
  const icons = [...FEATURES.flatMap((f) => f.icons), ...SECURITY_POINTS.map((p) => p.icon)];
  assert.ok(icons.length > 0);
  icons.forEach((icon) => assert.ok(inPublic(icon), `eksik: ${icon}`));
});

test('kurulum dosyası public altında vardır', () => {
  assert.ok(inPublic(DOWNLOAD_URL), DOWNLOAD_URL);
});

test('her bağlantı var olan bir yere gider', () => {
  [...NAV_LINKS, ...footerLinks.filter((l) => l.href)].forEach((l) =>
    assert.ok(anchors.has(l.href), `bilinmeyen bölüm: ${l.href}`)
  );
  footerLinks.forEach((l) => {
    assert.ok(l.href || l.to || l.action === 'download', `hedefsiz: ${l.label}`);
    if (l.to) assert.ok(['/login', '/register'].includes(l.to), `bilinmeyen rota: ${l.to}`);
  });
});

const retention = FEATURES.find((f) => f.mockup === 'retention');
const answer = (word) => FAQ.find((item) => item.q.includes(word)).a;

test('süreli mesajların varsayılan olarak açık olduğu söylenir', () => {
  assert.match(JSON.stringify(retention), /varsayılan[^"]*24 saat/iu);
  assert.match(answer('Süreli'), /varsayılan[^.]*24 saat/iu);
  assert.doesNotMatch(JSON.stringify([retention, SECURITY_POINTS, FAQ]), /açtığında/iu);
});

test('mesajlara yöneticinin de erişebildiği söylenir', () => {
  assert.match(JSON.stringify(SECURITY_POINTS), /yönetici/iu);
});

test('görsellerin süreden bağımsız silinebildiği söylenir', () => {
  assert.match(answer('Süreli'), /görsel[^.]*48 saat/iu);
});

test('tarayıcıda bas-konuş için pencerenin odakta olması gerektiği söylenir', () => {
  assert.match(answer('Bas-konuş'), /odakta/iu);
});

test('mikrofon ayarı doğru sekmeyi gösterir', () => {
  assert.match(answer('Mikrofon'), /Aygıt/u);
});

console.log(`\n${passed}/10 geçti`);
