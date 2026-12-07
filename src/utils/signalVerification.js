// Açık kanaldan gelen yıkıcı sinyaller "emir" değil "ipucu" sayılır: uygulanmadan
// önce veritabanından doğrulanır. Doğrulanamayan sinyal yok sayılır.

// Eski sürümdeki gönderen sinyali silmeden önce yolladığı için bir kez daha bakılır.
const RETRY_MS = 1500;

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function createSignalVerifier({ db, sleep = defaultSleep, now = Date.now }) {
  // stillExists false dönerse sinyal gerçektir. Oturum yoksa RLS boş sonuç
  // döndüreceği için "silinmiş" sanılmasın diye baştan reddedilir.
  const confirmGone = async (stillExists) => {
    try {
      if (!(await db.hasSession())) return false;
      if (!(await stillExists())) return true;
      await sleep(RETRY_MS);
      return !(await stillExists());
    } catch {
      return false;
    }
  };

  return {
    async accountDeleted(payload) {
      if (!payload?.userId) return null;
      const gone = await confirmGone(() => db.profileExists(String(payload.userId)));
      return gone ? payload : null;
    },

    async deleteMessage(payload) {
      if (!payload?.messageId) return null;
      const gone = await confirmGone(() => db.messageExists(String(payload.messageId)));
      return gone ? payload : null;
    },

    async clearChat(payload) {
      // DM temizliği tek taraflıdır; karşı tarafa sinyalle uygulanmaz.
      if (!payload?.channelId || payload.isDm) return null;
      const raw = String(payload.channelId);
      const clean = raw.replace(/^text-/, '');
      const ids = [...new Set([raw, clean, `text-${clean}`])];
      const gone = await confirmGone(() => db.channelHasMessages(ids));
      // Gönderenin saatine güvenilmez: ileri tarih yeni mesajları gizlerdi.
      return gone ? { ...payload, timestamp: now() } : null;
    },
  };
}
