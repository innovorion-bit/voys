# Voys

Gerçek zamanlı sesli sohbet ve mesajlaşma platformu — web (Vercel) + Windows masaüstü (Tauri).

- Canlı: https://voys-omega.vercel.app
- Stack: React 19, Vite, Tailwind, Supabase, PeerJS (WebRTC), Tauri 2

## Kurulum

```
npm install
cp .env.example .env   # VITE_SUPABASE_URL ve VITE_SUPABASE_ANON_KEY doldur
npm run dev
```

Masaüstü: `npm run tauri:dev` / `npm run tauri:build`.

Geliştirici notları ve canlı ortam kuralları için [CLAUDE.md](CLAUDE.md).
