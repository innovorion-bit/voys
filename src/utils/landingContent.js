// Tanıtım sayfasının metin ve bağlantıları. Yalnızca uygulamada var olan
// özellikler yazılır (scripts/test_landing_content.mjs denetler).

export const DOWNLOAD_URL = '/Voys_1.0.0_x64-setup.exe';

const icon = (name) => `/landing/${name}_3d.png`;

export const NAV_LINKS = [
  { href: '#ozellikler', label: 'Özellikler' },
  { href: '#guvenlik', label: 'Güvenlik' },
  { href: '#sss', label: 'SSS' },
];

export const FEATURES = [
  {
    id: 'sesli-kanallar',
    mockup: 'voice',
    title: 'Odaya gir, konuşmaya başla',
    body: 'Arama başlatmana, kimseyi aramana gerek yok. Sesli kanala tek tıkla katıl, arkadaşların geldikçe sohbet büyüsün.',
    bullets: [
      'Yapay zeka destekli gürültü engelleme (RNNoise)',
      'Bas-konuş; masaüstünde oyun içindeyken de çalışan kısayol',
    ],
    icons: [icon('headphone'), icon('studio_microphone')],
  },
  {
    id: 'ekran-paylasimi',
    mockup: 'screen',
    title: 'Ekranını aç, birlikte izleyin',
    body: 'Oyununu, projeni ya da tüm masaüstünü grubunla paylaş. Aynı odadaymış gibi gösterip anlat.',
    bullets: ['1080p, 60 FPS’e kadar yayın', 'Kalite ve kare hızını sen seçersin'],
    icons: [icon('video_game'), icon('desktop_computer')],
  },
  {
    id: 'mesajlar',
    mockup: 'chat',
    title: 'Sohbet hiç dağılmasın',
    body: 'Birebir yaz ya da arkadaş grubunu kur. Yazışmalar ve sesli görüşmeler aynı yerde.',
    bullets: ['Direkt mesajlar ve gruplar', 'GIF, görsel ve bağlantı paylaşımı'],
    icons: [icon('speech_balloon'), icon('sparkles')],
  },
  {
    id: 'sureli-mesajlar',
    mockup: 'retention',
    title: 'İstediğin mesaj kalıcı olmasın',
    body: 'Mesajlar varsayılan olarak 24 saat sonra kalıcı olarak silinir. Süreyi uzatabilir ya da kapatabilirsin.',
    bullets: ['24 saat, 7 gün, 30 gün ya da kapalı', 'Gruplarda süreyi grup yöneticisi, direkt mesajda iki taraf da değiştirebilir'],
    icons: [icon('hourglass_not_done'), icon('sparkles')],
  },
];

export const SECURITY_POINTS = [
  {
    title: 'Şifreli ses ve görüntü',
    body: 'Ses ve ekran paylaşımı WebRTC üzerinden şifrelenerek taşınır.',
    icon: icon('locked'),
  },
  {
    title: 'Sınırlı erişim',
    body: 'Yazılı mesajlar sunucuda saklanır. Veritabanı kuralları erişimi sohbetin üyeleri ve Voys yöneticisiyle sınırlar.',
    icon: icon('desktop_computer'),
  },
  {
    title: 'Süreli mesajlar',
    body: 'Süresi dolan yazışmalar sunucudan kalıcı olarak silinir. Varsayılan süre 24 saattir.',
    icon: icon('hourglass_not_done'),
  },
];

export const FAQ = [
  {
    q: 'Voys’u nasıl kurarım?',
    a: '“Windows için İndir” düğmesine bas, inen kurulum dosyasını çalıştır ve hesabınla giriş yap.',
  },
  {
    q: 'Kurmadan kullanabilir miyim?',
    a: 'Evet. “Tarayıcıda Aç” ile giriş yapıp doğrudan kullanabilirsin.',
  },
  {
    q: 'Mikrofonumu nereden ayarlarım?',
    a: 'Uygulamada Ayarlar’ı açıp “Aygıt” sekmesinden mikrofonunu seç ve dene. Gürültü engelleme kendiliğinden çalışır.',
  },
  {
    q: 'Bas-konuş oyun oynarken çalışır mı?',
    a: 'Masaüstü uygulamasında kısayol, başka bir pencere öndeyken de çalışır. Tarayıcıda ise Voys sekmesinin odakta (aktif pencere) olması gerekir.',
  },
  {
    q: 'Süreli mesajlar nasıl çalışır?',
    a: 'Varsayılan süre 24 saattir; 7 gün, 30 gün ya da kapalı seçilebilir. Süresi dolan mesajlar kalıcı olarak silinir ve geri getirilemez. Paylaşılan görsel ve dosyalar, süre ayarından bağımsız olarak 48 saat sonra silinebilir.',
  },
];

export const FOOTER_COLUMNS = [
  {
    title: 'Ürün',
    links: [
      { label: 'Sesli kanallar', href: '#sesli-kanallar' },
      { label: 'Ekran paylaşımı', href: '#ekran-paylasimi' },
      { label: 'Mesajlar', href: '#mesajlar' },
      { label: 'Süreli mesajlar', href: '#sureli-mesajlar' },
    ],
  },
  {
    title: 'Başla',
    links: [
      { label: 'Windows (x64) indir', action: 'download' },
      { label: 'Giriş yap', to: '/login' },
      { label: 'Hesap oluştur', to: '/register' },
    ],
  },
  {
    title: 'Bilgi',
    links: [
      { label: 'Güvenlik', href: '#guvenlik' },
      { label: 'Sık sorulan sorular', href: '#sss' },
    ],
  },
];
