// Tanıtım sayfası için kodla çizilmiş sade Voys ekranları. Adlar ve mesajlar
// uydurmadır. Not: index.css açık temada bazı koyu renk sınıflarını ezer;
// burada o renkler (#101214, #121216, #141418, #16171b) kullanılmaz.
import React from 'react';
import { Hash, Volume2, Mic, MicOff, Headphones, MonitorUp, Timer, Send, PhoneOff } from 'lucide-react';

const PEOPLE = {
  Deniz: 'bg-[#8B51FF]',
  Ece: 'bg-[#ec4899]',
  Mert: 'bg-[#3b82f6]',
  Selin: 'bg-[#10b981]',
};

const Avatar = ({ name, speaking = false, size = 'h-7 w-7 text-[11px]' }) => (
  <span
    className={`${size} ${PEOPLE[name]} shrink-0 rounded-full flex items-center justify-center font-bold text-white ${
      speaking ? 'ring-2 ring-[#4ade80] ring-offset-2 ring-offset-[#15122b]' : ''
    }`}
  >
    {name[0]}
  </span>
);

const Frame = ({ title, children, className = '' }) => (
  <div
    aria-hidden="true"
    className={`w-full overflow-hidden rounded-2xl border border-white/10 bg-[#15122b] text-left shadow-[0_30px_80px_rgba(5,2,20,0.6)] ${className}`}
  >
    <div className="flex items-center gap-1.5 border-b border-white/[0.07] bg-[#1d1938] px-4 py-2.5">
      <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
      <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
      <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
      <span className="ml-2 truncate text-xs font-semibold text-white/60">{title}</span>
    </div>
    {children}
  </div>
);

const Message = ({ name, time, children }) => (
  <div className="flex gap-2.5">
    <Avatar name={name} />
    <div className="min-w-0">
      <p className="text-xs font-semibold text-white">
        {name} <span className="ml-1 font-normal text-white/40">{time}</span>
      </p>
      <div className="mt-0.5 text-xs leading-relaxed text-white/75">{children}</div>
    </div>
  </div>
);

const Composer = ({ placeholder }) => (
  <div className="flex items-center justify-between rounded-xl bg-white/[0.06] px-3 py-2 text-xs text-white/40">
    <span className="truncate">{placeholder}</span>
    <Send size={14} />
  </div>
);

