import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Download, ArrowRight, CheckCircle2, Check, ChevronDown, Menu, X } from 'lucide-react';
import { useAuth } from '../context/useAuth';
import {
  DOWNLOAD_URL,
  NAV_LINKS,
  FEATURES,
  SECURITY_POINTS,
  FAQ,
  FOOTER_COLUMNS,
} from '../utils/landingContent';
import {
  AppWindowMockup,
  VoiceMockup,
  ScreenShareMockup,
  ChatMockup,
  RetentionMockup,
  FloatingIcon,
} from './landing/LandingMockups';

const MOCKUPS = {
  voice: VoiceMockup,
  screen: ScreenShareMockup,
  chat: ChatMockup,
  retention: RetentionMockup,
};

const DISPLAY = 'font-black uppercase tracking-tight text-white text-balance';

// Yıldız noktaları: tek bir küçük SVG yerine CSS ile döşenir.
const STARS = {
  backgroundImage:
    'radial-gradient(1.5px 1.5px at 20px 30px, rgba(255,255,255,.7), transparent), radial-gradient(1px 1px at 140px 90px, rgba(255,255,255,.5), transparent), radial-gradient(1.5px 1.5px at 230px 190px, rgba(216,180,254,.7), transparent), radial-gradient(1px 1px at 80px 220px, rgba(255,255,255,.4), transparent)',
  backgroundSize: '280px 260px',
};

const PrimaryButtons = ({ onDownload, onOpen }) => (
  <div className="flex w-full flex-col items-stretch justify-center gap-4 sm:w-auto sm:flex-row sm:items-center">
    <button
      type="button"
      onClick={onDownload}
      className="flex h-14 cursor-pointer items-center justify-center gap-2.5 rounded-2xl bg-white px-8 text-base font-bold text-[#1a1240] shadow-xl transition hover:-translate-y-0.5 hover:shadow-2xl"
    >
      <Download size={20} />
      Windows için İndir
    </button>
    <button
      type="button"
      onClick={onOpen}
      className="flex h-14 cursor-pointer items-center justify-center gap-2.5 rounded-2xl bg-[#8B51FF] px-8 text-base font-bold text-white shadow-xl shadow-[#8B51FF]/30 transition hover:-translate-y-0.5 hover:bg-[#7a3ef2]"
    >
      Tarayıcıda Aç
      <ArrowRight size={18} />
    </button>
  </div>
);

