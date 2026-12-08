import React from 'react';
import { isTauriEnvironment } from '../utils/windowManager';

/**
 * Standard Voys application loading screen.
 * Displays a clean spinning indicator without inner dot.
 * In desktop Tauri, renders directly as a single rounded container so that the window's
 * native transparency seamlessly cuts the corners with zero square background artifacts.
 */
export const LoadingScreen = () => {
  const isTauri = isTauriEnvironment();

  if (isTauri) {
    return (
      <div
        data-tauri-drag-region
        className="flex items-center justify-center h-screen w-screen bg-[#0c0c0e] rounded-2xl border border-white/10 shadow-2xl select-none cursor-default overflow-hidden relative"
      >
        <div className="w-10 h-10 rounded-full border-2 border-white/10 border-t-[#8B51FF] animate-spin pointer-events-none" />
      </div>
    );
  }

  // Web: full-screen brand splash matching the landing page.
  return (
    <div
      role="status"
      aria-label="Yükleniyor"
      className="relative flex min-h-screen w-full cursor-default select-none flex-col items-center justify-center gap-7 overflow-hidden bg-gradient-to-b from-[#0b0820] via-[#2a1670] to-[#0b0820]"
    >
      <div aria-hidden="true" className="absolute left-1/2 top-1/2 h-72 w-72 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#8B51FF]/30 blur-[100px]" />
      <img src="/voys_weblogo.png" alt="" className="relative h-12 w-auto" />
      <div aria-hidden="true" className="relative flex gap-2">
        {['0ms', '150ms', '300ms'].map((delay) => (
          <span
            key={delay}
            style={{ animationDelay: delay }}
            className="h-2.5 w-2.5 rounded-full bg-[#c4a8ff] motion-safe:animate-bounce"
          />
        ))}
      </div>
    </div>
  );
};

export default LoadingScreen;
