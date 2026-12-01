import { parseDmRoomPair } from './dmIsolation.js';
import {
  canonicalChannelId,
  isChannelMatch,
  isUuidLike,
  pickDisplayName,
} from './userDisplay.js';
import { ADMIN_USER_ID } from './userPurge.js';

const resolveId = (entity) => {
  if (!entity) return '';
  if (typeof entity === 'string') return entity.trim();
  if (typeof entity !== 'object') return '';
  const raw = entity.id || entity.user_id || entity.userId || '';
  return raw ? String(raw).trim() : '';
};

const buildUserDirectoryMap = (users = [], presences = {}) => {
  const byId = new Map();

  const upsert = (raw) => {
    const uid = resolveId(raw);
    if (!uid) return;
    const key = uid.toLowerCase();
    const existing = byId.get(key) || {};
    const name = pickDisplayName(
      [
        raw.display_name,
        raw.name,
        raw.username,
        existing.display_name,
        existing.name,
        existing.username,
      ],
      null
    );
    const username =
      [raw.username, existing.username].find(
        (u) => typeof u === 'string' && u.trim() && !isUuidLike(u)
      ) || '';
    const avatar = raw.avatar_url || raw.avatar || existing.avatar_url || existing.avatar || '';

    byId.set(key, {
      ...existing,
      ...raw,
      id: existing.id || uid,
      display_name: name || existing.display_name || username || 'Kullanıcı',
      name: name || existing.name || username || 'Kullanıcı',
      username,
      avatar,
      avatar_url: avatar,
    });
  };

  (users || []).forEach(upsert);
  Object.values(presences || {}).forEach(upsert);

  return byId;
};

const buildGroupLookup = (groups = []) => {
  const byCanon = new Map();
  (groups || []).forEach((g) => {
    if (!g?.id) return;
    const rawId = String(g.id);
    const canon = canonicalChannelId(rawId) || rawId;
    byCanon.set(rawId.toLowerCase(), g);
    byCanon.set(canon.toLowerCase(), g);
  });
  return byCanon;
};

/**
 * Resolves a human-readable voice session label for either a personal DM call
 * (`dm-<a>--<b>`) or a group voice chat (`text-...` / channelId).
 */
export function resolveVoiceSessionTitle(
  channelId,
  { users = [], presences = {}, groups = [], members = [], currentUserId = null } = {}
) {
  const chanStr = channelId ? String(channelId) : '';
  if (!chanStr) return 'Sesli Sohbet';

  const userById = buildUserDirectoryMap(users, presences);
  const groupByCanon = buildGroupLookup(groups);

  if (chanStr.startsWith('dm-')) {
    const pair = parseDmRoomPair(chanStr);
    const memberById = new Map();
    (members || []).forEach((m) => {
      const mid = resolveId(m);
      if (mid) memberById.set(mid.toLowerCase(), m);
    });

    const resolveNameForId = (uid) => {
      if (!uid) return null;
      const key = String(uid).toLowerCase();
      const dir = userById.get(key);
      const mem = memberById.get(key);
      return pickDisplayName(
        [
          dir?.display_name,
          dir?.name,
          dir?.username,
          mem?.display_name,
          mem?.name,
          mem?.username,
        ],
        'Kullanıcı'
      );
    };

    if (pair) {
      const selfLower = currentUserId ? String(currentUserId).toLowerCase() : '';
      // If a participant views their own DM bar, show partner first if self is in pair;
      // for admin/3rd-party monitor show "User A ↔ User B".
      const firstName = resolveNameForId(pair[0]);
      const secondName = resolveNameForId(pair[1]);
      if (selfLower && (pair[0].toLowerCase() === selfLower || pair[1].toLowerCase() === selfLower)) {
        const partnerId = pair[0].toLowerCase() === selfLower ? pair[1] : pair[0];
        return resolveNameForId(partnerId) || `${firstName} ↔ ${secondName}`;
      }
      return `${firstName} ↔ ${secondName}`;
    }

    const names = (members || [])
      .map((m) => pickDisplayName([m.display_name, m.name, m.username], null))
      .filter(Boolean);
    if (names.length >= 2) return `${names[0]} ↔ ${names[1]}`;
    if (names.length === 1) return names[0];
    return 'Kişisel Sesli Sohbet';
  }

  const canon = canonicalChannelId(chanStr) || chanStr;
  const matchedGroup =
    groupByCanon.get(chanStr.toLowerCase()) ||
    groupByCanon.get(canon.toLowerCase()) ||
    null;

  if (matchedGroup?.name) {
    return matchedGroup.name;
  }

  return chanStr.replace(/^(text-|voice-)/i, '') || 'Grup Sesli Sohbeti';
}