export const LandingPage = () => {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const [downloadSuccess, setDownloadSuccess] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const handleDownload = () => {
    setDownloadSuccess(true);
    setTimeout(() => setDownloadSuccess(false), 5000);
    const link = document.createElement('a');
    link.href = DOWNLOAD_URL;
    link.setAttribute('download', '');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const openApp = () => navigate(isAuthenticated ? '/channel/home' : '/login');

  const navItems = (className) => (
    <>
      {NAV_LINKS.map((item) => (
        <a key={item.href} href={item.href} onClick={() => setMenuOpen(false)} className={className}>
          {item.label}
        </a>
      ))}
      <button
        type="button"
        onClick={() => {
          setMenuOpen(false);
          handleDownload();
        }}
        className={`${className} cursor-pointer text-left`}
      >
        İndir
      </button>
    </>
  );

  return (
    <div className="relative w-full min-h-screen overflow-x-clip bg-[#0b0820] font-sans text-white antialiased selection:bg-[#8B51FF]/50">
      <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-[#0b0820]/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5">
          <Link to="/" title="Voys" className="shrink-0">
            <img src="/voys_weblogo.png" alt="Voys" className="h-7 w-auto" />
          </Link>
          <nav className="hidden items-center gap-8 md:flex">
            {navItems('text-sm font-semibold text-white/80 transition-colors hover:text-white')}
          </nav>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={openApp}
              className="cursor-pointer whitespace-nowrap rounded-full bg-white px-5 py-2 text-sm font-semibold text-[#1a1240] transition hover:bg-gray-200"
            >
              {isAuthenticated ? 'Uygulamaya Git' : 'Giriş Yap'}
            </button>
            <button
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              aria-label={menuOpen ? 'Menüyü kapat' : 'Menüyü aç'}
              aria-expanded={menuOpen}
              className="cursor-pointer rounded-lg p-2 text-white md:hidden"
            >
              {menuOpen ? <X size={22} /> : <Menu size={22} />}
            </button>
          </div>
        </div>
        {menuOpen && (
          <nav className="flex flex-col border-t border-white/[0.06] px-5 py-2 md:hidden">
            {navItems('py-3 text-sm font-semibold text-white/85')}
          </nav>
        )}
      </header>

      {downloadSuccess && (
        <div role="status" className="fixed bottom-4 left-4 right-4 z-50 flex items-center gap-3 rounded-2xl border border-[#8B51FF]/50 bg-[#1d1938] px-5 py-3.5 shadow-2xl sm:left-auto sm:max-w-sm">
          <CheckCircle2 size={20} className="shrink-0 text-[#a36eff]" />
          <div>
            <p className="text-sm font-semibold">Voys indiriliyor</p>
            <p className="text-xs text-white/60">İndirme bitince kurulum dosyasını çalıştır.</p>
          </div>
        </div>
      )}

      <main>
        {/* İlk ekran */}
        <section className="relative overflow-hidden bg-gradient-to-b from-[#0b0820] via-[#2a1670] to-[#0b0820]">
          <div aria-hidden="true" className="absolute inset-0 opacity-60" style={STARS} />
          <div aria-hidden="true" className="absolute left-1/2 top-1/3 h-[420px] w-[900px] -translate-x-1/2 rounded-full bg-[#8B51FF]/30 blur-[120px]" />
          <div className="relative mx-auto flex max-w-6xl flex-col items-center px-5 pb-20 pt-16 text-center sm:pt-24">
            <h1 className={`${DISPLAY} max-w-4xl text-4xl leading-[1.05] sm:text-6xl lg:text-7xl`}>
              Arkadaşlarınla konuşmanın en rahat yeri
            </h1>
            <p className="mt-6 max-w-2xl text-base leading-relaxed text-white/80 sm:text-lg">
              Sesli odalar, ekran paylaşımı ve grup sohbetleri tek yerde. Voys’u aç, ekibini topla, oyuna ya da
              muhabbete kaldığın yerden devam et.
            </p>
            <div className="mt-9 flex w-full justify-center">
              <PrimaryButtons onDownload={handleDownload} onOpen={openApp} />
            </div>
            <div className="relative mt-16 w-full max-w-4xl">
              <FloatingIcon src="/landing/headphone_3d.png" className="-left-6 -top-12 z-10 w-20 sm:-left-20 sm:w-32" />
              <FloatingIcon src="/landing/video_game_3d.png" className="-right-5 -top-10 z-10 w-20 sm:-right-20 sm:w-32" />
              <FloatingIcon src="/landing/rocket_3d.png" className="-bottom-10 -right-4 z-10 hidden w-24 sm:block lg:-right-16" />
              <FloatingIcon src="/landing/speech_balloon_3d.png" className="-bottom-8 -left-4 z-10 hidden w-24 sm:block lg:-left-16" />
              <AppWindowMockup />
            </div>
          </div>
        </section>

        {/* Özellik panelleri */}
        <section id="ozellikler" className="mx-auto max-w-6xl scroll-mt-20 space-y-8 px-5 py-20 sm:space-y-12">
          {FEATURES.map((feature, index) => {
            const Mockup = MOCKUPS[feature.mockup];
            const flipped = index % 2 === 1;
            return (
              <article
                key={feature.id}
                id={feature.id}
                className="grid scroll-mt-24 items-center gap-10 rounded-[2rem] border border-white/[0.08] bg-gradient-to-br from-[#241a5c] to-[#150f38] p-6 sm:p-10 lg:grid-cols-2 lg:gap-14 lg:p-14"
              >
                <div className={`relative ${flipped ? 'lg:order-2' : ''}`}>
                  <FloatingIcon src={feature.icons[0]} className="-left-4 -top-10 z-10 w-16 sm:-left-8 sm:w-24" />
                  <FloatingIcon src={feature.icons[1]} className="-bottom-6 -right-3 z-10 w-14 sm:-right-7 sm:w-20" />
                  <Mockup />
                </div>
                <div className={flipped ? 'lg:order-1' : ''}>
                  <h2 className={`${DISPLAY} text-3xl leading-tight sm:text-4xl`}>{feature.title}</h2>
                  <p className="mt-5 text-base leading-relaxed text-white/75">{feature.body}</p>
                  <ul className="mt-6 space-y-3">
                    {feature.bullets.map((bullet) => (
                      <li key={bullet} className="flex gap-3 text-sm text-white/90">
                        <Check size={18} className="shrink-0 text-[#a78bfa]" />
                        {bullet}
                      </li>
                    ))}
                  </ul>
                </div>
              </article>
            );
          })}
        </section>

        {/* Güvenlik */}
        <section id="guvenlik" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-20 text-center">
          <h2 className={`${DISPLAY} text-3xl sm:text-5xl`}>Güvenlik ve gizlilik</h2>
          <div className="mt-12 grid gap-6 md:grid-cols-3">
            {SECURITY_POINTS.map((point) => (
              <div key={point.title} className="rounded-3xl border border-white/[0.08] bg-white/[0.04] p-8">
                <img src={point.icon} alt="" loading="lazy" className="mx-auto h-24 w-24" />
                <h3 className="mt-5 text-lg font-bold">{point.title}</h3>
                <p className="mt-3 text-sm leading-relaxed text-white/70">{point.body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Sık sorulan sorular */}
        <section id="sss" className="mx-auto max-w-3xl scroll-mt-20 px-5 py-20">
          <h2 className={`${DISPLAY} text-center text-3xl sm:text-5xl`}>Sık sorulan sorular</h2>
          <div className="mt-10 space-y-3">
            {FAQ.map((item) => (
              <details key={item.q} className="group rounded-2xl border border-white/[0.08] bg-white/[0.04] open:bg-white/[0.07]">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-6 py-5 text-sm font-semibold sm:text-base [&::-webkit-details-marker]:hidden">
                  {item.q}
                  <ChevronDown size={18} className="shrink-0 transition-transform group-open:rotate-180" />
                </summary>
                <p className="px-6 pb-5 text-sm leading-relaxed text-white/70">{item.a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* Kapanış çağrısı */}
        <section className="relative overflow-hidden bg-gradient-to-b from-[#0b0820] to-[#3b1d8f] px-5 py-24 text-center">
          <div aria-hidden="true" className="absolute inset-0 opacity-60" style={STARS} />
          <div className="relative mx-auto flex max-w-3xl flex-col items-center">
            <h2 className={`${DISPLAY} text-3xl sm:text-5xl`}>Ekibin seni bekliyor</h2>
            <p className="mt-5 mb-9 text-base text-white/80">İndir ya da tarayıcıdan gir; sesli odada buluşun.</p>
            <PrimaryButtons onDownload={handleDownload} onOpen={openApp} />
          </div>
        </section>
      </main>

      <footer className="border-t border-white/10 bg-[#070516] px-5 py-14">
        <div className="mx-auto grid max-w-6xl gap-10 sm:grid-cols-2 lg:grid-cols-5">
          <div className="lg:col-span-2">
            <img src="/voys_weblogo.png" alt="Voys" className="h-8 w-auto" />
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-white/55">
              Arkadaşlar ve topluluklar için sesli sohbet ve mesajlaşma.
            </p>
          </div>
          {FOOTER_COLUMNS.map((column) => (
            <div key={column.title} className="flex flex-col items-start gap-3">
              <p className="text-sm font-bold text-[#a78bfa]">{column.title}</p>
              {column.links.map((link) => {
                const className = 'text-sm text-white/70 transition-colors hover:text-white';
                if (link.to) {
                  return <Link key={link.label} to={link.to} className={className}>{link.label}</Link>;
                }
                if (link.action === 'download') {
                  return (
                    <button key={link.label} type="button" onClick={handleDownload} className={`${className} cursor-pointer text-left`}>
                      {link.label}
                    </button>
                  );
                }
                return <a key={link.label} href={link.href} className={className}>{link.label}</a>;
              })}
            </div>
          ))}
        </div>
        <p className="mx-auto mt-12 max-w-6xl border-t border-white/[0.07] pt-6 text-xs text-white/40">© 2026 Voys</p>
      </footer>
    </div>
  );
};
