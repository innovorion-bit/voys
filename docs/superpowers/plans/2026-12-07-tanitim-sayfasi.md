# Tanıtım Sayfası Yenileme Uygulama Planı

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Voys tanıtım sayfasını Discord tarzı profesyonel bir düzenle yenilemek.

**Architecture:** Metinler ve bağlantılar saf bir modülde (`src/utils/landingContent.js`) durur ve testle korunur. Uygulama çizimleri ayrı bir bileşen dosyasındadır; `LandingPage.jsx` yalnızca düzeni kurar.

**Tech Stack:** React 19, Tailwind CSS 3, `lucide-react`, `react-router-dom` 7. Yeni paket yok.

**Spec:** `docs/superpowers/specs/2026-12-07-tanitim-sayfasi-design.md`

## Global Constraints

- Metinler Türkçe; ana renk `#8B51FF`.
- Discord'un logosu, karakteri ya da metni kullanılmaz. Telefon görseli yok.
- Şunlar yazılmaz: "25ms", "%1", "Sıfır Günlük", "%100", "Kurumsal", "Voys Inc."; yazılı mesajlar için "uçtan uca"; ücret bilgisi.
- İkonlar en fazla yaklaşık 128 px gösterilir.
- Hareketler `motion-safe:` ile verilir.
- **Commit, push ve deploy yok** (kullanıcı isteyene kadar).

## Review Focus

1. 375 px genişlik: yatay kaydırma çubuğu yok, menü ve düğmeler taşmıyor.
2. Açık tema seçmiş kullanıcı (`html.theme-light`): sayfa yine koyu ve okunur (`src/index.css` bazı sınıfları eziyor).
3. Oturum açık ziyaretçi: "Giriş Yap" yerine "Uygulamaya Git"; "Tarayıcıda Aç" `/channel/home` açar.
4. Menü bağlantıları: sabit menü, gidilen bölümün başlığını örtmez.
5. `body` üzerindeki `select-none` ve koyu olmayan şeffaf arka plan: sayfa kendi arka rengini verir, taşan süsler kırpılır.

---

### Task 1: İkonlar

**Files:**
- Create: `public/landing/*.png` (9 dosya), `public/landing/LICENSE-fluent-emoji.txt`

**Produces:** `/landing/{headphone,video_game,studio_microphone,speech_balloon,desktop_computer,hourglass_not_done,locked,rocket,sparkles}_3d.png`

- [ ] **Step 1:** Dosyaları `https://raw.githubusercontent.com/microsoft/fluentui-emoji/main/assets/<Ad>/3D/<dosya>` adresinden, lisansı deponun kökündeki `LICENSE` dosyasından indir.
- [ ] **Step 2:** Doğrula: 9 PNG imzası geçerli, toplam yaklaşık 256 KB, piksel boyutlarını yazdır; bir ikonu gözle aç.

### Task 2: İçerik modülü ve testi

**Files:**
- Create: `src/utils/landingContent.js`
- Test: `scripts/test_landing_content.mjs`

**Produces:**
- `DOWNLOAD_URL = '/Voys_1.0.0_x64-setup.exe'`
- `NAV_LINKS: {href, label}[]` → `#ozellikler`, `#guvenlik`, `#sss`
- `FEATURES: {id, title, body, bullets: string[], icons: string[], mockup: 'voice'|'screen'|'chat'|'retention'}[]` (spec'teki dört panel, o sırayla)
- `SECURITY_POINTS: {title, body, icon}[]`
- `FAQ: {q, a}[]` (kurulum, tarayıcıda kullanım, mikrofon ayarı, bas-konuş, süreli mesajlar)
- `FOOTER_COLUMNS: {title, links: ({label} & ({href} | {to} | {action: 'download'}))[]}[]`

- [ ] **Step 1: Başarısız testi yaz** (mevcut `test()` + `node:assert` kalıbı):
  - `FEATURES.map(f => f.mockup)` tam olarak `['voice','screen','chat','retention']`.
  - Modülün tüm metni `/25\s?ms|%\s?1\b|%\s?100|sıfır günlük|kurumsal|voys inc|uçtan uca|ücretsiz/i` ile eşleşmez.
  - Her `icons` / `icon` yolu `public/` altında gerçekten var.
  - `DOWNLOAD_URL` dosyası `public/` altında var.
  - Her `href`, `#ozellikler`, `#guvenlik`, `#sss` ya da bir `FEATURES` kimliğidir; her `to` değeri `/login` ya da `/register`; `/auth` hiç geçmez.
- [ ] **Step 2:** `node scripts/test_landing_content.mjs` → FAIL (modül yok).
- [ ] **Step 3:** Modülü yaz. Metinler yalnızca kodda var olan özellikleri anlatır; ekran paylaşımı "1080p, 60 FPS'e kadar", süreler "24 saat, 7 gün, 30 gün", genel bas-konuş kısayolu yalnızca masaüstünde.
- [ ] **Step 4:** Test → PASS.

### Task 3: Uygulama çizimleri

**Files:**
- Create: `src/components/landing/LandingMockups.jsx`

**Produces:** `AppWindowMockup()`, `VoiceMockup()`, `ScreenShareMockup()`, `ChatMockup()`, `RetentionMockup()`, `FloatingIcon({ src, className })`

- [ ] **Step 1:** Bileşenleri yaz: uydurma örnek adlar, gerçek kullanıcı verisi yok; her çizim `aria-hidden`; `FloatingIcon` görseli `alt=""`, `loading="lazy"`.
- [ ] **Step 2:** `npm run build` → başarılı.

### Task 4: Sayfa

**Files:**
- Modify: `src/components/LandingPage.jsx` (baştan yazılır; `export const LandingPage` aynı kalır)
- Modify: `src/index.css` (yalnızca süzülme animasyonu ve gerekirse sayfaya özel kurallar)

**Consumes:** Task 2 ve Task 3 dışa aktarımları.

- [ ] **Step 1:** Spec'teki altı bölümü sırayla kur. Mevcut indirme davranışı (`handleDownloadClick` ve bildirim kutusu) ile giriş durumu mantığı korunur. Bölümlere `scroll-mt-24`; SSS için yerel `<details>`; telefonda tek sütun. `voys_backgraund.jpg` kullanımı kalkar, dosya silinmez.
- [ ] **Step 2:** `npm run build`, `npm run lint`, tüm `scripts/test_*.mjs` → başarılı (canlıya yazan test varsa önce içeriğine bak, onu atla).

### Task 5: Görsel doğrulama

- [ ] **Step 1:** Yerel sunucuyu yerleşik tarayıcıda aç (`.claude/launch.json`, port 5173), `/landing` adresine git.
- [ ] **Step 2:** Masaüstü ve 375 px genişlikte tüm sayfayı gez; Review Focus 1–5'i tek tek kontrol et (1 için `document.documentElement.scrollWidth <= innerWidth`, 2 için sınıfı elle ekle). Konsolda yeni hata olmamalı.
- [ ] **Step 3:** Bulunan sorunları düzelt, Task 4 Step 2'yi yeniden çalıştır.