const ChannelRow = ({ icon: Icon, label, active = false }) => (
  <div
    className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs ${
      active ? 'bg-white/10 font-semibold text-white' : 'text-white/50'
    }`}
  >
    <Icon size={13} className="shrink-0" />
    <span className="truncate">{label}</span>
  </div>
);

export const AppWindowMockup = () => (
  <Frame title="Voys">
    <div className="flex h-[300px] sm:h-[380px]">
      <div className="hidden w-48 shrink-0 flex-col gap-1 border-r border-white/[0.07] bg-[#191533] p-3 sm:flex">
        <p className="mb-1 px-2 text-[11px] font-bold text-white/40">Hafta sonu ekibi</p>
        <ChannelRow icon={Hash} label="genel" active />
        <ChannelRow icon={Hash} label="oyun-planı" />
        <ChannelRow icon={Volume2} label="Sesli oda" />
        {['Deniz', 'Ece', 'Mert'].map((name) => (
          <div key={name} className="flex items-center gap-2 py-1 pl-7 text-xs text-white/70">
            <Avatar name={name} speaking={name === 'Ece'} size="h-5 w-5 text-[9px]" />
            {name}
          </div>
        ))}
        <div className="mt-auto flex items-center justify-between rounded-lg bg-white/[0.06] px-2 py-2 text-white/60">
          <Avatar name="Selin" size="h-6 w-6 text-[10px]" />
          <Mic size={14} />
          <Headphones size={14} />
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col justify-between gap-3 p-4">
        <div className="space-y-4 overflow-hidden">
          <Message name="Deniz" time="21.02">Akşam kimler müsait?</Message>
          <Message name="Ece" time="21.03">Ben varım, sesli odadayız 🎧</Message>
          <Message name="Mert" time="21.05">
            Yeni haritayı açtım, ekranı paylaşıyorum.
            <div className="mt-2 flex h-24 max-w-[240px] items-center justify-center rounded-lg bg-gradient-to-br from-[#4c1d95] to-[#1e3a8a]">
              <MonitorUp size={28} className="text-white/80" />
            </div>
          </Message>
          <Message name="Selin" time="21.06">Geliyorum, bekleyin!</Message>
        </div>
        <Composer placeholder="#genel kanalına mesaj yaz" />
      </div>
    </div>
  </Frame>
);

export const VoiceMockup = () => (
  <Frame title="Sesli oda">
    <div className="grid grid-cols-2 gap-3 p-4">
      {['Deniz', 'Ece', 'Mert', 'Selin'].map((name) => (
        <div key={name} className="relative flex h-24 items-center justify-center rounded-xl bg-white/[0.05] sm:h-28">
          <Avatar name={name} speaking={name === 'Deniz'} size="h-12 w-12 text-lg" />
          <span className="absolute bottom-2 left-2 flex items-center gap-1 text-[11px] text-white/70">
            {name === 'Mert' && <MicOff size={11} className="text-[#f87171]" />}
            {name}
          </span>
        </div>
      ))}
    </div>
    <div className="flex items-center justify-center gap-3 pb-4">
      {[Mic, Headphones, MonitorUp].map((Icon, index) => (
        <span key={index} className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white">
          <Icon size={17} />
        </span>
      ))}
      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#ef4444] text-white">
        <PhoneOff size={17} />
      </span>
    </div>
  </Frame>
);

export const ScreenShareMockup = () => (
  <Frame title="Mert ekranını paylaşıyor">
    <div className="p-4">
      <div className="relative h-48 overflow-hidden rounded-xl bg-gradient-to-b from-[#312e81] via-[#6d28d9] to-[#db2777] sm:h-56">
        <div className="absolute left-1/2 top-8 h-16 w-16 -translate-x-1/2 rounded-full bg-[#fde68a]" />
        <div className="absolute -bottom-10 -left-8 h-32 w-2/3 rotate-6 rounded-[50%] bg-[#1e1b4b]" />
        <div className="absolute -bottom-12 -right-10 h-36 w-3/4 -rotate-6 rounded-[50%] bg-[#0f0a2a]" />
        <span className="absolute left-3 top-3 rounded-md bg-[#ef4444] px-2 py-0.5 text-[10px] font-bold text-white">CANLI</span>
        <span className="absolute right-3 top-3 rounded-md bg-black/50 px-2 py-0.5 text-[10px] font-semibold text-white">1080p · 60 FPS</span>
      </div>
      <div className="mt-3 flex items-center gap-2">
        {['Deniz', 'Ece', 'Selin'].map((name) => (
          <Avatar key={name} name={name} />
        ))}
        <span className="text-xs text-white/50">3 kişi izliyor</span>
      </div>
    </div>
  </Frame>
);

export const ChatMockup = () => (
  <Frame title="Ece">
    <div className="space-y-4 p-4">
      <Message name="Ece" time="18.40">Dünkü maçın klibini gördün mü?</Message>
      <Message name="Deniz" time="18.41">Gördüm, son saniye efsaneydi 😂</Message>
      <Message name="Ece" time="18.41">
        <div className="flex h-24 w-40 items-center justify-center rounded-lg bg-gradient-to-br from-[#db2777] to-[#7c3aed] text-lg font-black text-white">GIF</div>
      </Message>
      <Message name="Deniz" time="18.42">Akşam rövanş, sesli odada buluşalım.</Message>
      <Composer placeholder="Ece’ye mesaj yaz" />
    </div>
  </Frame>
);

export const RetentionMockup = () => (
  <Frame title="Süreli mesajlar">
    <div className="space-y-4 p-4">
      <div className="grid grid-cols-4 gap-2 text-center text-[11px] font-semibold">
        {['24 saat', '7 gün', '30 gün', 'Kapalı'].map((label) => (
          <span
            key={label}
            className={`rounded-lg px-1 py-2 ${label === '24 saat' ? 'bg-[#8B51FF] text-white' : 'bg-white/[0.06] text-white/60'}`}
          >
            {label}
          </span>
        ))}
      </div>
      <Message name="Mert" time="12.10">Buluşma adresi: sahildeki kafe, saat 8.</Message>
      <Message name="Selin" time="12.12">Tamamdır 👍</Message>
      <div className="flex items-center gap-2 rounded-xl border border-dashed border-white/15 px-3 py-2 text-xs text-white/55">
        <Timer size={14} className="shrink-0 text-[#c4b5fd]" />
        Bu mesajlar 24 saat sonra silinecek.
      </div>
    </div>
  </Frame>
);

export const FloatingIcon = ({ src, className = '' }) => (
  <img
    src={src}
    alt=""
    loading="lazy"
    draggable="false"
    className={`pointer-events-none absolute select-none motion-safe:animate-[voys-float_6s_ease-in-out_infinite] ${className}`}
  />
);