/**
 * Deduplicates and enriches all active voice chat sessions (both personal DM calls
 * and group voice calls) for real-time display and joining in AdminMonitorTab.
 */
export function buildAdminVoiceSessions({
  effectiveChannelCalls = {},
  presences = {},
  users = [],
  groups = [],
  voiceMembers = [],
  activeCallChannelId = null,
  isVoiceConnected = false,
  currentUserId = null,
} = {}) {
  const userById = buildUserDirectoryMap(users, presences);
  const groupByCanon = buildGroupLookup(groups);
  const sessionsByCanon = new Map();

  const getVoiceMemberMatch = (uid, peerId) => {
    const uidLower = uid ? String(uid).toLowerCase() : '';
    const peerLower = peerId ? String(peerId).toLowerCase() : '';
    return (voiceMembers || []).find((vm) => {
      if (!vm) return false;
      const vmId = resolveId(vm).toLowerCase();
      const vmPeer = vm.peerId ? String(vm.peerId).toLowerCase() : '';
      return (uidLower && vmId === uidLower) || (peerLower && vmPeer && vmPeer === peerLower);
    });
  };

  Object.values(effectiveChannelCalls || {}).forEach((call) => {
    if (!call || !call.active || !call.channelId) return;
    const rawChanId = String(call.channelId);
    const canon = String(call.canonicalChannelId || canonicalChannelId(rawChanId) || rawChanId);
    const dedupeKey = canon.toLowerCase();

    const existing = sessionsByCanon.get(dedupeKey);
    if (existing && !rawChanId.startsWith('dm-') && existing.channelId.startsWith('text-')) {
      return;
    }

    const isDm = rawChanId.startsWith('dm-');
    const dmPair = isDm ? parseDmRoomPair(rawChanId) : null;
    const matchedGroup = !isDm
      ? (groupByCanon.get(rawChanId.toLowerCase()) || groupByCanon.get(dedupeKey) || null)
      : null;

    const isSelfConnectedHere = Boolean(
      isVoiceConnected && activeCallChannelId && isChannelMatch(activeCallChannelId, rawChanId)
    );

    const participantMap = new Map();
    const rawList = Array.isArray(call.members) ? call.members : [];
    const combinedRaw = isSelfConnectedHere ? [...rawList, ...(voiceMembers || [])] : rawList;

    combinedRaw.forEach((rawM) => {
      if (!rawM) return;
      const uid = resolveId(rawM) || (rawM.peerId ? `peer:${rawM.peerId}` : '');
      if (!uid) return;
      const uidLower = uid.toLowerCase();
      const dir = userById.get(uidLower) || {};
      const liveVm = isSelfConnectedHere ? getVoiceMemberMatch(uid, rawM.peerId) : null;
      const prev = participantMap.get(uidLower) || {};

      const mergedName = pickDisplayName(
        [
          dir.display_name,
          dir.name,
          liveVm?.name,
          rawM.display_name,
          rawM.name,
          prev.name,
          dir.username,
          rawM.username,
        ],
        'Katılımcı'
      );
      const mergedUsername =
        [dir.username, rawM.username, liveVm?.username, prev.username].find(
          (u) => typeof u === 'string' && u.trim() && !isUuidLike(u)
        ) || '';
      const mergedAvatar =
        dir.avatar_url ||
        dir.avatar ||
        liveVm?.avatar ||
        rawM.avatar_url ||
        rawM.avatar ||
        prev.avatar ||
        '';

      const isSpeaking = Boolean(liveVm ? liveVm.isSpeaking : (rawM.isSpeaking ?? prev.isSpeaking));
      const isDeafened = Boolean(liveVm ? liveVm.isDeafened : (rawM.isDeafened ?? prev.isDeafened));
      const isPtt = (liveVm?.inputMode || rawM.inputMode || prev.inputMode) === 'ptt';
      const isMuted = isPtt
        ? false
        : isSpeaking
          ? false
          : Boolean(liveVm ? liveVm.isMuted : (rawM.isMuted ?? prev.isMuted));

      participantMap.set(uidLower, {
        ...prev,
        ...dir,
        ...rawM,
        ...(liveVm || {}),
        id: dir.id || resolveId(rawM) || uid,
        name: mergedName,
        display_name: mergedName,
        username: mergedUsername,
        avatar: mergedAvatar,
        avatar_url: mergedAvatar,
        peerId: liveVm?.peerId || rawM.peerId || prev.peerId || null,
        isSpeaking,
        isMuted,
        isDeafened,
        isAdmin: uidLower === ADMIN_USER_ID.toLowerCase() || Boolean(dir.is_admin || rawM.isAdmin),
      });
    });

    const participants = Array.from(participantMap.values());
    if (participants.length === 0) return;

    const dmParticipants = dmPair
      ? dmPair.map((pid) => {
          const dir = userById.get(pid.toLowerCase()) || {};
          const part = participantMap.get(pid.toLowerCase()) || {};
          const name = pickDisplayName(
            [dir.display_name, dir.name, part.name, dir.username, part.username],
            'Kullanıcı'
          );
          return {
            id: pid,
            name,
            username: dir.username || part.username || '',
            avatar: dir.avatar_url || dir.avatar || part.avatar || '',
          };
        })
      : [];

    const title = isDm
      ? (dmParticipants.length === 2
          ? `${dmParticipants[0].name} ↔ ${dmParticipants[1].name}`
          : resolveVoiceSessionTitle(rawChanId, { users, presences, groups, members: participants }))
      : (matchedGroup?.name || resolveVoiceSessionTitle(rawChanId, { users, presences, groups, members: participants }));

    sessionsByCanon.set(dedupeKey, {
      channelId: rawChanId,
      canonicalId: canon,
      type: isDm ? 'dm' : 'group',
      title,
      group: matchedGroup,
      dmPair,
      dmParticipants,
      participants,
      participantCount: participants.length,
      isSelfConnected: isSelfConnectedHere,
      initiator: call.initiator || participants[0] || null,
      receivedAt: call.receivedAt || call.timestamp || Date.now(),
      isCurrentUserAdminInCall: Boolean(
        currentUserId &&
          participants.some((p) => String(p.id).toLowerCase() === String(currentUserId).toLowerCase())
      ),
    });
  });

  // Sort: currently connected first, then personal DM calls, then newest/largest
  return Array.from(sessionsByCanon.values()).sort((a, b) => {
    if (a.isSelfConnected !== b.isSelfConnected) return a.isSelfConnected ? -1 : 1;
    if (a.type !== b.type) return a.type === 'dm' ? -1 : 1;
    if (a.participantCount !== b.participantCount) return b.participantCount - a.participantCount;
    return a.title.localeCompare(b.title, 'tr', { sensitivity: 'base' });
  });
}

/**
 * Finds the active voice session (if any) a specific userId is currently participating in.
 */
export function findUserVoiceSession(userId, voiceSessions = []) {
  if (!userId || !Array.isArray(voiceSessions)) return null;
  const target = String(userId).toLowerCase().trim();
  if (!target) return null;
  return (
    voiceSessions.find((session) =>
      session.participants?.some((p) => String(p.id || '').toLowerCase().trim() === target)
    ) || null
  );
}
