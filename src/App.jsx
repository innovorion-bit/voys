import React, { useState, useEffect, useCallback, useMemo, useRef, lazy, Suspense } from 'react';
import { useNavigate, useLocation, Routes, Route, Navigate } from 'react-router-dom';
import { toast } from 'sonner';
import { WindowHeader } from './components/WindowHeader';
import { Sidebar } from './components/Sidebar';
import { ChatArea } from './components/ChatArea';
import { RemoteAudioPlayers } from './components/RemoteAudioPlayers';
import { ProtectedRoute, PublicRoute } from './components/ProtectedRoute';
import { LoadingScreen } from './components/LoadingScreen';

const CreateChannelModal = lazy(() =>
  import('./components/CreateChannelModal').then((m) => ({ default: m.CreateChannelModal }))
);
const AddFriendModal = lazy(() =>
  import('./components/AddFriendModal').then((m) => ({ default: m.AddFriendModal }))
);
const AddMemberModal = lazy(() =>
  import('./components/AddMemberModal').then((m) => ({ default: m.AddMemberModal }))
);
const SettingsModal = lazy(() =>
  import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal }))
);
const LogoutConfirmModal = lazy(() =>
  import('./components/LogoutConfirmModal').then((m) => ({ default: m.LogoutConfirmModal }))
);
const AuthPage = lazy(() =>
  import('./components/AuthPage').then((m) => ({ default: m.AuthPage }))
);
const LandingPage = lazy(() =>
  import('./components/LandingPage').then((m) => ({ default: m.LandingPage }))
);
import { useVoiceWebRTC } from './hooks/useVoiceWebRTC';
import { peerService } from './services/peerService';
import { useRealtimeChat } from './hooks/useRealtimeChat';
import { SettingsProvider } from './context/SettingsContext';
import { useSettings } from './context/useSettings';
import { AuthProvider } from './context/AuthContext';
import { useAuth } from './context/useAuth';
import { chatService } from './services/chatService';
import { dbService, getDmRoomId, isSupabaseConfigured, ADMIN_USER_ID, ADMIN_EMAIL, isAuthorizedAdminUser } from './lib/supabase';
import { parseDmRoomPair } from './utils/dmIsolation';
import { formatShortcutLabel } from './services/shortcutService';
import {
  pickDisplayName,
  getCachedUserProfile,
  isUuidLike,
  mergeChannelCallsWithPresences,
  computeMemberOnlineStatus,
  resolveMemberPresence,
  resolveChannelCall,
  isChannelMatch,
  canonicalChannelId,
  mergeVoiceAndCallMembers,
} from './utils/userDisplay';
import { MAX_VOLUME_PERCENT, clampVolumePercent } from './utils/remoteAudioGain';
import {
  buildLeaveCallTransition,
  buildJoinCallPayload,
  applyIncomingCallStatus,
} from './utils/voiceCallState';
import { normalizeUserId, removeCachedUserProfile } from './utils/userPurge';
import { setupWindowCloseHandler, isTauriEnvironment, resizeToMainWindow, trackWindowSize } from './utils/windowManager';
import { useMessageRetention } from './hooks/useMessageRetention';
import { filterExpiredMessages } from './utils/messageRetention';

const getUserChannelsCacheKey = (uid) => (uid ? `voys_user_channels_${uid}` : null);

