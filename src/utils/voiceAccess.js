// Gelen sesli bağlantı yalnızca özel oda kanalının presence listesinde görünen
// peer'dan kabul edilir: o kanala yalnızca odaya yetkili olanlar girebilir.
export function isPeerInPresence(presenceState, peerId, roomName) {
  if (!presenceState || !peerId || !Object.hasOwn(presenceState, peerId)) return false;
  return (presenceState[peerId] || []).some((entry) => entry?.room === roomName);
}

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Presence listesi aramadan sonra gelebildiği için koşul kısa süre beklenir.
export async function waitUntil(predicate, { timeoutMs = 5000, intervalMs = 200, sleep = defaultSleep } = {}) {
  for (let waited = 0; ; waited += intervalMs) {
    if (predicate()) return true;
    if (waited >= timeoutMs) return false;
    await sleep(intervalMs);
  }
}
