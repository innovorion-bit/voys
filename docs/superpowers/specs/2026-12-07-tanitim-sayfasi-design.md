# Tanıtım sayfası yenileme (kısa tasarım)

## Amaç
Ziyaretçinin gördüğü sayfa Discord'un sitesi gibi profesyonel görünsün ve ürünü göstersin. Ana eylem: Windows için indirmek ya da tarayıcıda açmak.

## Kapsam
- Yalnızca `src/components/LandingPage.jsx` (`/`, `/landing`, `/download`, `/downloads`) ve ona ait görseller.
- Kapsam dışı: sohbet ekranı, giriş/kayıt sayfaları, masaüstü kurulumu, veritabanı.
- Başarısızlık sayılır: Discord'un logosunu, karakterini ya da metnini kopyalamak; yapılmayan bir özelliği ya da ölçülmemiş bir rakamı yazmak; telefonda bozulan yerleşim.

## Yaklaşımlar
| Yol | Artısı | Eksisi |
|---|---|---|
| A: kodla çizilmiş Voys ekranları | Net, hafif, ürünü gösterir | Uygulamayla birebir değil |
| B: gerçek ekran görüntüleri | En dürüst görünüm | Demo hesap gerekir, eskir |
| C: karakterler ve 3B çizimler | Discord'a en yakın | Özgün çizim gerekir |

**Seçilen:** C, görseller hazır ücretsiz 3B ikonlardan (Microsoft Fluent Emoji, MIT lisansı). Özgün karakter olmayacak.

**Benim önerim (onayına bağlı):** İkonlar tek başına panelleri doldurmaz. Bu yüzden her panelde kodla çizilmiş sade bir Voys ekranı olur, ikonlar çevresinde süzülür.

## Sayfa düzeni
1. **Üst menü** (kaydırınca sabit kalır): logo; Özellikler, Güvenlik, SSS, İndir; sağda "Giriş Yap" / "Uygulamaya Git".
2. **İlk ekran:** büyük, kalın, büyük harfli başlık; kısa açıklama; "Windows için İndir" ve "Tarayıcıda Aç"; Voys uygulama penceresi çizimi ve süzülen ikonlar.
3. **Dört geniş panel** (görsel ve metin sırayla yer değiştirir):
   - Sesli kanallar: yapay zeka gürültü engelleme (RNNoise), bas-konuş (masaüstünde genel kısayol).
   - Ekran paylaşımı: 1080p, 60 FPS'e kadar.
   - DM ve gruplar: mesajlaşma, GIF.
   - Süreli mesajlar: 24 saat, 7 gün, 30 gün.
4. **Güvenlik:** ses ve görüntü WebRTC ile şifreli taşınır; erişim veritabanı kurallarıyla (RLS) sınırlıdır. Yazılı mesajlar için "uçtan uca şifreli" denmez.
5. **SSS:** birkaç açılır soru (ücret yazılmaz; kurulum, tarayıcıda kullanım, mikrofon ayarı).
6. **Kapanış çağrısı** ve sütunlu **alt bilgi**.

Telefonda her şey tek sütuna iner. Telefon uygulaması görseli konmaz.

## Kaldırılanlar ve düzeltilenler
- "< 25ms", "< %1 CPU", "Sıfır günlük", "%100 izleyicisiz", "Kurumsal" gibi doğrulanmamış iddialar çıkar.
- Tıklanmayan destek kartları çıkar, yerine SSS gelir.
- Bozuk `/auth` bağlantısı `/login` olur.
- 4320 piksellik sabit arka plan yerine CSS renk geçişleri ve yıldızlar kullanılır.

## Görseller
`microsoft/fluentui-emoji` deposundan 9 PNG, toplam yaklaşık 256 KB, `public/landing/` altına, MIT lisans metniyle birlikte:
headphone, video_game, studio_microphone, speech_balloon, desktop_computer, hourglass_not_done, locked, rocket, sparkles (`*_3d.png`).
Küçük süs ögesi olarak kullanılır (en fazla yaklaşık 128 px).

## Kısıtlar
- React + Tailwind; yeni paket eklenmez. Metinler Türkçe. Voys moru (`#8B51FF`) korunur.
- Hareketler `prefers-reduced-motion` ayarına uyar.
- Doğrulama: `npm run build`, `npm run lint`, yerelde masaüstü ve telefon genişliğinde görsel kontrol.
- Commit ve deploy yalnızca sen isteyince.

## Bana bırakılanlar
Başlık ve açıklama metinleri, boşluklar, renk tonları, dosyanın alt bileşenlere bölünmesi.