function StanduppApp() {
  const navigate = useNavigate();
  const location = useLocation();

  // Authentication Context
  const { user, logout } = useAuth();

  // Settings & Profile Context
  const {
    profile,
    updateProfile,
    selectedAudioOutput,
    outputVolume,
    openSettings,
    closeSettings,
    isSettingsOpen,
    inputMode,
    pttKey,
    isPttActive,
  } = useSettings();

  // Ensure any cached or legacy game status is wiped clean
  useEffect(() => {
    if (profile?.game) {
      updateProfile({ game: '' });
    }
  }, [profile?.game, updateProfile]);

  // Ensure desktop Tauri window is properly sized to main chat interface (never stuck in tiny auth size)
  useEffect(() => {
    if (isTauriEnvironment()) {
      resizeToMainWindow(true);
      const cleanupTracker = trackWindowSize();

      // Guard against race conditions during WebView2 boot / session hydration
      const t1 = setTimeout(() => {
        if (typeof window !== 'undefined' && window.innerWidth < 650) {
          resizeToMainWindow(true);
        }
      }, 350);

      const t2 = setTimeout(() => {
        if (typeof window !== 'undefined' && window.innerWidth < 650) {
          resizeToMainWindow(true);
        }
      }, 1000);

      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
        cleanupTracker();
      };
    }
  }, []);

  const handleUpdateStatus = useCallback(async (newStatus) => {
    try {
      const labels = {
        online: 'Çevrimiçi',
        idle: 'Boşta',
        dnd: 'Rahatsız Etmeyin',
        invisible: 'Çevrimdışı',
        offline: 'Çevrimdışı',
      };
      const defaultLabels = ['Çevrimiçi', 'Boşta', 'Rahatsız Etmeyin', 'Görünmez', 'Çevrimdışı', 'P2P Bağlantısı', ''];
      const currentSub = (profile?.substatus || '').trim();
      const shouldUpdateSub = !currentSub || defaultLabels.includes(currentSub);

      await updateProfile({
        status: newStatus,
        isAway: newStatus === 'idle',
        ...(shouldUpdateSub ? { substatus: labels[newStatus] || 'Çevrimiçi' } : {}),
      });
      const toastLabels = {
        online: 'Çevrimiçi',
        idle: 'Boşta',
        dnd: 'Rahatsız Etmeyin',
        invisible: 'Görünmez (Çevrimdışı)',
        offline: 'Çevrimdışı',
      };
      toast.success(`Durum güncellendi: ${toastLabels[newStatus] || labels[newStatus] || newStatus}`);
    } catch (err) {
      console.warn('Status update error:', err);
    }
  }, [updateProfile, profile?.substatus]);

  // Merged authenticated user profile
  const activeUserProfile = useMemo(() => {
    if (!user) return profile;
    const rawUsername = user.username || user.user_metadata?.username || profile.username || (user.email ? user.email.split('@')[0] : 'user');
    const rawDisplayName = user.display_name || user.user_metadata?.display_name || profile.name || rawUsername;

    // Strictly own avatar from user profile; prioritize newest avatar from profile, then user
    const resolvedAvatar = (user.id === profile.id)
      ? (profile.avatar_url || profile.avatar || user.avatar_url || user.avatar || '')
      : (user.avatar_url || user.avatar || profile.avatar_url || profile.avatar || '');

    return {
      ...profile,
      id: user.id,
      name: rawDisplayName,
      display_name: rawDisplayName,
      username: rawUsername,
      avatar: resolvedAvatar || '',
      avatar_url: resolvedAvatar || '',
      email: user.email,
      app_metadata: user.app_metadata || null,
      isAdmin: isAuthorizedAdminUser(user),
    };
  }, [profile, user]);

  // Determine if on Direct Messages (DM) route: /dm/:userId or /channel/:channelId
  const isDm = location.pathname.startsWith('/dm/');
  const pathParts = useMemo(() => location.pathname.split('/'), [location.pathname]);
  const activeDmUserId = isDm ? pathParts[2] : null;

  // Channels state with database fetch & per-user localStorage cache (only channels the user belongs to)
  const [textChannels, setTextChannels] = useState(() => {
    try {
      const cacheKey = getUserChannelsCacheKey(user?.id);
      if (!cacheKey) return [];
      const saved = localStorage.getItem(cacheKey);
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed)
        ? parsed.filter((c) => c && c.id !== 'home' && c.id !== 'voice-sesli-sohbet' && !c.is_home)
        : [];
    } catch {
      return [];
    }
  });

  const [isChannelsLoading, setIsChannelsLoading] = useState(true);

  // Resiliently match active channel from textChannels
  const matchedChannel = useMemo(() => {
    if (isDm || !pathParts[2] || pathParts[2] === 'home') return null;
    const target = pathParts[2];
    const cleanTarget = String(target).toLowerCase().trim();
    const strippedTarget = cleanTarget.replace(/^(text-|voice-)/, '');

    return (
      textChannels.find((c) => {
        if (!c) return false;
        const cleanId = String(c.id || '').toLowerCase().trim();
        const strippedId = cleanId.replace(/^(text-|voice-)/, '');
        const cleanName = String(c.name || '').toLowerCase().trim();

        return (
          cleanId === cleanTarget ||
          strippedId === strippedTarget ||
          cleanId === `text-${strippedTarget}` ||
          `text-${cleanId}` === cleanTarget ||
          cleanName === cleanTarget ||
          cleanName === strippedTarget
        );
      }) || null
    );
  }, [isDm, pathParts, textChannels]);

  const activeChannel = useMemo(() => {
    if (isDm && activeDmUserId) {
      if (!activeUserProfile?.id || activeUserProfile.id === 'you') return null;
      return getDmRoomId(activeUserProfile.id, activeDmUserId);
    }
    if (pathParts[1] === 'channel' && pathParts[2] && pathParts[2] !== 'home') {
      return matchedChannel ? matchedChannel.id : null;
    }
    return null;
  }, [isDm, activeDmUserId, activeUserProfile?.id, pathParts, matchedChannel]);

  const activeChannelRef = useRef(activeChannel);
  useEffect(() => {
    activeChannelRef.current = activeChannel;
  }, [activeChannel]);

  const activeDmUserIdRef = useRef(activeDmUserId);
  useEffect(() => {
    activeDmUserIdRef.current = activeDmUserId;
  }, [activeDmUserId]);

  // Real-time Presences Map (userId -> presenceData)
  const [presences, setPresences] = useState({});

  // Listen to realtime presence updates via Socket.IO & BroadcastChannel
  useEffect(() => {
    let unlistenClose = null;
    setupWindowCloseHandler().then((fn) => {
      unlistenClose = fn;
    });

    const handlePresence = (data) => {
      if (!data) return;
      const key = data.userId || data.id;
      if (!key) return;
      const now = Date.now();
      const keyStr = String(key);
      const keyLower = keyStr.toLowerCase();
      const isOnline = data.status !== 'offline' && data.status !== 'invisible' && data.isOnline !== false;

      setPresences((prev) => {
        const prevEntry = prev[keyStr] || prev[keyLower] || {};
        const entry = {
          ...prevEntry,
          ...data,
          status: isOnline ? (data.status || 'online') : 'offline',
          isOnline,
          voiceChannelId: isOnline ? data.voiceChannelId : null,
          game: isOnline ? (data.game || null) : null,
          substatus: isOnline ? (data.substatus || '') : '',
          timestamp: data.timestamp || now,
          receivedAt: now,
        };
        const next = { ...prev, [keyStr]: entry };
        if (keyLower !== keyStr) {
          next[keyLower] = entry;
        }
        return next;
      });
    };

    const handleAllPresences = (list) => {
      if (!Array.isArray(list)) return;
      const now = Date.now();
      const activeIds = new Set();

      list.forEach((item) => {
        const key = item.userId || item.id;
        if (key) {
          activeIds.add(String(key).toLowerCase());
        }
      });

      const selfId = activeUserProfile?.id ? String(activeUserProfile.id).toLowerCase() : null;
      if (selfId && selfId !== 'you') {
        activeIds.add(selfId);
      }

      setPresences((prev) => {
        const next = {};

        // 1. First, populate all active presences from authoritative list
        list.forEach((item) => {
          const key = item.userId || item.id;
          if (key) {
            const keyStr = String(key);
            const keyLower = keyStr.toLowerCase();
            const prevEntry = prev[keyStr] || prev[keyLower] || {};
            const isOnline = item.status !== 'offline' && item.status !== 'invisible' && item.isOnline !== false;
            const entry = {
              ...prevEntry,
              ...item,
              status: isOnline ? (item.status || 'online') : 'offline',
              isOnline,
              voiceChannelId: isOnline ? item.voiceChannelId : null,
              game: isOnline ? (item.game || null) : null,
              substatus: isOnline ? (item.substatus || '') : '',
              timestamp: item.timestamp || now,
              receivedAt: now,
            };
            next[keyStr] = entry;
            if (keyLower !== keyStr) {
              next[keyLower] = entry;
            }
          }
        });

        // 2. Reconcile previous entries: mark departed users as offline ONLY after grace period
        Object.entries(prev).forEach(([key, oldEntry]) => {
          if (!oldEntry || typeof oldEntry !== 'object') return;
          const keyLower = String(key).toLowerCase();
          const targetId = String(oldEntry.userId || oldEntry.id || key).toLowerCase();

          if (activeIds.has(targetId) || activeIds.has(keyLower)) {
            return;
          }

          // If this user was updated recently (within 45s), do not mark offline on partial list syncs
          const lastSeen = oldEntry.receivedAt || oldEntry.timestamp || 0;
          const isRecentlyActive = lastSeen > 0 && now - lastSeen < 45000;

          if (!isRecentlyActive) {
            next[key] = {
              ...oldEntry,
              status: 'offline',
              isOnline: false,
              voiceChannelId: null,
              game: null,
              substatus: '',
              receivedAt: now,
            };
          } else if (!next[key]) {
            next[key] = oldEntry;
          }
        });

        return next;
      });
    };

    chatService.setupPresenceBroadcastChannel?.();
    chatService.on('presence', handlePresence);
    chatService.on('all_presences', handleAllPresences);
    chatService.requestPresences?.();

    return () => {
      chatService.off('presence', handlePresence);
      chatService.off('all_presences', handleAllPresences);
      if (typeof unlistenClose === 'function') unlistenClose();
    };
  }, [activeUserProfile?.id]);

  // Periodic presence heartbeat so other clients know we are active and in which voice channel
  useEffect(() => {
    if (!activeUserProfile?.id || activeUserProfile.id === 'you') return;

    const sendHeartbeat = () => {
      const snap = voiceCallSnapshotRef.current;
      const voiceChan = (snap?.isConnected && snap?.activeCallChannelId) ? String(snap.activeCallChannelId) : null;
      chatService.updatePresence({
        ...activeUserProfile,
        voiceChannelId: voiceChan,
      });
    };

    sendHeartbeat();
    const interval = setInterval(sendHeartbeat, 15000);

    const handleFocus = () => {
      sendHeartbeat();
      chatService.requestPresences?.();
      chatService.requestCallStatus?.(activeChannelRef.current);
    };
    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        handleFocus();
      }
    };
    window.addEventListener('focus', handleFocus);
    window.addEventListener('online', handleFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('online', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [activeUserProfile]);

  // Stale presence sweeper: mark inactive users offline while strictly protecting active voice participants
  useEffect(() => {
    const sweepInterval = setInterval(() => {
      const now = Date.now();
      const STALE_THRESHOLD = 150000; // 2.5 minutes grace to accommodate browser background throttling
      const selfId = activeUserProfile?.id ? String(activeUserProfile.id).toLowerCase() : null;

      setPresences((prev) => {
        let changed = false;
        const next = { ...prev };
        const snap = voiceCallSnapshotRef.current;

        Object.entries(prev).forEach(([key, entry]) => {
          if (!entry || !entry.isOnline) return;
          const entryId = String(entry.userId || entry.id || key).toLowerCase();
          if (selfId && (entryId === selfId || key.toLowerCase() === selfId)) return;

          const lastSeen = entry.receivedAt || entry.timestamp || 0;
          if (lastSeen > 0 && now - lastSeen > STALE_THRESHOLD) {
            next[key] = {
              ...entry,
              status: 'offline',
              isOnline: false,
              voiceChannelId: null,
              game: null,
              substatus: '',
            };
            changed = true;
          }
        });

        return changed ? next : prev;
      });
    }, 20000);

    return () => clearInterval(sweepInterval);
  }, [activeUserProfile?.id]);

  // Friendships state: accepted friends, incoming requests, outgoing requests
  const [friendshipsData, setFriendshipsData] = useState({
    friends: [],
    incoming: [],
    outgoing: [],
  });

  // Active Channel Members state with instant localStorage cache pre-hydration
  const [channelMembers, setChannelMembers] = useState(() => {
    try {
      if (typeof window !== 'undefined' && window.location.pathname) {
        const parts = window.location.pathname.split('/').filter(Boolean);
        if (parts[0] === 'channel' && parts[1] && parts[1] !== 'home') {
          const raw = localStorage.getItem(`voys_channel_members_${parts[1]}`);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed) && parsed.length > 0) return parsed;
          }
        }
      }
    } catch {}
    return [];
  });

  // Friend & Member Modal Open States
  const [isAddFriendModalOpen, setIsAddFriendModalOpen] = useState(false);
  const [isAddMemberModalOpen, setIsAddMemberModalOpen] = useState(false);
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);

  const currentUserId = activeUserProfile?.id;

  // Load friendships callback for modals
  const loadFriendships = useCallback(async () => {
    if (!currentUserId) return;
    try {
      const data = await dbService.fetchFriendships(currentUserId);
      if (data && Array.isArray(data.friends)) {
        setFriendshipsData(data);
      }
    } catch (err) {
      console.warn('Friendships fetch warning:', err);
    }
  }, [currentUserId]);

  useEffect(() => {
    let cancelled = false;
    let retryTimer = null;

    const fetchAsync = async (isRetry = false) => {
      if (!currentUserId || currentUserId === 'you') return;
      try {
        const data = await dbService.fetchFriendships(currentUserId);
        if (!cancelled && data && Array.isArray(data.friends)) {
          setFriendshipsData(data);
        }
      } catch (err) {
        console.warn('Friendships fetch warning:', err);
        if (!isRetry && !cancelled) {
          retryTimer = setTimeout(() => {
            if (!cancelled) fetchAsync(true);
          }, 2500);
        }
      }
    };

    fetchAsync();

    const unsubRecovered = dbService.onRealtimeRecovered?.(() => {
      if (!cancelled) fetchAsync();
    });

    const unsubFriendships = dbService.subscribeToTable('friendships', () => {
      fetchAsync();
    });
    const unsubProfiles = dbService.subscribeToTable('profiles', (payload) => {
      fetchAsync();
      const updatedUser = payload?.new;
      if (updatedUser && updatedUser.id) {
        const uidStr = String(updatedUser.id);
        const uidLower = uidStr.toLowerCase();
        const isOnline = updatedUser.status !== 'offline' && updatedUser.status !== 'invisible';
        setPresences((prev) => {
          const prevEntry = prev[uidStr] || prev[uidLower] || {};
          const entry = {
            ...prevEntry,
            userId: uidStr,
            id: uidStr,
            status: isOnline ? (updatedUser.status || 'online') : 'offline',
            isOnline,
            substatus: isOnline ? (updatedUser.substatus || '') : '',
            game: isOnline ? (updatedUser.game || null) : null,
            name: updatedUser.display_name || updatedUser.username || prevEntry.name,
            avatar: updatedUser.avatar_url || prevEntry.avatar,
            timestamp: Date.now(),
            receivedAt: Date.now(),
          };
          const next = { ...prev, [uidStr]: entry };
          if (uidLower !== uidStr) next[uidLower] = entry;
          return next;
        });
      }
    });
    const unsubDms = dbService.subscribeToTable('direct_messages', (payload) => {
      if (
        payload?.new?.room_id === 'dm-friendship-requests' ||
        payload?.old?.room_id === 'dm-friendship-requests'
      ) {
        fetchAsync();
      }
    });

    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
      unsubRecovered?.();
      unsubFriendships?.();
      unsubProfiles?.();
      unsubDms?.();
    };
  }, [currentUserId, navigate]);

  // Load Channel Members callback for modals
  const loadChannelMembers = useCallback(async () => {
    if (!activeChannel || isDm) {
      setChannelMembers([]);
      return;
    }
    try {
      const members = await dbService.fetchChannelMembers(activeChannel);
      if (Array.isArray(members)) {
        setChannelMembers(members);
      }
    } catch (err) {
      console.warn('Channel members fetch warning:', err);
    }
  }, [activeChannel, isDm]);

  // Optimistically append newly added member so UI flips from "Ekle" to "Üye" immediately
  const handleMemberAdded = useCallback((addedFriend, insertedRow = null) => {
    if (activeChannel && !isDm && addedFriend?.id) {
      const friendId = String(addedFriend.id);
      setChannelMembers((prev) => {
        const existing = Array.isArray(prev) ? prev : [];
        if (existing.some((m) => String(m.user_id || m.id) === friendId)) {
          return existing;
        }
        const resolvedName = addedFriend.name || addedFriend.display_name || addedFriend.username || 'Kullanıcı';
        const resolvedAvatar = addedFriend.avatar || addedFriend.avatar_url || '';
        const resolvedStatus = addedFriend.status || 'offline';
        const profilePayload = {
          id: addedFriend.id,
          username: addedFriend.username || 'user',
          display_name: resolvedName,
          avatar_url: resolvedAvatar,
          status: resolvedStatus,
          substatus: addedFriend.substatus || '',
          game: addedFriend.game || null,
        };
        return [
          ...existing,
          {
            ...(insertedRow && typeof insertedRow === 'object' ? insertedRow : {}),
            id: insertedRow?.id || `mem-${activeChannel}-${friendId}`,
            channel_id: activeChannel,
            user_id: addedFriend.id,
            role: insertedRow?.role || 'member',
            name: resolvedName,
            username: profilePayload.username,
            avatar: resolvedAvatar || null,
            avatar_url: resolvedAvatar || null,
            game: profilePayload.game || '',
            substatus: profilePayload.substatus || '',
            status: resolvedStatus,
            profile: profilePayload,
            profiles: profilePayload,
          },
        ];
      });
    }
    loadChannelMembers();
  }, [activeChannel, isDm, loadChannelMembers]);

  const handleMemberRemoved = useCallback((removedUserId) => {
    if (activeChannel && !isDm && removedUserId) {
      const targetId = String(removedUserId);
      setChannelMembers((prev) =>
        (Array.isArray(prev) ? prev : []).filter((m) => String(m.user_id || m.id) !== targetId)
      );
    }
    loadChannelMembers();
  }, [activeChannel, isDm, loadChannelMembers]);

  useEffect(() => {
    let cancelled = false;

    // Immediately pre-hydrate from local cache for instant UI rendering (0 ms)
    if (activeChannel && !isDm) {
      try {
        const raw = localStorage.getItem(`voys_channel_members_${activeChannel}`);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setChannelMembers(parsed);
          }
        }
      } catch {}
    }

    const fetchMembers = async () => {
      if (!activeChannel || isDm) {
        if (!cancelled) setChannelMembers([]);
        return;
      }
      try {
        const members = await dbService.fetchChannelMembers(activeChannel);
        if (!cancelled && Array.isArray(members) && members.length > 0) {
          setChannelMembers(members);
          try {
            localStorage.setItem(`voys_channel_members_${activeChannel}`, JSON.stringify(members));
          } catch {}
        }
      } catch (err) {
        console.warn('Channel members fetch warning:', err);
      }
    };

    fetchMembers();

    const unsubChannelMembers = dbService.subscribeToTable('channel_members', () => {
      fetchMembers();
    });
    const unsubProfilesChannel = dbService.subscribeToTable('profiles', (payload) => {
      fetchMembers();
      const updatedUser = payload?.new;
      if (updatedUser && updatedUser.id) {
        const uidStr = String(updatedUser.id);
        const uidLower = uidStr.toLowerCase();
        const isOnline = updatedUser.status !== 'offline' && updatedUser.status !== 'invisible';
        setPresences((prev) => {
          const prevEntry = prev[uidStr] || prev[uidLower] || {};
          const entry = {
            ...prevEntry,
            userId: uidStr,
            id: uidStr,
            status: isOnline ? (updatedUser.status || 'online') : 'offline',
            isOnline,
            substatus: isOnline ? (updatedUser.substatus || '') : '',
            game: isOnline ? (updatedUser.game || null) : null,
            name: updatedUser.display_name || updatedUser.username || prevEntry.name,
            avatar: updatedUser.avatar_url || prevEntry.avatar,
            timestamp: Date.now(),
            receivedAt: Date.now(),
          };
          const next = { ...prev, [uidStr]: entry };
          if (uidLower !== uidStr) next[uidLower] = entry;
          return next;
        });
      }
    });

    return () => {
      cancelled = true;
      unsubChannelMembers?.();
      unsubProfilesChannel?.();
    };
  }, [activeChannel, isDm]);

  // Compute live channel members with real-time presences merged
  const liveChannelMembers = useMemo(() => {
    return (channelMembers || []).map((m) => {
      const memberId = m.user_id || m.id;
      const isSelf = Boolean(
        activeUserProfile?.id &&
        (String(memberId) === String(activeUserProfile.id) || (m.user_id && String(m.user_id) === String(activeUserProfile.id)))
      );
      const { status, isOnline, game, substatus } = computeMemberOnlineStatus({
        member: m,
        presences,
        isSelf,
        currentUser: activeUserProfile,
      });
      const p = resolveMemberPresence(presences, m);
      const profile = m.profiles || m.profile || {};

      return {
        ...m,
        id: memberId,
        user_id: memberId,
        name: isSelf
          ? pickDisplayName([activeUserProfile?.name, activeUserProfile?.display_name, activeUserProfile?.username], 'Sen (You)')
          : pickDisplayName([p?.name, p?.display_name, p?.username, profile.display_name, profile.username, m.name], 'Kullanıcı'),
        username: isSelf
          ? (activeUserProfile?.username || '')
          : ([p?.username, profile.username, m.username].find((u) => typeof u === 'string' && u.trim() && !isUuidLike(u)) || ''),
        avatar: isSelf
          ? (activeUserProfile?.avatar || activeUserProfile?.avatar_url)
          : (p?.avatar || profile.avatar_url || profile.avatar || m.avatar || ''),
        game,
        substatus,
        status,
        isOnline,
        role: m.role || 'member',
        profile,
        profiles: profile,
      };
    });
  }, [channelMembers, presences, activeUserProfile]);

  // Fetch recipient profile for DM if not in friends list yet
  const [dmUserProfile, setDmUserProfile] = useState(null);

  useEffect(() => {
    let cancelled = false;
    if (!isDm || !activeDmUserId) return;

    dbService.fetchUserProfile(activeDmUserId).then((prof) => {
      if (!cancelled && prof) {
        setDmUserProfile(prof);
      }
    }).catch(() => { });

    return () => {
      cancelled = true;
    };
  }, [isDm, activeDmUserId, currentUserId]);

  // Compute dynamic friends list with real-time presences merged
  const friends = useMemo(() => {
    return (friendshipsData.friends || []).map((f) => {
      const friendId = f.id || f.user_id;
      const isSelf = Boolean(
        activeUserProfile?.id &&
        (String(friendId) === String(activeUserProfile.id) || (f.user_id && String(f.user_id) === String(activeUserProfile.id)))
      );
      const fallbackProf = dmUserProfile?.id === f.id ? dmUserProfile : null;
      const cachedProf = getCachedUserProfile(f.id);
      const profile = f.profile || f.profiles || fallbackProf || cachedProf || {};

      const { status, isOnline, game, substatus } = computeMemberOnlineStatus({
        member: { ...f, profile },
        presences,
        isSelf,
        currentUser: activeUserProfile,
      });

      const p = resolveMemberPresence(presences, f);
      const pAvatar = (p?.avatar && typeof p.avatar === 'string' && p.avatar.trim()) ? p.avatar.trim() : null;
      const fallbackAv = (fallbackProf && (fallbackProf.avatar_url || fallbackProf.avatar)) || null;
      const cachedAv = cachedProf?.avatar_url || cachedProf?.avatar || null;
      const fAvatar = (f.avatar || f.avatar_url || '').trim?.() || (f.avatar || f.avatar_url || '');
      const selfAv = (activeUserProfile?.avatar || activeUserProfile?.avatar_url) || null;
      const resolvedAv = isSelf ? (selfAv || pAvatar || fallbackAv || fAvatar || cachedAv || '') : (pAvatar || fallbackAv || fAvatar || cachedAv || '');

      const resolvedName = isSelf
        ? pickDisplayName([activeUserProfile?.name, activeUserProfile?.display_name, activeUserProfile?.username], 'Sen (You)')
        : pickDisplayName(
            [
              isOnline ? p?.name : null,
              isOnline ? p?.display_name : null,
              f.name,
              f.display_name,
              fallbackProf?.display_name,
              fallbackProf?.name,
              p?.name,
              p?.display_name,
              f.username,
              cachedProf?.display_name,
              cachedProf?.name,
              cachedProf?.username,
            ],
            'Kullanıcı'
          );

      const resolvedUsername = isSelf
        ? (activeUserProfile?.username || '')
        : ([p?.username, fallbackProf?.username, f.username, cachedProf?.username].find((u) => typeof u === 'string' && u.trim() && !isUuidLike(u)) || '');

      return {
        ...f,
        id: friendId,
        user_id: f.user_id || friendId,
        name: resolvedName,
        display_name: resolvedName,
        username: resolvedUsername,
        avatar: resolvedAv,
        avatar_url: resolvedAv,
        game,
        substatus,
        status,
        isAway: status === 'idle' || !!p?.isAway,
        isOnline,
        isSelf,
        profile,
        profiles: profile,
      };
    });
  }, [friendshipsData.friends, presences, dmUserProfile, activeUserProfile]);

  const activeDmFriend = useMemo(() => {
    if (!isDm || !activeDmUserId) return null;
    const found = friends.find((f) => f.id === activeDmUserId);
    const fallbackProfile = dmUserProfile?.id === activeDmUserId ? dmUserProfile : null;
    const cachedProfile = getCachedUserProfile(activeDmUserId);
    const isSelf = Boolean(
      activeUserProfile?.id &&
      String(activeDmUserId).toLowerCase().trim() === String(activeUserProfile.id).toLowerCase().trim()
    );
    const profile = fallbackProfile || cachedProfile || found?.profile || {};
    const { status, isOnline, game, substatus } = computeMemberOnlineStatus({
      member: { id: activeDmUserId, user_id: activeDmUserId, profile },
      presences,
      isSelf,
      currentUser: activeUserProfile,
    });
    const p = resolveMemberPresence(presences, { id: activeDmUserId, user_id: activeDmUserId });

    const resolvedName = isSelf
      ? pickDisplayName([activeUserProfile?.name, activeUserProfile?.display_name, activeUserProfile?.username], 'Sen (You)')
      : pickDisplayName(
          [
            found?.name,
            found?.display_name,
            fallbackProfile?.display_name,
            fallbackProfile?.name,
            p?.name,
            p?.display_name,
            found?.username,
            fallbackProfile?.username,
            p?.username,
            cachedProfile?.display_name,
            cachedProfile?.name,
            cachedProfile?.username,
          ],
          'Kullanıcı'
        );

    const resolvedUsername = isSelf
      ? (activeUserProfile?.username || '')
      : ([found?.username, fallbackProfile?.username, p?.username, cachedProfile?.username].find(
          (u) => typeof u === 'string' && u.trim() && !isUuidLike(u)
        ) || '');

    const base = found || fallbackProfile || cachedProfile || {
      id: activeDmUserId,
      name: resolvedName,
      display_name: resolvedName,
      username: resolvedUsername,
      game: null,
      substatus: '',
      status: 'offline',
      isOnline: false,
    };

    const pAvatar = (p?.avatar && typeof p.avatar === 'string' && p.avatar.trim()) ? p.avatar.trim() : null;
    const selfAv = (activeUserProfile?.avatar || activeUserProfile?.avatar_url) || null;
    const finalAvatar = isSelf
      ? (selfAv || pAvatar || base.avatar || base.avatar_url || fallbackProfile?.avatar || '')
      : (pAvatar ||
        base.avatar ||
        base.avatar_url ||
        fallbackProfile?.avatar ||
        fallbackProfile?.avatar_url ||
        cachedProfile?.avatar ||
        cachedProfile?.avatar_url ||
        '');

    return {
      ...base,
      id: activeDmUserId,
      name: resolvedName,
      display_name: resolvedName,
      username: resolvedUsername || base.username || '',
      avatar: finalAvatar,
      avatar_url: finalAvatar,
      status,
      isOnline,
      isAway: isOnline && (status === 'idle' || !!p?.isAway),
      game,
      substatus,
      isSelf,
    };
  }, [isDm, activeDmUserId, friends, presences, dmUserProfile, activeUserProfile]);

  // WebRTC Mesh Voice Hook
  const {
    isConnected,
    isMuted,
    isDeafened,
    isSpeaking,
    isScreenSharing,
    activeScreenShare,
    availableScreenShares,
    selectScreenShare,
    myPeerId,
    remotePeers,
    peerMetadata,
    audioError,
    connectVoice,
    disconnectVoice,
    toggleMute,
    setMuted,
    toggleDeafen,
    switchVoiceRoom,
    startScreenShare,
    stopScreenShare,
    toggleScreenShare,
  } = useVoiceWebRTC();

  // Active In-Chat Voice Calls State across all channels & DMs (Steam-style joinable session)
  // Format: { [channelId]: { active: boolean, stage: 'active', count: number, initiator: any, members: any[] } }
  const [channelCalls, setChannelCalls] = useState({});
  const [activeCallChannelId, setActiveCallChannelId] = useState(null);

  const voiceCallSnapshotRef = useRef({});

  // Sync real-time in-chat voice calls (Steam-style joinable voice sessions)
  useEffect(() => {
    const handleCallStatus = (data) => {
      if (!data?.channelId) return;
      const snap = voiceCallSnapshotRef.current;
      const chanId = String(data.channelId);
      const isSelfConnectedInChannel = Boolean(
        snap.isConnected && snap.activeCallChannelId && String(snap.activeCallChannelId) === chanId
      );

      setChannelCalls((prev) =>
        applyIncomingCallStatus(prev, data, {
          currentUserId: snap.currentUserId,
          activeCallChannelId: snap.activeCallChannelId,
          isConnected: snap.isConnected,
        })
      );

      // Self-healing: if an incoming broadcast claims the call has ended or left member was initiator,
      // but self is still actively connected in this room, re-broadcast active status so other peers
      // never lose the session or get kicked out.
      if (isSelfConnectedInChannel && (!data.active || data.stage === 'ended' || data.count === 0)) {
        setTimeout(() => {
          const latestSnap = voiceCallSnapshotRef.current;
          if (latestSnap.isConnected && String(latestSnap.activeCallChannelId) === chanId) {
            const selfCall = latestSnap.channelCalls?.[chanId] || latestSnap.effectiveChannelCalls?.[chanId];
            if (selfCall && selfCall.active) {
              chatService.sendCallUpdate({
                ...selfCall,
                channelId: chanId,
                active: true,
                stage: 'active',
              });
            }
          }
        }, 120);
      }
    };

    chatService.on('call_status', handleCallStatus);
    return () => {
      chatService.off('call_status', handleCallStatus);
    };
  }, []);

  // Handle call_query requests from newly connected or navigating clients
  useEffect(() => {
    const handleCallQuery = (query) => {
      const snap = voiceCallSnapshotRef.current;
      if (!snap?.isConnected || !snap?.activeCallChannelId) return;

      const targetChan = String(snap.activeCallChannelId);
      if (query?.channelId && !isChannelMatch(query.channelId, targetChan)) {
        return;
      }

      const activeCall =
        snap.effectiveChannelCalls?.[targetChan] ||
        snap.channelCalls?.[targetChan] ||
        resolveChannelCall(snap.effectiveChannelCalls, targetChan);

      const resolvedMembers = mergeVoiceAndCallMembers(
        snap.voiceMembers,
        activeCall?.members,
        activeUserProfile,
        snap.presences,
        targetChan
      );

      const isTargetCallDm = String(targetChan).startsWith('dm-');
      const dmPair = isTargetCallDm ? parseDmRoomPair(targetChan) : null;
      const selfLower = activeUserProfile?.id ? String(activeUserProfile.id).toLowerCase() : '';
      const selfIsInDmPair = Boolean(
        dmPair && selfLower && (dmPair[0].toLowerCase() === selfLower || dmPair[1].toLowerCase() === selfLower)
      );
      const callTargetUserId = isTargetCallDm
        ? (dmPair
            ? (selfIsInDmPair
                ? (dmPair[0].toLowerCase() === selfLower ? dmPair[1] : dmPair[0])
                : (activeCall?.targetUserId || dmPair[1]))
            : (activeCall?.targetUserId || (isDm ? activeDmUserId : null)))
        : null;
      const callTargetUser = isTargetCallDm
        ? (activeCall?.targetUser || (isDm && selfIsInDmPair ? activeDmFriend : null))
        : null;

      let sanitizedMembers = resolvedMembers;
      if (isTargetCallDm && activeUserProfile?.id) {
        const allowedIds = new Set([
          selfLower,
          ADMIN_USER_ID.toLowerCase(),
        ]);
        if (dmPair) {
          allowedIds.add(dmPair[0].toLowerCase());
          allowedIds.add(dmPair[1].toLowerCase());
        } else if (callTargetUserId) {
          allowedIds.add(String(callTargetUserId).toLowerCase());
        }
        sanitizedMembers = resolvedMembers.filter((m) => {
          const uid = String(m?.id || m?.user_id || m?.userId || '').toLowerCase();
          return allowedIds.has(uid);
        });
      }

      chatService.sendCallUpdate({
        channelId: targetChan,
        active: true,
        stage: 'active',
        initiator: activeCall?.initiator || activeUserProfile,
        targetUserId: callTargetUserId,
        targetUser: callTargetUser,
        count: Math.max(sanitizedMembers.length, 1),
        members: sanitizedMembers,
        timestamp: Date.now(),
      });
    };

    chatService.on('call_query', handleCallQuery);
    return () => {
      chatService.off('call_query', handleCallQuery);
    };
  }, [activeUserProfile, isDm, activeDmUserId, activeDmFriend]);

  // Broadcast active call heartbeat periodically (every 4s) so all clients immediately discover active voice sessions
  useEffect(() => {
    if (!isConnected || !activeCallChannelId) return;

    const broadcastHeartbeat = () => {
      const snap = voiceCallSnapshotRef.current;
      if (!snap?.isConnected || !snap?.activeCallChannelId) return;

      const targetChan = String(snap.activeCallChannelId);
      const activeCall =
        snap.effectiveChannelCalls?.[targetChan] ||
        snap.channelCalls?.[targetChan] ||
        resolveChannelCall(snap.effectiveChannelCalls, targetChan);

      const resolvedMembers = mergeVoiceAndCallMembers(
        snap.voiceMembers,
        activeCall?.members,
        activeUserProfile,
        snap.presences,
        targetChan
      );

      const isTargetCallDm = String(targetChan).startsWith('dm-');
      const dmPair = isTargetCallDm ? parseDmRoomPair(targetChan) : null;
      const selfLower = activeUserProfile?.id ? String(activeUserProfile.id).toLowerCase() : '';
      const selfIsInDmPair = Boolean(
        dmPair && selfLower && (dmPair[0].toLowerCase() === selfLower || dmPair[1].toLowerCase() === selfLower)
      );
      const callTargetUserId = isTargetCallDm
        ? (dmPair
            ? (selfIsInDmPair
                ? (dmPair[0].toLowerCase() === selfLower ? dmPair[1] : dmPair[0])
                : (activeCall?.targetUserId || dmPair[1]))
            : (activeCall?.targetUserId || (isDm ? activeDmUserId : null)))
        : null;
      const callTargetUser = isTargetCallDm
        ? (activeCall?.targetUser || (isDm && selfIsInDmPair ? activeDmFriend : null))
        : null;

      let sanitizedMembers = resolvedMembers;
      if (isTargetCallDm && activeUserProfile?.id) {
        const allowedIds = new Set([
          selfLower,
          ADMIN_USER_ID.toLowerCase(),
        ]);
        if (dmPair) {
          allowedIds.add(dmPair[0].toLowerCase());
          allowedIds.add(dmPair[1].toLowerCase());
        } else if (callTargetUserId) {
          allowedIds.add(String(callTargetUserId).toLowerCase());
        }
        sanitizedMembers = resolvedMembers.filter((m) => {
          const uid = String(m?.id || m?.user_id || m?.userId || '').toLowerCase();
          return allowedIds.has(uid);
        });
      }

      chatService.sendCallUpdate({
        channelId: targetChan,
        active: true,
        stage: 'active',
        initiator: activeCall?.initiator || activeUserProfile,
        targetUserId: callTargetUserId,
        targetUser: callTargetUser,
        count: Math.max(sanitizedMembers.length, 1),
        members: sanitizedMembers,
        timestamp: Date.now(),
      });
    };

    broadcastHeartbeat();
    const interval = setInterval(broadcastHeartbeat, 4000);
    return () => clearInterval(interval);
  }, [isConnected, activeCallChannelId, activeUserProfile, isDm, activeDmUserId, activeDmFriend]);

  // Proactively query call status whenever entering or switching to a channel
  useEffect(() => {
    if (!activeChannel) return;
    chatService.requestCallStatus?.(activeChannel);
  }, [activeChannel]);

  // Broadcast local mute / deafen state updates across clients
  useEffect(() => {
    if (!isConnected || !activeCallChannelId || !activeUserProfile?.id) return;
    chatService.broadcastMuteUpdate?.(
      activeCallChannelId,
      activeUserProfile.id,
      isMuted,
      isDeafened
    );
  }, [isMuted, isDeafened, isConnected, activeCallChannelId, activeUserProfile?.id]);

  // Listen for peer mute / deafen state updates from other clients
  useEffect(() => {
    const handlePeerMuteUpdate = (payload) => {
      if (!payload || !payload.userId) return;
      const targetUid = String(payload.userId);
      const isMutedBool = Boolean(payload.isMuted);

      peerService.setMuteByUserId?.(targetUid, isMutedBool, payload.isDeafened);

      setChannelCalls((prev) => {
        let changed = false;
        const next = { ...prev };
        Object.keys(next).forEach((chanKey) => {
          const callObj = next[chanKey];
          if (callObj?.members?.some((m) => String(m.id || m.user_id) === targetUid)) {
            changed = true;
            next[chanKey] = {
              ...callObj,
              members: callObj.members.map((m) =>
                String(m.id || m.user_id) === targetUid
                  ? { ...m, isMuted: isMutedBool, isDeafened: Boolean(payload.isDeafened) }
                  : m
              ),
            };
          }
        });
        return changed ? next : prev;
      });
    };

    // Auto-heal any stale isMuted state in channelCalls when remote peer speaks
    const handlePeerSpeakingSync = ({ userId, isSpeaking }) => {
      if (isSpeaking && userId) {
        const targetUid = String(userId);
        setChannelCalls((prev) => {
          let changed = false;
          const next = { ...prev };
          Object.keys(next).forEach((chanKey) => {
            const callObj = next[chanKey];
            if (callObj?.members?.some((m) => String(m.id || m.user_id) === targetUid && m.isMuted)) {
              changed = true;
              next[chanKey] = {
                ...callObj,
                members: callObj.members.map((m) =>
                  String(m.id || m.user_id) === targetUid ? { ...m, isMuted: false } : m
                ),
              };
            }
          });
          return changed ? next : prev;
        });
      }
    };

    chatService.on('peer_mute_update', handlePeerMuteUpdate);
    peerService.on('peerSpeakingUpdate', handlePeerSpeakingSync);
    return () => {
      chatService.off('peer_mute_update', handlePeerMuteUpdate);
      peerService.off('peerSpeakingUpdate', handlePeerSpeakingSync);
    };
  }, []);

  // Fetch only channels where the active user is an explicit member and subscribe to realtime updates
  useEffect(() => {
    let cancelled = false;
    const cacheKey = getUserChannelsCacheKey(currentUserId);

    if (isSupabaseConfigured) {
      try {
        localStorage.removeItem('standupp_text_channels');
        localStorage.removeItem('standupp_db_channels');
      } catch { }
    }

    async function loadDbChannels() {
      if (!currentUserId) {
        if (!cancelled) {
          setTextChannels([]);
          setIsChannelsLoading(false);
        }
        return;
      }

      try {
        const dbChans = await dbService.fetchChannels(currentUserId);
        if (!cancelled && Array.isArray(dbChans)) {
          const texts = dbChans
            .filter((c) => c && c.type !== 'voice' && c.id !== 'home' && !c.is_home)
            .map((c) => ({
              ...c,
              avatar: c.avatar_url || c.avatar || '',
              avatar_url: c.avatar_url || c.avatar || '',
            }));
          setTextChannels(texts);
          if (cacheKey) {
            try {
              localStorage.setItem(cacheKey, JSON.stringify(texts));
            } catch { }
          }
        }
      } catch (err) {
        console.warn('Channel fetch warning:', err);
      } finally {
        if (!cancelled) {
          setIsChannelsLoading(false);
        }
      }
    }

    loadDbChannels();

    const unsubChannels = dbService.subscribeToTable('channels', (payload) => {
      if (payload?.eventType === 'DELETE' || (!payload?.new && payload?.old)) {
        const deletedId = payload?.old?.id || payload?.id;
        if (deletedId) {
          const cleanId = String(deletedId).replace(/^text-/, '');
          const targetIds = [deletedId, cleanId, `text-${cleanId}`];
          setTextChannels((prev) => prev.filter((c) => c && !targetIds.includes(c.id)));
        }
        return;
      }
      // Update metadata (name, avatar, etc.) only for channels the user is already a member of
      if (payload?.eventType === 'UPDATE' && payload?.new) {
        const updatedChan = payload.new;
        if (updatedChan && updatedChan.type !== 'voice' && updatedChan.id !== 'home' && !updatedChan.is_home) {
          const normalizedChan = {
            ...updatedChan,
            avatar: updatedChan.avatar_url || updatedChan.avatar || '',
            avatar_url: updatedChan.avatar_url || updatedChan.avatar || '',
          };
          setTextChannels((prev) => {
            if (!prev.some((c) => c.id === normalizedChan.id)) return prev;
            return prev.map((c) => (c.id === normalizedChan.id ? { ...c, ...normalizedChan } : c));
          });
        }
      }
    });

    // React immediately when current user is added to or removed from a group
    const unsubChannelMemberships = dbService.subscribeToTable('channel_members', (payload) => {
      if (!currentUserId) return;
      if (payload?.eventType === 'DELETE') {
        if (!payload?.old?.user_id || payload.old.user_id === currentUserId) {
          loadDbChannels();
        }
        return;
      }
      if (payload?.new?.user_id === currentUserId) {
        loadDbChannels();
      }
    });

    const unsubRecovered = dbService.onRealtimeRecovered?.(() => {
      if (!cancelled) loadDbChannels();
    });

    return () => {
      cancelled = true;
      unsubRecovered?.();
      unsubChannels?.();
      unsubChannelMemberships?.();
    };
  }, [currentUserId]);

  // Save channels to per-user localStorage cache
  useEffect(() => {
    const cacheKey = getUserChannelsCacheKey(currentUserId);
    if (!cacheKey) return;
    try {
      localStorage.setItem(cacheKey, JSON.stringify(textChannels));
    } catch { }
  }, [textChannels, currentUserId]);

  // Monitor network connection (online / offline)
  useEffect(() => {
    const handleOnline = () => {
      toast.success('Ağ Bağlantısı Kuruldu', {
        description: 'Tekrar çevrimiçi oldunuz.',
      });
    };
    const handleOffline = () => {
      toast.error('Bağlantı Kesildi!', {
        description: 'İnternet veya yerel ağ bağlantınız koptu.',
      });
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Push-to-Talk (PTT) Synchronization with WebRTC Audio Stream (Pure local gating, zero network/sound overhead)
  useEffect(() => {
    peerService.setInputMode(inputMode);
  }, [inputMode]);

  useEffect(() => {
    peerService.setPttActive(isPttActive);
  }, [isPttActive]);

  // Handle Mute toggle: toggles manual mute state cleanly in both modes (no toast warnings)
  const handleToggleMute = useCallback(() => {
    toggleMute();
  }, [toggleMute]);

  // Isolated Realtime Chat Hook for the active channel or DM room
  const {
    messages,
    sendMessage,
    toggleReaction,
    setTyping,
    typingUsers,
    clearMessages,
    purgeUserMessages,
    deleteMessage,
    pruneExpired,
  } = useRealtimeChat(activeChannel, activeUserProfile);

  // Süreli mesajlar: hide expired messages right away; the database job deletes them for good
  const retention = useMessageRetention({
    isDm,
    channelData: matchedChannel,
    partnerId: activeDmUserId,
    userId: activeUserProfile?.id,
  });
  const [retentionNow, setRetentionNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setRetentionNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);

  const visibleMessages = useMemo(
    () => filterExpiredMessages(messages, {
      ttlHours: retention.ttlHours,
      enabledAtMs: retention.enabledAtMs,
      nowMs: retentionNow,
    }),
    [messages, retention.ttlHours, retention.enabledAtMs, retentionNow]
  );

  useEffect(() => {
    // A remembered (unconfirmed) value only hides; never drop messages on it
    if (!retention.confirmed) return;
    pruneExpired({ ttlHours: retention.ttlHours, enabledAtMs: retention.enabledAtMs, nowMs: retentionNow });
  }, [pruneExpired, retention.confirmed, retention.ttlHours, retention.enabledAtMs, retentionNow]);

  // Automatically send read receipt when viewing a DM or mark group channel as read
  useEffect(() => {
    if (isDm && activeChannel && activeDmFriend?.id && activeUserProfile?.id) {
      chatService.sendReadReceipt(activeChannel, activeUserProfile.id, activeDmFriend.id);
      dbService.markDmMessagesRead(activeUserProfile.id, activeDmFriend.id).catch(() => {});
    } else if (!isDm && activeChannel && activeUserProfile?.id) {
      dbService.markChannelRead?.(activeChannel, activeUserProfile.id);
    }
  }, [isDm, activeChannel, activeDmFriend?.id, activeUserProfile?.id, messages?.length]);

  const handleClearActiveChat = useCallback(async () => {
    try {
      if (isDm && activeDmFriend?.id && activeUserProfile?.id) {
        const roomId = getDmRoomId(activeUserProfile.id, activeDmFriend.id);
        await dbService.deleteChatMessages(roomId, null, activeUserProfile.id, activeDmFriend.id);
      } else if (activeChannel) {
        await dbService.deleteChatMessages(null, activeChannel, activeUserProfile?.id);
        chatService.sendClearChat?.(null, activeChannel, false);
      }
      clearMessages?.(activeChannel);
      try {
        const rawChan = String(activeChannel || '');
        const cleanChan = rawChan.replace(/^text-/, '');
        localStorage.removeItem(`voys_cached_msgs_${rawChan}`);
        localStorage.removeItem(`voys_cached_msgs_${cleanChan}`);
        localStorage.removeItem(`voys_cached_msgs_text-${cleanChan}`);
        localStorage.removeItem('standupp_cached_messages');
      } catch { }
    } catch (err) {
      console.error('handleClearActiveChat error:', err);
    }
  }, [isDm, activeDmFriend, activeUserProfile, activeChannel, clearMessages]);

  // UI State
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [_isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');



  // Modals State
  const [modalOpen, setModalOpen] = useState(false);

  // Steam-style in-chat voice call start / join (instantly connected, no ringing)
  const handleStartCall = useCallback(async (targetChannelId = activeChannel, options = {}) => {
    try {
      if (!targetChannelId) return;

      const isExplicitExternalCall = Boolean(
        options?.explicitChannel ||
        (activeChannel && String(targetChannelId) !== String(activeChannel))
      );

      if (!isExplicitExternalCall && isDm && activeDmUserId && activeUserProfile?.id) {
        targetChannelId = getDmRoomId(activeUserProfile.id, activeDmUserId);
      }

      const startMuted = Boolean(options?.startMuted);
      const snapshot = voiceCallSnapshotRef.current;
      const previousCallChannelId = activeCallChannelId;
      const prevLeaveTransition =
        previousCallChannelId && previousCallChannelId !== targetChannelId
          ? buildLeaveCallTransition({
            channelCalls: snapshot.channelCalls,
            effectiveChannelCalls: snapshot.effectiveChannelCalls,
            channelId: previousCallChannelId,
            leavingUserId: activeUserProfile.id,
            presences: snapshot.presences,
            voiceMembers: snapshot.voiceMembers,
            remotePeers: snapshot.remotePeers,
            peerMetadata: snapshot.peerMetadata,
            myPeerId: snapshot.myPeerId,
            activeCallChannelId,
            knownProfiles: snapshot.knownProfiles,
          })
          : null;

      if (previousCallChannelId && previousCallChannelId !== targetChannelId) {
        disconnectVoice();
      }

      const cleanChan = canonicalChannelId(targetChannelId) || targetChannelId;
      const callRoom = `standupp-call-${cleanChan}`;
      switchVoiceRoom(callRoom);
      await connectVoice(null, activeUserProfile.name, activeUserProfile, { initialMuted: startMuted });
      setActiveCallChannelId(targetChannelId);
      chatService.setVoiceChannel?.(targetChannelId, activeUserProfile);

      const latestSnap = voiceCallSnapshotRef.current;
      const isTargetCallDm = String(targetChannelId).startsWith('dm-');
      const dmPair = isTargetCallDm ? parseDmRoomPair(targetChannelId) : null;
      const selfLower = activeUserProfile?.id ? String(activeUserProfile.id).toLowerCase() : '';
      const selfIsInDmPair = Boolean(
        dmPair && selfLower && (dmPair[0].toLowerCase() === selfLower || dmPair[1].toLowerCase() === selfLower)
      );
      const existingCall =
        latestSnap.effectiveChannelCalls?.[targetChannelId] ||
        latestSnap.channelCalls?.[targetChannelId] ||
        resolveChannelCall(latestSnap.effectiveChannelCalls, targetChannelId);
      const targetFriend = !isExplicitExternalCall && isDm ? activeDmFriend : (existingCall?.targetUser || null);
      const resolvedTargetUserId = isTargetCallDm
        ? (dmPair
            ? (selfIsInDmPair
                ? (dmPair[0].toLowerCase() === selfLower ? dmPair[1] : dmPair[0])
                : (existingCall?.targetUserId || dmPair[1]))
            : (!isExplicitExternalCall && isDm ? activeDmUserId : (existingCall?.targetUserId || null)))
        : null;

      const joinPayload = buildJoinCallPayload({
        channelCalls: latestSnap.channelCalls,
        effectiveChannelCalls: latestSnap.effectiveChannelCalls,
        channelId: targetChannelId,
        joiningUser: startMuted ? { ...activeUserProfile, isMuted: true } : activeUserProfile,
        presences: latestSnap.presences,
        knownProfiles: latestSnap.knownProfiles,
        targetUserId: resolvedTargetUserId,
        targetUser: targetFriend,
      });

      setChannelCalls((prev) => {
        const next = { ...prev };
        if (previousCallChannelId && previousCallChannelId !== targetChannelId) {
          const prevPayload = prevLeaveTransition?.callUpdatePayload;
          if (!prevPayload || !prevPayload.active) {
            delete next[previousCallChannelId];
          } else {
            next[previousCallChannelId] = { ...prev[previousCallChannelId], ...prevPayload };
          }
        }
        next[targetChannelId] = joinPayload;
        return next;
      });

      if (prevLeaveTransition?.callUpdatePayload) {
        chatService.sendCallUpdate(prevLeaveTransition.callUpdatePayload);
      }
      chatService.sendCallUpdate(joinPayload);
    } catch (err) {
      console.warn('Call start error:', err);
    }
  }, [
    activeChannel,
    activeCallChannelId,
    switchVoiceRoom,
    connectVoice,
    disconnectVoice,
    activeUserProfile,
    isDm,
    activeDmUserId,
    activeDmFriend,
  ]);

  // Handle in-chat voice call leave / disconnect
  const handleLeaveCall = useCallback(() => {
    const leavingChan = activeCallChannelId || activeChannel;
    const snapshot = voiceCallSnapshotRef.current;
    const { callUpdatePayload } = buildLeaveCallTransition({
      channelCalls: snapshot.channelCalls,
      effectiveChannelCalls: snapshot.effectiveChannelCalls,
      channelId: leavingChan,
      leavingUserId: activeUserProfile.id,
      presences: snapshot.presences,
      voiceMembers: snapshot.voiceMembers,
      remotePeers: snapshot.remotePeers,
      peerMetadata: snapshot.peerMetadata,
      myPeerId: snapshot.myPeerId,
      activeCallChannelId,
      knownProfiles: snapshot.knownProfiles,
    });

    disconnectVoice();
    setActiveCallChannelId(null);
    chatService.setVoiceChannel?.(null, activeUserProfile);

    if (!leavingChan) return;

    setChannelCalls((prev) => {
      const next = { ...prev };
      if (!callUpdatePayload || !callUpdatePayload.active) {
        delete next[leavingChan];
        return next;
      }
      next[leavingChan] = {
        ...prev[leavingChan],
        ...callUpdatePayload,
      };
      return next;
    });

    if (callUpdatePayload) {
      chatService.sendCallUpdate(callUpdatePayload);
    }
  }, [activeCallChannelId, activeChannel, disconnectVoice, activeUserProfile]);

  // Logout handler from within the application
  const handleLogout = useCallback(async () => {
    setIsLogoutModalOpen(false);
    if (activeCallChannelId && isConnected) {
      handleLeaveCall();
    }
    await logout();
  }, [activeCallChannelId, isConnected, handleLeaveCall, logout]);

  // Voice Members State with Current Authenticated User & Mesh Peers (with resolved real profiles)
  const voiceMembers = useMemo(() => {
    const knownProfiles = [
      ...(activeCallChannelId && channelCalls[activeCallChannelId]?.members
        ? channelCalls[activeCallChannelId].members
        : []),
      ...(liveChannelMembers || []),
      ...(friends || []),
      ...(isDm && activeDmFriend ? [activeDmFriend] : []),
      ...(dmUserProfile ? [dmUserProfile] : []),
      ...Object.values(presences || {}),
    ];

    const nonSelfCallMembers = (activeCallChannelId && channelCalls[activeCallChannelId]?.members
      ? channelCalls[activeCallChannelId].members
      : []
    ).filter((m) => m && m.id && m.id !== activeUserProfile.id);

    // Union of active audio-streaming peers and presence/metadata-discovered peers
    const remotePeerMap = new Map();
    remotePeers.forEach((p) => {
      if (p?.peerId && p.peerId !== myPeerId) {
        remotePeerMap.set(p.peerId, p);
      }
    });
    Object.keys(peerMetadata || {}).forEach((peerId) => {
      if (peerId && peerId !== myPeerId && !remotePeerMap.has(peerId)) {
        const meta = peerMetadata?.[peerId];
        // Only include non-streamed metadata peer if presence explicitly confirms they are online in this voice channel
        if (meta?.userId && presences && activeCallChannelId) {
          const p = presences[meta.userId] || presences[String(meta.userId).toLowerCase()];
          const isOnline = p && p.status !== 'offline' && p.status !== 'invisible' && p.isOnline !== false;
          const pChan = p?.voiceChannelId ? String(p.voiceChannelId) : null;
          if (!isOnline || !pChan || !isChannelMatch(pChan, activeCallChannelId)) {
            return;
          }
        }
        remotePeerMap.set(peerId, { peerId, stream: null, isSpeaking: false });
      }
    });

    const uniqueRemotePeers = Array.from(remotePeerMap.values());

    const resolvedRemotes = uniqueRemotePeers
      .map(({ peerId, isSpeaking: peerSpeaking }) => {
        const meta = peerMetadata?.[peerId] || {};

        // Avoid showing own stale peer entry
        if (meta.userId && activeUserProfile?.id && meta.userId === activeUserProfile.id) {
          return null;
        }

        // Validate that remote peer belongs to the current voice call room
        if (activeCallChannelId && meta.room) {
          const cleanChan = canonicalChannelId(activeCallChannelId) || activeCallChannelId;
          const expectedRoom = `standupp-call-${cleanChan}`;
          if (
            meta.room !== expectedRoom &&
            meta.room !== activeCallChannelId &&
            meta.room !== cleanChan &&
            !meta.room.includes(cleanChan)
          ) {
            return null;
          }
        }

        if (activeCallChannelId && String(activeCallChannelId).startsWith('dm-')) {
          const dmPair = parseDmRoomPair(activeCallChannelId);
          const dmAllowedUserIds = new Set([
            String(activeUserProfile?.id || '').toLowerCase(),
            ADMIN_USER_ID.toLowerCase(),
          ]);
          if (dmPair) {
            dmAllowedUserIds.add(dmPair[0].toLowerCase());
            dmAllowedUserIds.add(dmPair[1].toLowerCase());
          } else if (isDm && activeDmUserId) {
            dmAllowedUserIds.add(String(activeDmUserId || '').toLowerCase());
          }
          if (meta.userId && !dmAllowedUserIds.has(String(meta.userId).toLowerCase())) {
            return null;
          }
        }

        let matchedProfile = null;
        if (meta.userId) {
          matchedProfile =
            presences?.[meta.userId] ||
            knownProfiles.find((p) => p && (p.id === meta.userId || p.user_id === meta.userId));
        }

        if (!matchedProfile && (meta.name || meta.userName)) {
          const targetName = (meta.name || meta.userName).trim().toLowerCase();
          matchedProfile = knownProfiles.find(
            (p) =>
              p &&
              ((p.display_name || '').trim().toLowerCase() === targetName ||
                (p.name || '').trim().toLowerCase() === targetName ||
                (p.username || '').trim().toLowerCase() === targetName)
          );
        }

        // 1-on-1 call fallback (e.g. before metadata finishes arriving over network)
        if (!matchedProfile && uniqueRemotePeers.length === 1) {
          if (isDm && activeDmFriend) {
            matchedProfile = activeDmFriend;
          } else if (nonSelfCallMembers.length === 1) {
            matchedProfile = nonSelfCallMembers[0];
          }
        }

        const resolvedName = pickDisplayName(
          [
            matchedProfile?.display_name,
            matchedProfile?.name,
            matchedProfile?.username,
            meta.name,
            meta.userName,
          ],
          `Katılımcı-${peerId.slice(0, 5)}`
        );

        const resolvedAvatar =
          matchedProfile?.avatar_url ||
          matchedProfile?.avatar ||
          meta.avatar ||
          null;

        const resolvedId = matchedProfile?.id || matchedProfile?.userId || meta.userId || peerId;
        const isPttPeer = meta.inputMode === 'ptt' || matchedProfile?.inputMode === 'ptt';
        const isRemoteMuted = !isPttPeer && !peerSpeaking && Boolean(meta.isMuted === true);
        const isRemoteDeafened = Boolean(meta.isDeafened === true);

        return {
          id: resolvedId,
          peerId: peerId,
          name: resolvedName,
          avatar: resolvedAvatar,
          avatar_url: resolvedAvatar,
          avatarBg: '#1e3a5f',
          isSpeaking: Boolean(peerSpeaking),
          inputMode: isPttPeer ? 'ptt' : (meta.inputMode || 'voice'),
          isMuted: isRemoteMuted,
          isDeafened: isRemoteDeafened,
          status: matchedProfile?.status || 'online',
          isAdmin: String(resolvedId).toLowerCase() === ADMIN_USER_ID.toLowerCase() || Boolean(meta.isAdmin),
          game: null,
          substatus: isRemoteDeafened ? 'Sağırlaştırıldı' : isRemoteMuted ? 'Mikrofon Kapalı' : 'Seste',
          statusColor: 'text-[#57cbde]',
          isAway: matchedProfile?.status === 'idle',
        };
      })
      .filter(Boolean);

    return [
      ...(isConnected
        ? [
          {
            id: activeUserProfile.id,
            name: activeUserProfile.name,
            avatar: activeUserProfile.avatar || null,
            avatarBg: '#3d9921',
            isSpeaking: isSpeaking || (inputMode === 'ptt' && isPttActive && !isMuted && !isDeafened),
            inputMode: inputMode === 'ptt' ? 'ptt' : 'voice',
            isMuted: isMuted,
            isDeafened: isDeafened,
            status: activeUserProfile.status || 'online',
            isAdmin: Boolean(activeUserProfile?.isAdmin),
            game: null,
            substatus: isDeafened ? 'Sağırlaştırıldı' : isMuted ? 'Mikrofon Kapalı' : 'Seste',
            statusColor: 'text-[#57cbde]',
            isAway: activeUserProfile.status === 'idle',
          },
        ]
        : []),
      ...resolvedRemotes,
    ];
  }, [
    isConnected,
    activeUserProfile,
    isSpeaking,
    inputMode,
    isPttActive,
    isMuted,
    isDeafened,
    remotePeers,
    peerMetadata,
    myPeerId,
    activeCallChannelId,
    channelCalls,
    liveChannelMembers,
    friends,
    isDm,
    activeDmFriend,
    dmUserProfile,
    presences,
  ]);

  const voiceKnownProfiles = useMemo(
    () => [
      ...(liveChannelMembers || []),
      ...(friends || []),
      ...(isDm && activeDmFriend ? [activeDmFriend] : []),
      ...(dmUserProfile ? [dmUserProfile] : []),
      ...Object.values(presences || {}),
    ],
    [liveChannelMembers, friends, isDm, activeDmFriend, dmUserProfile, presences]
  );

  // Combine persisted global voice presence (`voiceChannelId`), ephemeral call broadcasts,
  // and active WebRTC voice members so non-joined channel members see active sessions immediately.
  const effectiveChannelCalls = useMemo(() => {
    return mergeChannelCallsWithPresences({
      channelCalls,
      presences,
      knownProfiles: voiceKnownProfiles,
      activeCallChannelId,
      isConnected,
      voiceMembers,
      currentUser: activeUserProfile,
    });
  }, [
    channelCalls,
    presences,
    voiceKnownProfiles,
    activeCallChannelId,
    isConnected,
    voiceMembers,
    activeUserProfile,
  ]);

  useEffect(() => {
    voiceCallSnapshotRef.current = {
      currentUserId: activeUserProfile?.id || null,
      activeCallChannelId,
      isConnected,
      channelCalls,
      effectiveChannelCalls,
      presences,
      voiceMembers,
      remotePeers,
      peerMetadata,
      myPeerId,
      knownProfiles: voiceKnownProfiles,
    };
  }, [
    activeUserProfile?.id,
    activeCallChannelId,
    isConnected,
    channelCalls,
    effectiveChannelCalls,
    presences,
    voiceMembers,
    remotePeers,
    peerMetadata,
    myPeerId,
    voiceKnownProfiles,
  ]);

  // Per-user audio volume & local mute preferences persisted in localStorage
  const [peerAudioPrefs, setPeerAudioPrefs] = useState(() => {
    try {
      const saved = localStorage.getItem('voys_peer_audio_prefs');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  const handleSetPeerVolume = useCallback((member, volumePercent) => {
    const keys = [member?.id, member?.peerId].filter(Boolean).map(String);
    if (keys.length === 0) return;
    const clamped = clampVolumePercent(volumePercent, MAX_VOLUME_PERCENT, 100);

    setPeerAudioPrefs((prev) => {
      const next = { ...prev };
      keys.forEach((k) => {
        next[k] = {
          volume: clamped,
          muted: clamped === 0,
        };
      });
      try {
        localStorage.setItem('voys_peer_audio_prefs', JSON.stringify(next));
      } catch { }
      return next;
    });
  }, []);

  const handleTogglePeerMute = useCallback((member) => {
    const keys = [member?.id, member?.peerId].filter(Boolean).map(String);
    if (keys.length === 0) return;

    setPeerAudioPrefs((prev) => {
      const existing = keys.map((k) => prev[k]).find(Boolean) || { volume: 100, muted: false };
      const nextMuted = !existing.muted;
      const nextVol = !nextMuted && existing.volume === 0 ? 100 : (existing.volume ?? 100);
      const next = { ...prev };
      keys.forEach((k) => {
        next[k] = {
          volume: nextVol,
          muted: nextMuted,
        };
      });
      try {
        localStorage.setItem('voys_peer_audio_prefs', JSON.stringify(next));
      } catch { }
      return next;
    });
  }, []);

  // Resolve active WebRTC peerId -> audio volume/mute preference
  const peerAudioMap = useMemo(() => {
    const map = {};
    voiceMembers.forEach((m) => {
      if (!m?.peerId) return;
      const pref = peerAudioPrefs[String(m.id)] || peerAudioPrefs[String(m.peerId)];
      if (pref) {
        map[m.peerId] = pref;
      }
    });
    return map;
  }, [voiceMembers, peerAudioPrefs]);

  const deleteContextRef = useRef({});
  useEffect(() => {
    deleteContextRef.current = {
      isDm,
      activeDmUserId,
      activeCallChannelId,
      isConnected,
      currentUserId,
    };
  }, [isDm, activeDmUserId, activeCallChannelId, isConnected, currentUserId]);

  const handleUserDeleted = useCallback((deletedUserId) => {
    if (!deletedUserId) return;
    const rawId = String(deletedUserId).trim();
    const normId = normalizeUserId(rawId);
    if (!normId) return;

    dbService.purgeLocalUserData(rawId);
    removeCachedUserProfile(rawId);

    setPresences((prev) => {
      if (!prev || typeof prev !== 'object') return prev;
      let changed = false;
      const next = {};
      for (const [k, v] of Object.entries(prev)) {
        if (normalizeUserId(k) === normId || normalizeUserId(v?.userId || v?.id) === normId) {
          changed = true;
          continue;
        }
        next[k] = v;
      }
      return changed ? next : prev;
    });

    setFriendshipsData((prev) => {
      if (!prev || typeof prev !== 'object') return prev;
      const matchesTarget = (entry) => {
        if (!entry || typeof entry !== 'object') return false;
        const ids = [entry.id, entry.user_id, entry.friend_id, entry.profile?.id]
          .filter(Boolean)
          .map((id) => normalizeUserId(id));
        return ids.includes(normId);
      };
      const next = {};
      let changed = false;
      for (const [key, list] of Object.entries(prev)) {
        if (Array.isArray(list)) {
          const filtered = list.filter((item) => !matchesTarget(item));
          if (filtered.length !== list.length) changed = true;
          next[key] = filtered;
        } else {
          next[key] = list;
        }
      }
      return changed ? next : prev;
    });

    setChannelMembers((prev) => {
      if (!Array.isArray(prev)) return prev;
      const filtered = prev.filter(
        (m) => normalizeUserId(m?.id || m?.user_id || m?.profiles?.id) !== normId
      );
      return filtered.length !== prev.length ? filtered : prev;
    });

    setDmUserProfile((prev) => (prev && normalizeUserId(prev.id) === normId ? null : prev));

    setPeerAudioPrefs((prev) => {
      if (!prev || typeof prev !== 'object') return prev;
      let changed = false;
      const next = { ...prev };
      for (const key of Object.keys(next)) {
        if (normalizeUserId(key) === normId) {
          delete next[key];
          changed = true;
        }
      }
      if (!changed) return prev;
      try {
        localStorage.setItem('voys_peer_audio_prefs', JSON.stringify(next));
      } catch { }
      return next;
    });

    setChannelCalls((prev) => {
      if (!prev || typeof prev !== 'object') return prev;
      let changed = false;
      const next = {};
      for (const [chanId, info] of Object.entries(prev)) {
        if (!info || typeof info !== 'object') {
          next[chanId] = info;
          continue;
        }
        const rawMembers = Array.isArray(info.members) ? info.members : [];
        const filteredMembers = rawMembers.filter(
          (m) => normalizeUserId(m?.id || m?.userId) !== normId
        );
        if (filteredMembers.length !== rawMembers.length) {
          changed = true;
          if (filteredMembers.length === 0) continue;
          next[chanId] = {
            ...info,
            members: filteredMembers,
            count: filteredMembers.length,
          };
        } else {
          next[chanId] = info;
        }
      }
      return changed ? next : prev;
    });

    purgeUserMessages(rawId);

    const ctx = deleteContextRef.current;
    if (ctx.isDm && normalizeUserId(ctx.activeDmUserId) === normId) {
      if (ctx.activeCallChannelId && ctx.isConnected && getDmRoomId(ctx.currentUserId, rawId) === ctx.activeCallChannelId) {
        handleLeaveCall();
      }
      navigate('/channels/home', { replace: true });
    } else if (normalizeUserId(ctx.currentUserId) === normId && ctx.activeCallChannelId && ctx.isConnected) {
      handleLeaveCall();
    }
  }, [navigate, purgeUserMessages, handleLeaveCall]);

  useEffect(() => {
    const onAccountDeleted = (payload) => {
      if (payload?.userId) {
        handleUserDeleted(payload.userId);
      }
    };
    chatService.on('account_deleted', onAccountDeleted);
    return () => {
      chatService.off('account_deleted', onAccountDeleted);
    };
  }, [handleUserDeleted]);

  // Listen for authorized admin voice control commands (force kick / force end voice session)
  useEffect(() => {
    const onAdminVoiceControl = (payload) => {
      if (!payload || !payload.action) return;
      const isFromValidAdmin =
        String(payload.adminId || '').toLowerCase() === ADMIN_USER_ID.toLowerCase() &&
        String(payload.adminEmail || '').trim().toLowerCase() === ADMIN_EMAIL;
      if (!isFromValidAdmin) return;

      const snap = voiceCallSnapshotRef.current;
      const selfId = snap?.currentUserId ? String(snap.currentUserId).toLowerCase() : '';
      const activeChan = snap?.activeCallChannelId ? String(snap.activeCallChannelId) : '';

      if (payload.action === 'kick_user' && payload.targetUserId) {
        const targetLower = String(payload.targetUserId).toLowerCase();
        if (
          selfId &&
          targetLower === selfId &&
          snap?.isConnected &&
          (!payload.channelId || (activeChan && isChannelMatch(activeChan, payload.channelId)))
        ) {
          handleLeaveCall();
          toast.warning('Sesli Sohbetten Çıkarıldınız', {
            description: 'Sistem yöneticisi sizi sesli sohbetten çıkardı.',
          });
        }
        return;
      }

      if (payload.action === 'end_call' && payload.channelId) {
        if (snap?.isConnected && activeChan && isChannelMatch(activeChan, payload.channelId)) {
          handleLeaveCall();
          toast.warning('Sesli Sohbet Sonlandırıldı', {
            description: 'Sesli sohbet sistem yöneticisi tarafından sonlandırıldı.',
          });
        }
        setChannelCalls((prev) => {
          if (!prev || typeof prev !== 'object') return prev;
          let changed = false;
          const next = { ...prev };
          Object.keys(next).forEach((k) => {
            if (isChannelMatch(k, payload.channelId)) {
              delete next[k];
              changed = true;
            }
          });
          return changed ? next : prev;
        });
      }
    };

    chatService.on('admin_voice_control', onAdminVoiceControl);
    return () => {
      chatService.off('admin_voice_control', onAdminVoiceControl);
    };
  }, [handleLeaveCall]);

  // Admin-only global actions (join/control any group, open any DM, moderate any voice session)
  const handleAdminVoiceControl = useCallback(({ action, channelId = null, targetUserId = null }) => {
    if (!isAuthorizedAdminUser(user)) return;
    chatService.sendAdminVoiceControl({
      action,
      channelId,
      targetUserId,
      adminId: user.id,
      adminEmail: user.email,
    });
    if (action === 'end_call' && channelId) {
      if (isConnected && activeCallChannelId && isChannelMatch(activeCallChannelId, channelId)) {
        handleLeaveCall();
      }
      setChannelCalls((prev) => {
        if (!prev || typeof prev !== 'object') return prev;
        const next = { ...prev };
        Object.keys(next).forEach((k) => {
          if (isChannelMatch(k, channelId)) delete next[k];
        });
        return next;
      });
    }
  }, [user, isConnected, activeCallChannelId, handleLeaveCall]);

  const handleOpenGroupAsAdmin = useCallback(async (group, { stayInSettings = false } = {}) => {
    if (!isAuthorizedAdminUser(user) || !group?.id) return false;
    const alreadyMember = textChannels.some((c) => c && isChannelMatch(c.id, group.id));
    if (!alreadyMember) {
      await dbService.addChannelMember(group.id, user.id, 'admin');
      const normalized = {
        ...group,
        avatar: group.avatar_url || group.avatar || '',
        avatar_url: group.avatar_url || group.avatar || '',
      };
      setTextChannels((prev) => (prev.some((c) => c.id === group.id) ? prev : [...prev, normalized]));
    }
    if (!stayInSettings) {
      closeSettings?.();
      navigate(`/channel/${group.id}`);
    }
    return !alreadyMember;
  }, [user, textChannels, closeSettings, navigate]);

  const handleOpenDmAsAdmin = useCallback((targetUserId) => {
    if (!isAuthorizedAdminUser(user) || !targetUserId) return;
    closeSettings?.();
    navigate(`/dm/${targetUserId}`);
  }, [user, closeSettings, navigate]);

  // Channel Creation Handler with database persistence
  const handleCreateChannel = async ({ name, members = [] }) => {
    const slug = name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9ığüşöçİĞÜŞÖÇ]/gi, '-')
      .replace(/-+/g, '-');

    const channelId = `text-${slug || Date.now().toString(36)}`;
    const newChan = {
      id: channelId,
      name,
      type: 'text',
      is_home: false,
      created_by: user?.id || null
    };

    setTextChannels((prev) => (prev.some((c) => c.id === newChan.id) ? prev : [...prev, newChan]));

    // Persist to database
    try {
      await dbService.createChannel(newChan);
      if (user?.id) {
        await dbService.addChannelMember(channelId, user.id, 'admin').catch(() => { });
      }
      if (Array.isArray(members) && members.length > 0) {
        for (const memberId of members) {
          await dbService.addChannelMember(channelId, memberId, 'member').catch(() => { });
        }
      }
    } catch (err) {
      console.warn('DB channel create error:', err);
    }

    toast.success('Grup Oluşturuldu', {
      description: `"${name}" grubu aktif edildi.`,
    });

    navigate(`/channel/${channelId}`);
  };

  const handleUpdateChannel = useCallback(async (channelId, updates) => {
    try {
      const normalizedAvatar = updates.avatar_url !== undefined ? updates.avatar_url : updates.avatar;
      setTextChannels((prev) => {
        const next = prev.map((c) => {
          if (c.id !== channelId) return c;
          return {
            ...c,
            ...updates,
            ...(normalizedAvatar !== undefined ? { avatar: normalizedAvatar, avatar_url: normalizedAvatar } : {}),
          };
        });
        const cacheKey = getUserChannelsCacheKey(currentUserId);
        if (cacheKey) {
          try {
            localStorage.setItem(cacheKey, JSON.stringify(next));
          } catch { }
        }
        return next;
      });
      await dbService.updateChannel(channelId, updates);
    } catch (err) {
      console.warn('Update channel error:', err);
    }
  }, [currentUserId]);

  const handleDeleteChannel = useCallback(async (channelId) => {
    if (!channelId) return;
    try {
      const cleanId = String(channelId).replace(/^text-/, '');
      const targetIds = [channelId, cleanId, `text-${cleanId}`];

      setTextChannels((prev) => {
        const next = prev.filter((c) => c && !targetIds.includes(c.id));
        const cacheKey = getUserChannelsCacheKey(currentUserId);
        if (cacheKey) {
          try {
            localStorage.setItem(cacheKey, JSON.stringify(next));
          } catch { }
        }
        return next;
      });

      await dbService.deleteChannel(channelId);

      if (activeCallChannelId && targetIds.includes(activeCallChannelId)) {
        disconnectVoice();
        setActiveCallChannelId(null);
        chatService.setVoiceChannel?.(null);
      }

      navigate('/', { replace: true });
    } catch (err) {
      console.error('Delete channel error:', err);
      throw err;
    }
  }, [activeCallChannelId, currentUserId, disconnectVoice, navigate]);

  const handleLeaveChannel = useCallback(async (channelId) => {
    if (!channelId || !currentUserId) return;
    try {
      const cleanId = String(channelId).replace(/^text-/, '');
      const targetIds = [channelId, cleanId, `text-${cleanId}`];

      await dbService.removeChannelMember(channelId, currentUserId);

      setTextChannels((prev) => {
        const next = prev.filter((c) => c && !targetIds.includes(c.id));
        const cacheKey = getUserChannelsCacheKey(currentUserId);
        if (cacheKey) {
          try {
            localStorage.setItem(cacheKey, JSON.stringify(next));
          } catch { }
        }
        return next;
      });

      try {
        targetIds.forEach((id) => localStorage.removeItem(`voys_channel_members_${id}`));
      } catch { }

      if (activeCallChannelId && targetIds.includes(activeCallChannelId)) {
        handleLeaveCall();
      }

      navigate('/', { replace: true });
    } catch (err) {
      console.error('Leave channel error:', err);
      throw err;
    }
  }, [activeCallChannelId, currentUserId, handleLeaveCall, navigate]);

  const handleSelectChannel = (channelId) => {
    if (!channelId) {
      navigate('/');
      return;
    }
    navigate(`/channel/${channelId}`);
  };

  const handleSelectDm = (friendId) => {
    if (!friendId) {
      navigate('/');
      return;
    }
    navigate(`/dm/${friendId}`);
  };

  const handleBackToChannels = () => {
    navigate('/');
  };

  // Guard invalid channel routes: redirect to empty home '/' if channel doesn't exist
  useEffect(() => {
    if (isChannelsLoading || !currentUserId) return;
    if (location.pathname === '/channel/home') {
      navigate('/', { replace: true });
      return;
    }
    if (pathParts[1] === 'channel' && pathParts[2] && pathParts[2] !== 'home' && !matchedChannel) {
      if (activeCallChannelId === pathParts[2]) {
        queueMicrotask(() => {
          disconnectVoice();
          setActiveCallChannelId(null);
          chatService.setVoiceChannel?.(null);
        });
      }
      navigate('/', { replace: true });
    }
  }, [
    isChannelsLoading,
    currentUserId,
    location.pathname,
    pathParts,
    matchedChannel,
    navigate,
    activeCallChannelId,
    disconnectVoice,
  ]);

  // Check if active channel or DM actually exists (membership verified)
  const channelExists = isDm
    ? Boolean(activeDmFriend || activeDmUserId)
    : Boolean(matchedChannel);

  // Current page title shown at the center of top WindowHeader
  const currentPageTitle = useMemo(() => {
    if (isSettingsOpen) {
      return 'Ayarlar';
    }
    if (isDm) {
      return 'Mesajlar';
    }
    if (pathParts[1] === 'channel') {
      if (!pathParts[2] || pathParts[2] === 'home') {
        return 'Ana Sayfa';
      }
      return 'Grup Sohbeti';
    }
    return 'Ana Sayfa';
  }, [isSettingsOpen, isDm, pathParts, matchedChannel]);

  const activeChannelCall = useMemo(
    () => (activeChannel ? resolveChannelCall(effectiveChannelCalls, activeChannel) : null),
    [effectiveChannelCalls, activeChannel]
  );

  const isCurrentChannelCallConnected = useMemo(
    () => Boolean(activeChannel && activeCallChannelId && isConnected && isChannelMatch(activeCallChannelId, activeChannel)),
    [activeChannel, activeCallChannelId, isConnected]
  );

  const resolvedCallMembers = useMemo(() => {
    if (!activeChannel) return [];
    let members = [];
    if (isCurrentChannelCallConnected) {
      members = mergeVoiceAndCallMembers(voiceMembers, activeChannelCall?.members, activeUserProfile, presences, activeChannel);
    } else {
      members = activeChannelCall?.members || [];
    }

    if (isDm && activeDmUserId) {
      const allowed = new Set([
        String(activeUserProfile?.id || '').toLowerCase(),
        String(activeDmUserId || '').toLowerCase(),
        ADMIN_USER_ID.toLowerCase(),
      ]);
      return members.filter((m) => {
        const uid = String(m?.id || m?.user_id || m?.userId || '').toLowerCase();
        return allowed.has(uid);
      });
    }

    return members;
  }, [activeChannel, isCurrentChannelCallConnected, voiceMembers, activeChannelCall?.members, activeUserProfile, isDm, activeDmUserId, presences]);

  return (
    <div className={`flex flex-col h-screen w-full bg-[#101214] voys-glass-app ${isTauriEnvironment() ? 'rounded-2xl border border-white/10' : ''} overflow-hidden select-none`}>
      {/* Hidden remote <audio autoPlay> tags managed within React component */}
      <RemoteAudioPlayers
        remotePeers={remotePeers}
        isDeafened={isDeafened}
        volume={outputVolume / 100}
        peerAudioMap={peerAudioMap}
        sinkId={selectedAudioOutput}
      />

      {/* Top Window Bar & Header */}
      <WindowHeader
        pageTitle={currentPageTitle}
      />

      {/* Audio permission notice if mic access requires interaction */}
      {audioError && isConnected && (
        <div className="bg-amber-950/80 border-b border-amber-500/20 px-4 py-2 text-xs text-amber-300 flex items-center justify-between select-none">
          <span>{audioError}</span>
          <button
            type="button"
            onClick={() => connectVoice(null, activeUserProfile.name, activeUserProfile)}
            className="underline font-bold hover:text-white transition"
          >
            İzin Ver / Yeniden Dene
          </button>
        </div>
      )}

      {/* Main App Workspace: Sidebar + Voice Stage/Chat */}
      <div className={`flex flex-1 min-h-0 relative bg-transparent overflow-hidden ${isSettingsOpen ? 'hidden' : ''}`}>
        {/* Left Sidebar: Unified Direct Messages & Channels */}
        <Sidebar
          textChannels={textChannels}
          channelCalls={effectiveChannelCalls}
          friends={friends}
          incomingRequestsCount={friendshipsData.incoming?.length || 0}
          incomingRequests={friendshipsData.incoming || []}
          outgoingRequests={friendshipsData.outgoing || []}
          onFriendshipUpdated={loadFriendships}
          currentUserId={currentUserId}
          onOpenAddFriend={() => setIsAddFriendModalOpen(true)}
          onOpenCreateChannel={() => setModalOpen(true)}
          onCreateChannel={handleCreateChannel}
          activeChannel={activeChannel}
          activeDmUserId={activeDmUserId}
          onSelectChannel={handleSelectChannel}
          onSelectDm={handleSelectDm}
          currentUserProfile={activeUserProfile}
          onOpenSettings={openSettings}
          onLogout={() => setIsLogoutModalOpen(true)}
          onUpdateStatus={handleUpdateStatus}
          activeMessages={messages}
          activeCallChannelId={activeCallChannelId}
          isVoiceConnected={isConnected}
          isMuted={isMuted}
          isScreenSharing={isScreenSharing}
          onToggleMute={handleToggleMute}
          onToggleScreenShare={toggleScreenShare}
          onLeaveCall={handleLeaveCall}
          voiceMembers={voiceMembers}
          presences={presences}
        />

        {/* Column 3: Main Chat & In-Chat Voice Call Area */}
        <div className="flex-1 flex min-w-0 h-full relative overflow-hidden bg-transparent voys-glass-chat">
          <ChatArea
            activeChannel={activeChannel}
            channelData={matchedChannel}
            onUpdateChannel={handleUpdateChannel}
            onDeleteChannel={handleDeleteChannel}
            onLeaveChannel={handleLeaveChannel}
            channelExists={channelExists}
            onOpenCreateChannel={() => setModalOpen(true)}
            onOpenAddMember={() => setIsAddFriendModalOpen(true)}
            onOpenGroupAddMember={() => setIsAddMemberModalOpen(true)}
            friends={friends}
            incomingRequests={friendshipsData.incoming || []}
            outgoingRequests={friendshipsData.outgoing || []}
            onFriendshipUpdated={loadFriendships}
            onMemberAdded={handleMemberAdded}
            onMemberRemoved={handleMemberRemoved}
            isDmMode={isDm}
            activeDmFriend={activeDmFriend}
            onBackToChannels={handleBackToChannels}
            onOpenSettings={openSettings}
            onClearChat={handleClearActiveChat}
            clearMessages={clearMessages}
            // Universal In-Chat Voice Call Props (Steam-style joinable session)
            isCallActive={Boolean(activeChannel && (activeChannelCall?.active || isCurrentChannelCallConnected))}
            isInCall={isCurrentChannelCallConnected}
            callMembers={resolvedCallMembers}
            callState="active"
            isCaller={false}
            callInitiator={activeChannelCall?.initiator || null}
            targetUser={activeDmFriend}
            ringCount={1}
            maxRings={3}
            onCancelCall={handleLeaveCall}
            onAcceptCall={null}
            onDeclineCall={null}
            onStartCall={() => activeChannel && handleStartCall(activeChannel)}
            onLeaveCall={handleLeaveCall}
            onToggleDmCall={() => (isCurrentChannelCallConnected ? handleLeaveCall() : (activeChannel && handleStartCall(activeChannel)))}
            messages={visibleMessages}
            retention={retention}
            onSendMessage={sendMessage}
            onToggleReaction={toggleReaction}
            onDeleteMessage={deleteMessage}
            currentUser={activeUserProfile}
            channelMembers={liveChannelMembers}
            presences={presences}
            onTyping={setTyping}
            typingUsers={typingUsers}
            searchTerm={searchTerm}
            onSearchChange={setSearchTerm}
            isSidebarCollapsed={isSidebarCollapsed}
            onToggleSidebar={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
            onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
            // Screen Sharing
            activeScreenShare={activeScreenShare}
            availableScreenShares={availableScreenShares}
            onSelectScreenShare={selectScreenShare}
            onStartScreenShare={startScreenShare}
            onStopScreenShare={stopScreenShare}
            isScreenSharing={isScreenSharing}
            onToggleScreenShare={toggleScreenShare}
            // Voice Controls
            isConnected={isConnected}
            isMuted={isMuted}
            isDeafened={isDeafened}
            isSpeaking={isSpeaking}
            onToggleMute={handleToggleMute}
            onToggleDeafen={toggleDeafen}
            onDisconnect={handleLeaveCall}
            onConnect={() => handleStartCall(activeChannel)}
            peerAudioPrefs={peerAudioPrefs}
            onSetPeerVolume={handleSetPeerVolume}
            onTogglePeerMute={handleTogglePeerMute}
            onSelectDm={handleSelectDm}
            onAdminVoiceControl={handleAdminVoiceControl}
          />
        </div>
      </div>



      {/* Lazy-mounted Modals (rendered only when opened to avoid background DOM/effect overhead) */}
      <Suspense fallback={null}>
        {modalOpen && (
          <CreateChannelModal
            isOpen={modalOpen}
            onClose={() => setModalOpen(false)}
            onCreateChannel={handleCreateChannel}
          />
        )}

        {isSettingsOpen && (
          <SettingsModal
            onLogout={() => setIsLogoutModalOpen(true)}
            onUserDeleted={handleUserDeleted}
            voiceMonitorProps={{
              effectiveChannelCalls,
              presences,
              activeCallChannelId,
              isVoiceConnected: isConnected,
              voiceMembers,
              isMuted,
              isDeafened,
              isSpeaking,
              inputMode,
              isPttActive,
              peerAudioPrefs,
              onToggleMute: handleToggleMute,
              onToggleDeafen: toggleDeafen,
              onSetPeerVolume: handleSetPeerVolume,
              onTogglePeerMute: handleTogglePeerMute,
              onJoinVoiceSession: (targetChanId, opts) =>
                handleStartCall(targetChanId, { ...opts, explicitChannel: true }),
              onLeaveVoiceSession: handleLeaveCall,
              onAdminVoiceControl: handleAdminVoiceControl,
              onOpenGroupAsAdmin: handleOpenGroupAsAdmin,
              onOpenDmAsAdmin: handleOpenDmAsAdmin,
              onDeleteGroupAsAdmin: handleDeleteChannel,
              joinedChannelIds: textChannels.map((c) => c?.id).filter(Boolean),
            }}
          />
        )}

        {isLogoutModalOpen && (
          <LogoutConfirmModal
            isOpen={isLogoutModalOpen}
            onClose={() => setIsLogoutModalOpen(false)}
            onConfirm={handleLogout}
            userName={activeUserProfile?.name || 'Kullanıcı'}
          />
        )}

        {isAddFriendModalOpen && (
          <AddFriendModal
            isOpen={isAddFriendModalOpen}
            onClose={() => setIsAddFriendModalOpen(false)}
            currentUser={activeUserProfile}
            onFriendshipUpdated={loadFriendships}
            friends={friends}
            incomingRequests={friendshipsData.incoming}
            outgoingRequests={friendshipsData.outgoing}
          />
        )}

        {isAddMemberModalOpen && (
          <AddMemberModal
            isOpen={isAddMemberModalOpen}
            onClose={() => setIsAddMemberModalOpen(false)}
            activeChannel={activeChannel}
            channelName={
              activeChannel === 'home'
                ? 'Home'
                : (textChannels.find((c) => c.id === activeChannel)?.name ||
                  (typeof activeChannel === 'string' ? activeChannel.replace(/^text-/, '') : 'Sohbet'))
            }
            channelType="text"
            friends={friends}
            currentMembers={channelMembers}
            onMemberAdded={handleMemberAdded}
          />
        )}
      </Suspense>
    </div>
  );
}

function HomeRoute() {
  const { isAuthenticated, loading } = useAuth();

  // In native Tauri desktop app, always route directly to chat / auth
  if (isTauriEnvironment()) {
    return (
      <ProtectedRoute>
        <StanduppApp />
      </ProtectedRoute>
    );
  }

  if (loading) {
    return <LoadingScreen />;
  }

  // If user is already authenticated in web browser, directly go to StanduppApp
  if (isAuthenticated) {
    return (
      <ProtectedRoute>
        <StanduppApp />
      </ProtectedRoute>
    );
  }

  // Web guests get the beautiful Discord-like landing page
  return <LandingPage />;
}

function App() {
  return (
    <AuthProvider>
      <SettingsProvider>
        <Suspense fallback={<LoadingScreen />}>
          <Routes>
            {/* Public Landing & Download Page Routes */}
            <Route path="/download" element={<LandingPage />} />
            <Route path="/downloads" element={<LandingPage />} />
            <Route path="/landing" element={<LandingPage />} />

            {/* Public Auth Routes (Guest Only) */}
            <Route
              path="/login"
              element={
                <PublicRoute>
                  <AuthPage initialMode="login" />
                </PublicRoute>
              }
            />
            <Route
              path="/register"
              element={
                <PublicRoute>
                  <AuthPage initialMode="register" />
                </PublicRoute>
              }
            />
            <Route
              path="/forgot-password"
              element={
                <PublicRoute>
                  <AuthPage initialMode="forgot" />
                </PublicRoute>
              }
            />
            <Route
              path="/reset-password"
              element={<AuthPage initialMode="reset" />}
            />

            {/* Protected Application Routes */}
            <Route
              path="/channel/:channelId"
              element={
                <ProtectedRoute>
                  <StanduppApp />
                </ProtectedRoute>
              }
            />
            <Route
              path="/dm/:userId"
              element={
                <ProtectedRoute>
                  <StanduppApp />
                </ProtectedRoute>
              }
            />
            <Route
              path="/"
              element={<HomeRoute />}
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </SettingsProvider>
    </AuthProvider>
  );
}

export default App;
