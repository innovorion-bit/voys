// ICE (STUN/TURN) server configuration for the voice mesh.
//
// Voice between two users falls back to a TURN relay when a direct P2P path is
// impossible (CGNAT, mobile data, corporate NAT). The public "openrelayproject"
// TURN that used to be hard-coded is unreachable from many networks, which made
// audio flow to some peers but not others. Configure a working TURN via env:
//
//   VITE_ICE_SERVERS_URL   URL returning a JSON array of RTCIceServer objects
//                          (e.g. Metered: https://<app>.metered.live/api/v1/turn/credentials?apiKey=...)
//   VITE_TURN_URLS         comma separated TURN urls (static credentials)
//   VITE_TURN_USERNAME / VITE_TURN_CREDENTIAL
//
// With nothing configured the legacy default list is used unchanged.

export const DEFAULT_ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:openrelay.metered.ca:80' },
  { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
  { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' },
  { urls: 'turn:openrelay.metered.ca:443?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' },
];

const FETCH_TIMEOUT_MS = 4000;
const CACHE_TTL_MS = 20 * 60 * 1000;

/** Keeps only well-formed RTCIceServer entries. */
export function sanitizeIceServers(list) {
  if (!Array.isArray(list)) return [];
  return list.filter((s) => {
    if (!s || typeof s !== 'object') return false;
    const urls = Array.isArray(s.urls) ? s.urls : [s.urls];
    if (urls.length === 0 || !urls.every((u) => typeof u === 'string' && /^(stun|stuns|turn|turns):/i.test(u))) {
      return false;
    }
    const needsAuth = urls.some((u) => /^turns?:/i.test(u));
    return !needsAuth || (typeof s.username === 'string' && typeof s.credential === 'string');
  });
}

/** Builds TURN entries from VITE_TURN_URLS / VITE_TURN_USERNAME / VITE_TURN_CREDENTIAL. */
export function parseStaticTurnFromEnv(env = {}) {
  const urls = String(env.VITE_TURN_URLS || '')
    .split(',')
    .map((u) => u.trim())
    .filter(Boolean);
  if (urls.length === 0 || !env.VITE_TURN_USERNAME || !env.VITE_TURN_CREDENTIAL) return [];
  return sanitizeIceServers([
    { urls, username: env.VITE_TURN_USERNAME, credential: env.VITE_TURN_CREDENTIAL },
  ]);
}

/**
 * Configured servers go first (browsers try all candidates, so order only affects
 * priority); the legacy defaults stay as a last-resort fallback.
 */
export function mergeIceServers(configured = []) {
  const clean = sanitizeIceServers(configured);
  return clean.length > 0 ? [...clean, ...DEFAULT_ICE_SERVERS] : [...DEFAULT_ICE_SERVERS];
}

async function fetchIceServersFromUrl(url, fetchFn) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS) : null;
  try {
    const res = await fetchFn(url, controller ? { signal: controller.signal } : undefined);
    if (!res || !res.ok) return [];
    const json = await res.json();
    return sanitizeIceServers(Array.isArray(json) ? json : json?.iceServers);
  } catch {
    return [];
  } finally {
    if (timer) clearTimeout(timer);
  }
}

let cached = null; // { at, servers }

/** Resolves the ICE server list to hand to PeerJS. Never throws. */
export async function resolveIceServers(env = {}, fetchFn = typeof fetch === 'function' ? fetch : null) {
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.servers;

  let configured = parseStaticTurnFromEnv(env);
  const url = String(env.VITE_ICE_SERVERS_URL || '').trim();
  if (url && fetchFn) {
    const remote = await fetchIceServersFromUrl(url, fetchFn);
    if (remote.length > 0) configured = [...remote, ...configured];
  }

  const servers = mergeIceServers(configured);
  // Only cache when something custom was found, so a transient fetch failure is retried on next join.
  if (configured.length > 0) cached = { at: Date.now(), servers };
  return servers;
}

export function __resetIceServersCacheForTests() {
  cached = null;
}
