// Masaüstünde açılış ekranı küçük pencerede bir süre görünsün diye bekletilir;
// tarayıcıda ziyaretçi bekletilmez.
const DESKTOP_MIN_LOADING_MS = 3200;

export function getRemainingLoadingMs({ isDesktop, elapsedMs }) {
  if (!isDesktop) return 0;
  return Math.max(0, DESKTOP_MIN_LOADING_MS - elapsedMs);
}
