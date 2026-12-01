import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  Activity,
  RefreshCw,
  Trash2,
  ShieldAlert,
  CheckCircle2,
  AlertTriangle,
  Wifi,
  WifiOff,
  ExternalLink,
  Search,
  Copy,
  X,
  Users,
  Database,
  HardDrive,
  Phone,
  PhoneOff,
  Mic,
  MicOff,
  Headphones,
  Volume1,
  VolumeX,
  LogIn,
  LogOut,
  MessageSquare,
  UserX,
} from 'lucide-react';
import { toast } from 'sonner';
import { dbService } from '../lib/supabase';
import { chatService } from '../services/chatService';
import { useAuth } from '../context/useAuth';
import { isProtectedAdminIdentity } from '../utils/userPurge';
import { buildAdminVoiceSessions, findUserVoiceSession } from '../utils/adminMonitor';
import { MAX_VOLUME_PERCENT, getVolumeSliderFillStyle } from '../utils/remoteAudioGain';

function formatBytes(bytes) {
  const num = Number(bytes) || 0;
  if (num === 0) return '0 B';
  const k = 1024;
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(num) / Math.log(k)));
  return `${(num / Math.pow(k, i)).toFixed(i === 0 ? 0 : 2)} ${units[i]}`;
}

function formatDateTr(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('tr-TR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function MetricRow({ icon: Icon, title, valueText, limitText }) {
  return (
    <div className="px-4 py-3 sm:py-3.5 flex items-center justify-between gap-4 hover:bg-white/[0.02] transition-colors">
      <div className="flex items-center space-x-3 min-w-0">
        <Icon size={18} className="text-white flex-shrink-0" />
        <div className="text-xs font-semibold text-white truncate">{title}</div>
      </div>

      <div className="flex-shrink-0 font-mono text-xs font-semibold text-white">
        {valueText} <span className="text-gray-500 font-normal">/ {limitText}</span>
      </div>
    </div>
  );
}

export const AdminMonitorTab = ({ onUserDeleted = null, voiceMonitorProps = null }) => {
  const { user: currentAuthUser } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [runningCleanup, setRunningCleanup] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [autoRefresh] = useState(true);
  const [userSearch, setUserSearch] = useState('');
  const [groupSearch, setGroupSearch] = useState('');
  const [voiceSearch, setVoiceSearch] = useState('');
  const [voiceFilter, setVoiceFilter] = useState('all'); // 'all' | 'dm' | 'group'
  const [groupsList, setGroupsList] = useState([]);
  const [subTab, setSubTab] = useState('voice'); // 'voice' | 'users' | 'groups'
  const [realtimeHealth, setRealtimeHealth] = useState(() => dbService.getRealtimeHealth?.() || { status: 'CONNECTING' });
  const [contextMenu, setContextMenu] = useState(null); // { x, y, user }
  const [groupContextMenu, setGroupContextMenu] = useState(null); // { x, y, group }
  const [deleteConfirmUser, setDeleteConfirmUser] = useState(null);
  const [deletingUserId, setDeletingUserId] = useState(null);
  const [deleteConfirmGroup, setDeleteConfirmGroup] = useState(null);
  const [deletingGroupId, setDeletingGroupId] = useState(null);
  const [confirmEndCallChanId, setConfirmEndCallChanId] = useState(null);
  const [joiningChannelId, setJoiningChannelId] = useState(null);
  const contextMenuRef = useRef(null);
  const groupContextMenuRef = useRef(null);

  const {
    effectiveChannelCalls = {},
    presences = {},
    activeCallChannelId = null,
    isVoiceConnected = false,
    voiceMembers = [],
    isMuted = false,
    isDeafened = false,
    peerAudioPrefs = {},
    onToggleMute = null,
    onToggleDeafen = null,
    onSetPeerVolume = null,
    onTogglePeerMute = null,
    onJoinVoiceSession = null,
    onLeaveVoiceSession = null,
    onAdminVoiceControl = null,
    onOpenGroupAsAdmin = null,
    onOpenDmAsAdmin = null,
    onDeleteGroupAsAdmin = null,
    joinedChannelIds = [],
  } = voiceMonitorProps || {};

  const joinedChannelIdSet = useMemo(
    () => new Set((joinedChannelIds || []).map((id) => String(id).toLowerCase())),
    [joinedChannelIds]
  );

  const handleJoinOrOpenGroup = useCallback(async (group, { stayInSettings = false } = {}) => {
    if (!group?.id || !onOpenGroupAsAdmin) return;
    try {
      const wasAdded = await onOpenGroupAsAdmin(group, { stayInSettings });
      if (wasAdded) {
        setGroupsList((prev) =>
          prev.map((item) =>
            item.id === group.id
              ? { ...item, member_count: (Number(item.member_count) || 0) + 1 }
              : item
          )
        );
        toast.success(`"${group.name}" grubuna yönetici olarak katıldınız.`);
      }
    } catch (err) {
      toast.error('Gruba katılınamadı', {
        description: err?.message || 'Lütfen tekrar deneyin.',
      });
    }
  }, [onOpenGroupAsAdmin]);

  const loadTelemetry = useCallback(async (isSilent = false) => {
    if (!isSilent) setLoading((prev) => (data ? prev : true));
    setRefreshing(true);
    setErrorMsg('');
    try {
      chatService.requestPresences?.();
      chatService.requestCallStatus?.();
      const [res, directGroups] = await Promise.all([
        dbService.fetchAdminTelemetry().catch((err) => {
          console.warn('fetchAdminTelemetry error:', err);
          return null;
        }),
        dbService.fetchAllGroupsForAdmin().catch(() => []),
      ]);
      if (res) setData(res);
      const groupsFromRes = res?.telemetry?.groups;
      if (Array.isArray(groupsFromRes) && groupsFromRes.length > 0) {
        setGroupsList(groupsFromRes);
      } else if (Array.isArray(directGroups)) {
        setGroupsList(directGroups);
      }
    } catch (err) {
      const msg = err?.message || 'Sistem verileri yüklenemedi.';
      setErrorMsg(msg);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [data]);

  useEffect(() => {
    loadTelemetry(false);
    const unsubHealth = dbService.subscribeRealtimeHealth?.((snap) => {
      setRealtimeHealth(snap);
    });
    return () => unsubHealth?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!autoRefresh) return undefined;
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      loadTelemetry(true);
    }, 30000);
    return () => clearInterval(timer);
  }, [autoRefresh, loadTelemetry]);

  useEffect(() => {
    if (!contextMenu && !groupContextMenu) return undefined;
    const handlePointerDown = (e) => {
      if (contextMenuRef.current && contextMenuRef.current.contains(e.target)) return;
      if (groupContextMenuRef.current && groupContextMenuRef.current.contains(e.target)) return;
      setContextMenu(null);
      setGroupContextMenu(null);
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setContextMenu(null);
        setGroupContextMenu(null);
      }
    };
    const closeMenus = () => {
      setContextMenu(null);
      setGroupContextMenu(null);
    };
    window.addEventListener('mousedown', handlePointerDown, true);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', closeMenus);
    window.addEventListener('scroll', closeMenus, true);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', closeMenus);
      window.removeEventListener('scroll', closeMenus, true);
    };
  }, [contextMenu, groupContextMenu]);

  useEffect(() => {
    if (!deleteConfirmUser && !deleteConfirmGroup) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (!deletingUserId) setDeleteConfirmUser(null);
        if (!deletingGroupId) setDeleteConfirmGroup(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [deleteConfirmUser, deletingUserId, deleteConfirmGroup, deletingGroupId]);

  const handleRowContextMenu = useCallback((e, targetUser) => {
    e.preventDefault();
    e.stopPropagation();
    setGroupContextMenu(null);
    const menuWidth = 240;
    const menuHeight = 250;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
    const x = Math.max(8, Math.min(e.clientX, vw - menuWidth - 8));
    const y = Math.max(8, Math.min(e.clientY, vh - menuHeight - 8));
    setContextMenu({ x, y, user: targetUser });
  }, []);

  const handleGroupRowContextMenu = useCallback((e, targetGroup) => {
    e.preventDefault();
    e.stopPropagation();
    setContextMenu(null);
    const menuWidth = 236;
    const menuHeight = 220;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
    const x = Math.max(8, Math.min(e.clientX, vw - menuWidth - 8));
    const y = Math.max(8, Math.min(e.clientY, vh - menuHeight - 8));
    setGroupContextMenu({ x, y, group: targetGroup });
  }, []);

  const handleCopyText = useCallback(async (text, label) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(String(text));
      toast.success(`${label} kopyalandı.`);
    } catch {
      toast.error(`${label} kopyalanamadı.`);
    } finally {
      setContextMenu(null);
      setGroupContextMenu(null);
    }
  }, []);

  const handleConfirmDeleteUser = useCallback(async () => {
    const target = deleteConfirmUser;
    if (!target?.id || deletingUserId) return;
    if (isProtectedAdminIdentity(target)) {
      toast.error('Ana yönetici hesabı silinemez.');
      setDeleteConfirmUser(null);
      return;
    }

    setDeletingUserId(target.id);
    try {
      const res = await dbService.deleteUserAccount(target.id);
      chatService.broadcastAccountDeleted(target.id);
      onUserDeleted?.(target.id);

      setData((prev) => {
        if (!prev) return prev;
        const nextUsers = Array.isArray(prev.users)
          ? prev.users.filter((item) => item.id !== target.id)
          : [];
        const prevTelemetry = prev.telemetry || {};
        const prevAuth = prevTelemetry.auth || {};
        const prevDb = prevTelemetry.database || {};
        return {
          ...prev,
          users: nextUsers,
          telemetry: {
            ...prevTelemetry,
            auth: {
              ...prevAuth,
              total_users: Math.max(0, (Number(prevAuth.total_users) || nextUsers.length) - 1),
            },
            database: {
              ...prevDb,
              profiles: Math.max(0, (Number(prevDb.profiles) || nextUsers.length) - 1),
            },
          },
        };
      });

      setDeleteConfirmUser(null);
      const dmCount = res?.deletedCounts?.directMessages ?? 0;
      const msgCount = res?.deletedCounts?.channelMessages ?? 0;
      const storageCount = res?.deletedStorageObjects ?? 0;
      toast.success(`@${target.username || target.display_name} kalıcı olarak silindi`, {
        description: `Auth, profil, ${dmCount} DM, ${msgCount} kanal mesajı ve ${storageCount} Storage dosyası kaldırıldı.`,
      });
      await loadTelemetry(true);
    } catch (err) {
      toast.error('Kullanıcı silinemedi', {
        description: err?.message || 'Silme işlemi sırasında beklenmeyen bir hata oluştu.',
      });
    } finally {
      setDeletingUserId(null);
    }
  }, [deleteConfirmUser, deletingUserId, loadTelemetry, onUserDeleted]);

  const handleConfirmDeleteGroup = useCallback(async () => {
    const target = deleteConfirmGroup;
    if (!target?.id || deletingGroupId) return;
    setDeletingGroupId(target.id);
    try {
      if (onDeleteGroupAsAdmin) {
        await onDeleteGroupAsAdmin(target.id);
      } else {
        await dbService.deleteChannel(target.id);
      }
      setGroupsList((prev) => prev.filter((g) => g.id !== target.id));
      setData((prev) => {
        if (!prev?.telemetry?.groups) return prev;
        return {
          ...prev,
          telemetry: {
            ...prev.telemetry,
            groups: prev.telemetry.groups.filter((g) => g.id !== target.id),
          },
        };
      });
      toast.success(`"${target.name}" grubu kalıcı olarak silindi.`);
      setDeleteConfirmGroup(null);
      await loadTelemetry(true);
    } catch (err) {
      toast.error('Grup silinemedi', {
        description: err?.message || 'Grup silinirken bir hata oluştu.',
      });
    } finally {
      setDeletingGroupId(null);
    }
  }, [deleteConfirmGroup, deletingGroupId, onDeleteGroupAsAdmin, loadTelemetry]);

  const handleManualCleanup = async () => {
    setRunningCleanup(true);
    try {
      const res = await dbService.runStorageCleanupNow({ maxAgeHours: 48, dryRun: false });
      const totalDeleted = (res?.deletedChatFiles || 0) + (res?.deletedOldAvatars || 0);
      toast.success(
        totalDeleted > 0
          ? `Temizlik tamamlandı: ${res.deletedChatFiles || 0} sohbet dosyası, ${res.deletedOldAvatars || 0} eski avatar silindi.`
          : 'Temizlik tamamlandı: 48 saati aşan silinecek dosya bulunmadı.'
      );
      await loadTelemetry(true);
    } catch (err) {
      toast.error(err?.message || 'Temizlik çalıştırılamadı.');
    } finally {
      setRunningCleanup(false);
    }
  };

  const handleJoinSession = useCallback(async (session, { startMuted = false } = {}) => {
    if (!session?.channelId || !onJoinVoiceSession || joiningChannelId) return;
    setJoiningChannelId(session.channelId);
    try {
      await onJoinVoiceSession(session.channelId, { startMuted });
      toast.success(
        startMuted ? 'Sesli sohbete sessiz katıldınız' : 'Sesli sohbete katıldınız',
        { description: session.title }
      );
    } catch (err) {
      toast.error('Sesli sohbete katılınamadı', {
        description: err?.message || 'Bağlantı kurulamadı.',
      });
    } finally {
      setJoiningChannelId(null);
    }
  }, [onJoinVoiceSession, joiningChannelId]);

  const users = useMemo(() => {
    const list = data?.users || [];
    const q = userSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter((u) =>
      [u.username, u.display_name, u.email, u.id]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }, [data?.users, userSearch]);

  const effectiveGroups = useMemo(() => {
    const fromState = Array.isArray(groupsList) ? groupsList : [];
    if (fromState.length > 0) return fromState;
    const fromTelemetry = Array.isArray(data?.telemetry?.groups) ? data.telemetry.groups : [];
    return fromTelemetry;
  }, [groupsList, data?.telemetry?.groups]);

  const filteredGroups = useMemo(() => {
    const q = groupSearch.trim().toLowerCase();
    if (!q) return effectiveGroups;
    return effectiveGroups.filter((g) => {
      const cleanId = String(g.id || '').replace(/^(text-|voice-)/i, '');
      return [g.name, g.id, cleanId, `#${cleanId}`, g.creator_name, g.creator_username]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [effectiveGroups, groupSearch]);

  const liveVoiceSessions = useMemo(() => {
    return buildAdminVoiceSessions({
      effectiveChannelCalls,
      presences,
      users: data?.users || [],
      groups: effectiveGroups,
      voiceMembers,
      activeCallChannelId,
      isVoiceConnected,
      currentUserId: currentAuthUser?.id || null,
    });
  }, [
    effectiveChannelCalls,
    presences,
    data?.users,
    effectiveGroups,
    voiceMembers,
    activeCallChannelId,
    isVoiceConnected,
    currentAuthUser?.id,
  ]);

  const dmVoiceCount = useMemo(
    () => liveVoiceSessions.filter((s) => s.type === 'dm').length,
    [liveVoiceSessions]
  );
  const groupVoiceCount = useMemo(
    () => liveVoiceSessions.filter((s) => s.type === 'group').length,
    [liveVoiceSessions]
  );
  const totalVoiceParticipants = useMemo(
    () => liveVoiceSessions.reduce((sum, s) => sum + (s.participantCount || 0), 0),
    [liveVoiceSessions]
  );

  const filteredVoiceSessions = useMemo(() => {
    let list = liveVoiceSessions;
    if (voiceFilter === 'dm') {
      list = list.filter((s) => s.type === 'dm');
    } else if (voiceFilter === 'group') {
      list = list.filter((s) => s.type === 'group');
    }
    const q = voiceSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter((s) => {
      if (s.title?.toLowerCase().includes(q)) return true;
      if (s.channelId?.toLowerCase().includes(q)) return true;
      return s.participants?.some((p) =>
        [p.name, p.display_name, p.username, p.id]
          .filter(Boolean)
          .some((val) => String(val).toLowerCase().includes(q))
      );
    });
  }, [liveVoiceSessions, voiceFilter, voiceSearch]);

  const telemetry = data?.telemetry || {};
  const dbInfo = telemetry.database || {};
  const authInfo = telemetry.auth || {};
  const storageInfo = telemetry.storage || {};

  const isRtHealthy = realtimeHealth?.status === 'CONNECTED';
  const contextUserVoiceSession = contextMenu?.user
    ? findUserVoiceSession(contextMenu.user.id, liveVoiceSessions)
    : null;

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Üst Başlık ve Kontroller */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
        <div>
          <h3 className="text-base font-bold text-white">Sistem &amp; İzleme</h3>
          <p className="text-[11px] text-gray-400 mt-0.5">
            Uygulama telemetrisi, canlı kişisel/grup sesli sohbet izleme ve tam yönetici kontrolü.
          </p>
        </div>

        <div className="flex items-center space-x-2">
          <button
            type="button"
            onClick={() => loadTelemetry(true)}
            disabled={refreshing}
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600/25 hover:bg-indigo-600/40 text-indigo-200 border border-indigo-500/40 transition disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
            <span>Yenile</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-start space-x-2 text-xs text-rose-200">
          <AlertTriangle size={16} className="text-rose-400 flex-shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Sistem & Veritabanı İzleme (Satır Düzeni) */}
      <div className="rounded-xl border border-white/10 bg-[#111115] divide-y divide-white/5 overflow-hidden">
        {/* Satır 1: Realtime Bağlantı Durumu */}
        <div className="px-4 py-3 sm:py-3.5 flex items-center justify-between gap-4 hover:bg-white/[0.02] transition-colors">
          <div className="flex items-center space-x-3 min-w-0">
            {isRtHealthy ? (
              <Wifi size={18} className="text-white flex-shrink-0" />
            ) : (
              <WifiOff size={18} className="text-white flex-shrink-0" />
            )}
            <div className="text-xs font-semibold text-white truncate">Realtime Bağlantı Durumu</div>
          </div>
          <div className="flex-shrink-0">
            <span className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
              isRtHealthy
                ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
            }`}>
              {isRtHealthy ? 'Bağlı' : (realtimeHealth?.status || 'Bağlantı Yok')}
            </span>
          </div>
        </div>

        {/* Satır 2: Canlı Sesli Sohbetler (Anlık) */}
        <div className="px-4 py-3 sm:py-3.5 flex items-center justify-between gap-4 hover:bg-white/[0.02] transition-colors">
          <div className="flex items-center space-x-3 min-w-0">
            <Phone size={18} className={liveVoiceSessions.length > 0 ? 'text-emerald-400 flex-shrink-0' : 'text-white flex-shrink-0'} />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white truncate">Aktif Sesli Sohbetler (Anlık)</div>
              {liveVoiceSessions.length > 0 && (
                <div className="text-[10px] text-gray-400 truncate">
                  {dmVoiceCount} kişisel (DM) · {groupVoiceCount} grup · {totalVoiceParticipants} kişi seste
                </div>
              )}
            </div>
          </div>
          <div className="flex items-center space-x-2 flex-shrink-0">
            <span className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border inline-flex items-center space-x-1.5 ${
              liveVoiceSessions.length > 0
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                : 'bg-white/5 text-gray-400 border-white/10'
            }`}>
              {liveVoiceSessions.length > 0 && (
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              )}
              <span>{liveVoiceSessions.length} aktif</span>
            </span>
            {subTab !== 'voice' && (
              <button
                type="button"
                onClick={() => setSubTab('voice')}
                className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-indigo-600/25 hover:bg-indigo-600/40 text-indigo-200 border border-indigo-500/40 transition cursor-pointer"
              >
                Görüntüle
              </button>
            )}
          </div>
        </div>

        {/* Satır 3: Veritabanı Alanı */}
        <MetricRow
          icon={Database}
          title="Veritabanı Alanı"
          valueText={data ? formatBytes(dbInfo.size_bytes) : '—'}
          limitText={formatBytes(dbInfo.limit_bytes || 524288000)}
        />

        {/* Satır 4: Storage Depolama */}
        <MetricRow
          icon={HardDrive}
          title="Storage Depolama"
          valueText={data ? formatBytes(storageInfo.total_bytes) : '—'}
          limitText={formatBytes(storageInfo.limit_bytes || 1073741824)}
        />

        {/* Satır 5: 30 Günlük Aktif Kullanıcı (MAU) */}
        <MetricRow
          icon={Users}
          title="30 Günlük Aktif Kullanıcı (MAU)"
          valueText={data ? String(authInfo.mau_30d ?? 0) : '—'}
          limitText={(authInfo.mau_limit || 50000).toLocaleString('tr-TR')}
        />

        {/* Satır 6: Aktif DB Bağlantıları */}
        <MetricRow
          icon={Activity}
          title="Aktif DB Bağlantıları"
          valueText={data ? String(dbInfo.active_connections ?? 0) : '—'}
          limitText={String(dbInfo.max_connections || 60)}
        />

        {/* Satır 7: 2 Günlük Otomatik Depolama Temizliği */}
        <div className="px-4 py-3 sm:py-3.5 flex items-center justify-between gap-4 hover:bg-white/[0.02] transition-colors">
          <div className="flex items-center space-x-3 min-w-0">
            <Trash2 size={18} className="text-white flex-shrink-0" />
            <div className="text-xs font-semibold text-white truncate">2 Günlük Otomatik Depolama Temizliği</div>
          </div>
          <div className="flex-shrink-0">
            <button
              type="button"
              onClick={handleManualCleanup}
              disabled={runningCleanup}
              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 border border-rose-500/30 transition disabled:opacity-50 cursor-pointer"
            >
              <Trash2 size={12} />
              <span>{runningCleanup ? 'Temizleniyor...' : 'Temizliği Şimdi Çalıştır'}</span>
            </button>
          </div>
        </div>

        {/* Satır 8: Egress & Realtime Kotası */}
        <div className="px-4 py-3 sm:py-3.5 flex items-center justify-between gap-4 hover:bg-white/[0.02] transition-colors">
          <div className="flex items-center space-x-3 min-w-0">
            <ExternalLink size={18} className="text-white flex-shrink-0" />
            <div className="text-xs font-semibold text-white truncate">Egress (5 GB) &amp; Realtime Kotası</div>
          </div>
          <div className="flex-shrink-0">
            <a
              href="https://supabase.com/dashboard/project/kdxwyvommyyvtzpzmsbm/settings/billing/usage"
              target="_blank"
              rel="noreferrer"
              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/30 transition"
            >
              <span>Supabase Dashboard</span>
              <ExternalLink size={12} />
            </a>
          </div>
        </div>
      </div>

      {/* Alt Sekmeler: Canlı Sesli Sohbetler / Üyeler / Gruplar */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-white/10 pb-2">
        <button
          type="button"
          onClick={() => setSubTab('voice')}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition inline-flex items-center space-x-1.5 cursor-pointer ${
            subTab === 'voice'
              ? 'bg-emerald-600/25 text-white border border-emerald-500/40'
              : 'text-gray-400 hover:text-white bg-white/[0.03] border border-transparent'
          }`}
        >
          {liveVoiceSessions.length > 0 && (
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
          )}
          <span>Canlı Sesli Sohbetler</span>
          <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
            liveVoiceSessions.length > 0
              ? 'bg-emerald-500/20 text-emerald-300'
              : 'bg-white/5 text-gray-400'
          }`}>
            {liveVoiceSessions.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('users')}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition inline-flex items-center space-x-1.5 cursor-pointer ${
            subTab === 'users'
              ? 'bg-indigo-600/30 text-white border border-indigo-500/40'
              : 'text-gray-400 hover:text-white bg-white/[0.03] border border-transparent'
          }`}
        >
          <span>Kayıtlı Üyeler</span>
          {data?.users && (
            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-white/5 text-gray-300">
              {data.users.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setSubTab('groups')}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition inline-flex items-center space-x-1.5 cursor-pointer ${
            subTab === 'groups'
              ? 'bg-indigo-600/30 text-white border border-indigo-500/40'
              : 'text-gray-400 hover:text-white bg-white/[0.03] border border-transparent'
          }`}
        >
          <span>Kurulan Gruplar</span>
          {effectiveGroups.length > 0 && (
            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-white/5 text-gray-300">
              {effectiveGroups.length}
            </span>
          )}
        </button>
      </div>

      {/* SEKME 1: Canlı Sesli Sohbetler (Kişisel DM + Grup) */}
      {subTab === 'voice' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
              <input
                type="text"
                value={voiceSearch}
                onChange={(e) => setVoiceSearch(e.target.value)}
                placeholder="Katılımcı, kullanıcı adı veya grup ara..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#111115] border border-white/10 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-emerald-500/50"
              />
            </div>

            <div className="flex items-center space-x-1 bg-[#111115] border border-white/10 rounded-xl p-1">
              {[
                { id: 'all', label: `Tümü (${liveVoiceSessions.length})` },
                { id: 'dm', label: `Kişisel (${dmVoiceCount})` },
                { id: 'group', label: `Gruplar (${groupVoiceCount})` },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setVoiceFilter(f.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                    voiceFilter === f.id
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                      : 'text-gray-400 hover:text-white border border-transparent'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {filteredVoiceSessions.length === 0 ? (
            <div className="rounded-xl border border-white/10 bg-[#0e0e12] p-8 text-center space-y-2">
              <div className="w-11 h-11 rounded-2xl bg-white/[0.04] border border-white/10 flex items-center justify-center mx-auto text-gray-400">
                <Phone size={20} />
              </div>
              <div className="text-xs font-semibold text-gray-200">
                {voiceSearch || voiceFilter !== 'all'
                  ? 'Filtreye uygun aktif sesli sohbet bulunamadı.'
                  : 'Şu anda aktif bir sesli sohbet bulunmuyor.'}
              </div>
              <p className="text-[11px] text-gray-500 max-w-md mx-auto">
                Kullanıcılar kişisel (DM) veya grup sesli sohbeti başlattığında burada anlık olarak görünür; doğrudan katılabilir veya yönetebilirsiniz.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredVoiceSessions.map((session) => {
                const isJoiningThis = joiningChannelId === session.channelId;
                const isEndConfirming = confirmEndCallChanId === session.channelId;

                return (
                  <div
                    key={session.canonicalId || session.channelId}
                    className={`rounded-xl border p-4 space-y-3 transition-colors ${
                      session.isSelfConnected
                        ? 'bg-emerald-500/[0.05] border-emerald-500/35'
                        : 'bg-[#0e0e12] border-white/10 hover:border-white/20'
                    }`}
                  >
                    {/* Session Header */}
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider border ${
                            session.type === 'dm'
                              ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                              : 'bg-purple-500/15 text-purple-300 border-purple-500/30'
                          }`}>
                            {session.type === 'dm' ? 'Kişisel Sesli Sohbet (DM)' : 'Grup Sesli Sohbeti'}
                          </span>
                          <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-md bg-white/5 border border-white/10 text-[10px] font-semibold text-gray-300">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                            <span>{session.participantCount} kişi seste</span>
                          </span>
                          {session.isSelfConnected && (
                            <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-500/40 text-[10px] font-bold text-emerald-300">
                              Bağlısınız
                            </span>
                          )}
                        </div>
                        <div className="text-sm font-bold text-white truncate">
                          {session.title}
                        </div>
                      </div>

                      {/* Session Action Buttons */}
                      <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
                        {session.isSelfConnected ? (
                          <>
                            <button
                              type="button"
                              onClick={() => onToggleMute?.()}
                              className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                                isMuted
                                  ? 'bg-rose-500/20 text-rose-200 border-rose-500/40 hover:bg-rose-500/30'
                                  : 'bg-white/10 text-white border-white/15 hover:bg-white/15'
                              }`}
                            >
                              {isMuted ? <MicOff size={13} /> : <Mic size={13} />}
                              <span>{isMuted ? 'Mikrofonu Aç' : 'Mikrofonu Kapat'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onToggleDeafen?.()}
                              className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                                isDeafened
                                  ? 'bg-amber-500/20 text-amber-200 border-amber-500/40 hover:bg-amber-500/30'
                                  : 'bg-white/10 text-white border-white/15 hover:bg-white/15'
                              }`}
                            >
                              <Headphones size={13} />
                              <span>{isDeafened ? 'Sağırlaştırmayı Kapat' : 'Sağırlaştır'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onLeaveVoiceSession?.()}
                              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white transition cursor-pointer"
                            >
                              <LogOut size={13} />
                              <span>Ayrıl</span>
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={Boolean(joiningChannelId)}
                              onClick={() => handleJoinSession(session, { startMuted: false })}
                              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition disabled:opacity-50 cursor-pointer"
                            >
                              <LogIn size={13} />
                              <span>{isJoiningThis ? 'Bağlanıyor...' : 'Sese Katıl'}</span>
                            </button>
                            <button
                              type="button"
                              disabled={Boolean(joiningChannelId)}
                              onClick={() => handleJoinSession(session, { startMuted: true })}
                              title="Mikrofon kapalı olarak dinleyici gibi katıl"
                              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600/25 hover:bg-indigo-600/40 text-indigo-200 border border-indigo-500/40 transition disabled:opacity-50 cursor-pointer"
                            >
                              <MicOff size={13} />
                              <span>Sessiz Katıl</span>
                            </button>
                          </>
                        )}

                        {session.type === 'group' && session.group && onOpenGroupAsAdmin && (
                          <button
                            type="button"
                            onClick={() => onOpenGroupAsAdmin(session.group)}
                            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/5 hover:bg-white/10 text-gray-200 border border-white/10 transition cursor-pointer"
                          >
                            <MessageSquare size={13} />
                            <span>Grubu Aç</span>
                          </button>
                        )}

                        {onAdminVoiceControl && (
                          <button
                            type="button"
                            onClick={() => {
                              if (!isEndConfirming) {
                                setConfirmEndCallChanId(session.channelId);
                                return;
                              }
                              onAdminVoiceControl({
                                action: 'end_call',
                                channelId: session.channelId,
                              });
                              setConfirmEndCallChanId(null);
                              toast.success('Sesli sohbet sonlandırıldı.');
                            }}
                            onBlur={() => {
                              if (isEndConfirming) setConfirmEndCallChanId(null);
                            }}
                            className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                              isEndConfirming
                                ? 'bg-rose-600 text-white border-rose-500'
                                : 'bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 border-rose-500/30'
                            }`}
                            title="Bu sesli görüşmeyi yönetici yetkisiyle sonlandır"
                          >
                            <PhoneOff size={13} />
                            <span>{isEndConfirming ? 'Sonlandırmayı Onayla' : 'Sonlandır'}</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Participants List */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-1">
                      {session.participants.map((p) => {
                        const isSelfParticipant = Boolean(
                          currentAuthUser?.id && String(p.id).toLowerCase() === String(currentAuthUser.id).toLowerCase()
                        );
                        const pref = (p.id && peerAudioPrefs[String(p.id)]) ||
                          (p.peerId && peerAudioPrefs[String(p.peerId)]) ||
                          { volume: 100, muted: false };
                        const pVolume = typeof pref.volume === 'number' ? pref.volume : 100;
                        const pLocallyMuted = Boolean(pref.muted || pVolume === 0);
                        const canKickFromVoice = Boolean(
                          !isSelfParticipant &&
                          !isProtectedAdminIdentity(p) &&
                          onAdminVoiceControl
                        );

                        return (
                          <div
                            key={p.id || p.peerId}
                            className={`rounded-xl border px-3 py-2.5 flex flex-col gap-2 ${
                              p.isSpeaking && !p.isMuted && !p.isDeafened
                                ? 'bg-emerald-500/[0.06] border-emerald-500/35'
                                : 'bg-white/[0.02] border-white/10'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center space-x-2.5 min-w-0">
                                {p.avatar ? (
                                  <img
                                    src={p.avatar}
                                    alt={p.name}
                                    className={`w-8 h-8 rounded-full object-cover flex-shrink-0 border ${
                                      p.isSpeaking && !p.isMuted && !p.isDeafened
                                        ? 'border-emerald-400 ring-2 ring-emerald-400/40'
                                        : 'border-white/15'
                                    }`}
                                  />
                                ) : (
                                  <div
                                    className={`w-8 h-8 rounded-full bg-indigo-500/20 text-indigo-300 flex items-center justify-center font-bold text-xs flex-shrink-0 border ${
                                      p.isSpeaking && !p.isMuted && !p.isDeafened
                                        ? 'border-emerald-400 ring-2 ring-emerald-400/40'
                                        : 'border-white/15'
                                    }`}
                                  >
                                    {(p.name || p.username || '?')[0].toLocaleUpperCase('tr-TR')}
                                  </div>
                                )}

                                <div className="min-w-0">
                                  <div className="flex items-center space-x-1.5">
                                    <span className="text-xs font-semibold text-white truncate">
                                      {p.name}
                                    </span>
                                    {isSelfParticipant && (
                                      <span className="text-[10px] text-emerald-400 font-semibold">(Sen)</span>
                                    )}
                                    {p.isAdmin && (
                                      <span className="px-1.5 py-0.2 rounded text-[9px] bg-amber-500/20 text-amber-300 border border-amber-500/30">
                                        ADMIN
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex items-center space-x-1.5 text-[10px] text-gray-400">
                                    {p.username && <span className="font-mono">@{p.username}</span>}
                                    <span>·</span>
                                    <span className={
                                      p.isDeafened || p.isMuted
                                        ? 'text-rose-400'
                                        : p.isSpeaking
                                          ? 'text-emerald-400 font-semibold'
                                          : 'text-gray-400'
                                    }>
                                      {p.isDeafened
                                        ? 'Sağırlaştırıldı'
                                        : p.isMuted
                                          ? 'Mikrofon Kapalı'
                                          : p.isSpeaking
                                            ? 'Konuşuyor'
                                            : 'Seste'}
                                    </span>
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center space-x-1 flex-shrink-0">
                                {session.isSelfConnected && !isSelfParticipant && onTogglePeerMute && (
                                  <button
                                    type="button"
                                    onClick={() => onTogglePeerMute(p)}
                                    title={pLocallyMuted ? 'Sesini Aç (Lokal)' : 'Sesini Kapat (Lokal)'}
                                    className={`p-1.5 rounded-lg border transition cursor-pointer ${
                                      pLocallyMuted
                                        ? 'bg-rose-500/20 text-rose-300 border-rose-500/30'
                                        : 'bg-white/5 text-gray-300 border-white/10 hover:bg-white/10'
                                    }`}
                                  >
                                    {pLocallyMuted ? <VolumeX size={13} /> : <Volume1 size={13} />}
                                  </button>
                                )}

                                {canKickFromVoice && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onAdminVoiceControl({
                                        action: 'kick_user',
                                        channelId: session.channelId,
                                        targetUserId: p.id,
                                      });
                                      toast.success(`${p.name} sesli sohbetten çıkarıldı.`);
                                    }}
                                    title="Kullanıcıyı sesli sohbetten çıkar"
                                    className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 border border-rose-500/30 transition cursor-pointer"
                                  >
                                    <UserX size={13} />
                                  </button>
                                )}
                              </div>
                            </div>

                            {session.isSelfConnected && !isSelfParticipant && onSetPeerVolume && (
                              <div className="flex items-center space-x-2 pt-0.5">
                                <input
                                  type="range"
                                  min={0}
                                  max={MAX_VOLUME_PERCENT}
                                  step={1}
                                  value={pLocallyMuted ? 0 : pVolume}
                                  onChange={(e) => onSetPeerVolume(p, Number(e.target.value))}
                                  className="flex-1 h-1.5 rounded-lg appearance-none cursor-pointer accent-emerald-400"
                                  style={{
                                    background: getVolumeSliderFillStyle(
                                      pLocallyMuted ? 0 : pVolume,
                                      MAX_VOLUME_PERCENT
                                    ),
                                  }}
                                />
                                <span className="text-[10px] font-mono text-gray-400 w-9 text-right tabular-nums">
                                  {pLocallyMuted ? '0%' : `%${pVolume}`}
                                </span>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SEKME 2: Kayıtlı Üyeler */}
      {subTab === 'users' && (
        loading && !data ? (
          <div className="py-10 flex items-center justify-center space-x-2 text-xs text-gray-400">
            <RefreshCw size={15} className="animate-spin text-indigo-400" />
            <span>Supabase kullanıcı verileri yükleniyor...</span>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Kullanıcı adı, e-posta veya ID ara..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#111115] border border-white/10 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-indigo-500/50"
              />
            </div>

            <div className="rounded-xl border border-white/10 overflow-x-auto bg-[#0e0e12]">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-[10px] uppercase tracking-wider text-gray-400 bg-white/[0.02]">
                    <th className="py-2.5 px-3">Kullanıcı</th>
                    <th className="py-2.5 px-3">Anlık Durum</th>
                    <th className="py-2.5 px-3">E-posta</th>
                    <th className="py-2.5 px-3">Kayıt Tarihi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {users.map((u) => {
                    const isContextTarget = contextMenu?.user?.id === u.id;
                    const isBeingDeleted = deletingUserId === u.id;
                    const livePresence = presences?.[u.id] || presences?.[String(u.id).toLowerCase()];
                    const isOnlineNow = Boolean(
                      livePresence &&
                      livePresence.isOnline !== false &&
                      livePresence.status !== 'offline' &&
                      livePresence.status !== 'invisible'
                    );
                    const userVoiceSession = findUserVoiceSession(u.id, liveVoiceSessions);

                    return (
                      <tr
                        key={u.id}
                        onContextMenu={(e) => handleRowContextMenu(e, u)}
                        title="Sağ tıklayarak kullanıcı işlemleri menüsünü açın"
                        className={`cursor-context-menu transition-colors select-none ${isBeingDeleted
                            ? 'opacity-50 bg-rose-500/10'
                            : isContextTarget
                              ? 'bg-indigo-500/10 ring-1 ring-inset ring-indigo-500/30'
                              : 'hover:bg-white/[0.03]'
                          }`}
                      >
                        <td className="py-2.5 px-3">
                          <div className="flex items-center space-x-2">
                            {u.avatar_url ? (
                              <img src={u.avatar_url} alt={u.username} className="w-7 h-7 rounded-full object-cover border border-white/10" />
                            ) : (
                              <div className="w-7 h-7 rounded-full bg-indigo-500/20 text-indigo-300 flex items-center justify-center font-bold text-[11px]">
                                {(u.display_name || u.username || '?')[0].toLocaleUpperCase('tr-TR')}
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="font-semibold text-white flex items-center space-x-1">
                                <span className="truncate max-w-[130px]">{u.display_name}</span>
                                {u.is_admin && (
                                  <span className="px-1.5 py-0.2 rounded text-[9px] bg-amber-500/20 text-amber-300 border border-amber-500/30">
                                    ADMIN
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-gray-500 font-mono">@{u.username}</div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          {userVoiceSession ? (
                            <button
                              type="button"
                              onClick={() => handleJoinSession(userVoiceSession)}
                              className="inline-flex items-center space-x-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25 transition cursor-pointer"
                              title={`${userVoiceSession.title} — Katılmak için tıklayın`}
                            >
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                              <span>Seste ({userVoiceSession.type === 'dm' ? 'DM' : 'Grup'})</span>
                            </button>
                          ) : isOnlineNow ? (
                            <span className="inline-flex items-center space-x-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                              <span>Çevrimiçi</span>
                            </span>
                          ) : (
                            <span className="text-[11px] text-gray-500">Çevrimdışı</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-gray-300 font-mono text-[11px]">
                          <div className="flex items-center space-x-1.5">
                            <span>{u.email || '—'}</span>
                            {u.email_confirmed_at && (
                              <CheckCircle2 size={12} className="text-emerald-400 flex-shrink-0" title="E-posta doğrulandı" />
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-gray-400 font-mono text-[11px] whitespace-nowrap">
                          {formatDateTr(u.created_at)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {/* SEKME 3: Kurulan Gruplar */}
      {subTab === 'groups' && (
        <div className="space-y-3">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
            <input
              type="text"
              value={groupSearch}
              onChange={(e) => setGroupSearch(e.target.value)}
              placeholder="Grup adı veya ID ara..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#111115] border border-white/10 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-indigo-500/50"
            />
          </div>

          <div className="rounded-xl border border-white/10 overflow-x-auto bg-[#0e0e12]">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/10 text-[10px] uppercase tracking-wider text-gray-400 bg-white/[0.02]">
                  <th className="py-2.5 px-3">Grup Adı</th>
                  <th className="py-2.5 px-3">Oluşturan</th>
                  <th className="py-2.5 px-3">Üye Sayısı</th>
                  <th className="py-2.5 px-3">Kurulma Tarihi</th>
                  <th className="py-2.5 px-3 text-right">Yönetim</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {filteredGroups.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-gray-500 text-xs">
                      {groupSearch ? 'Aramaya uygun grup bulunamadı.' : 'Henüz kurulmuş bir grup bulunmuyor.'}
                    </td>
                  </tr>
                ) : (
                  filteredGroups.map((g) => {
                    const groupVoice = liveVoiceSessions.find(
                      (s) => s.type === 'group' && (s.channelId === g.id || s.group?.id === g.id)
                    );
                    const isAdminMember = joinedChannelIdSet.has(String(g.id).toLowerCase());
                    return (
                      <tr
                        key={g.id}
                        onContextMenu={(e) => handleGroupRowContextMenu(e, g)}
                        title="Sağ tıklayarak grup işlemlerini açın"
                        className="hover:bg-white/[0.03] transition-colors select-none cursor-context-menu"
                      >
                        <td className="py-2.5 px-3">
                          <div className="flex items-center space-x-2.5">
                            {g.avatar_url ? (
                              <img
                                src={g.avatar_url}
                                alt={g.name}
                                className="w-8 h-8 rounded-full object-cover border border-white/10 flex-shrink-0"
                              />
                            ) : (
                              <div className="w-8 h-8 rounded-full bg-gradient-to-br from-indigo-500/20 to-purple-500/20 border border-white/10 text-indigo-300 flex items-center justify-center font-bold text-xs flex-shrink-0">
                                <Users size={14} className="text-indigo-400" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="font-semibold text-white truncate max-w-[200px] flex items-center space-x-1.5">
                                <span className="truncate">{g.name}</span>
                                {groupVoice && (
                                  <span className="px-1.5 py-0.2 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-[9px] font-bold text-emerald-300">
                                    Seste ({groupVoice.participantCount})
                                  </span>
                                )}
                              </div>
                              <div
                                className="text-[10px] text-gray-500 font-mono truncate max-w-[200px]"
                                title={g.id}
                              >
                                #{String(g.id || '').replace(/^(text-|voice-)/i, '')}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="py-2.5 px-3">
                          <div className="flex items-center space-x-2">
                            {g.creator_avatar_url ? (
                              <img
                                src={g.creator_avatar_url}
                                alt={g.creator_name || 'Kullanıcı'}
                                className="w-6 h-6 rounded-full object-cover border border-white/10 flex-shrink-0"
                              />
                            ) : (
                              <div className="w-6 h-6 rounded-full bg-indigo-500/20 text-indigo-300 flex items-center justify-center font-bold text-[10px] flex-shrink-0">
                                {(g.creator_name || g.creator_username || '?')[0].toLocaleUpperCase('tr-TR')}
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="text-gray-200 font-medium truncate max-w-[140px]">
                                {g.creator_name || 'Bilinmiyor'}
                              </div>
                              {g.creator_username && (
                                <div className="text-[10px] text-gray-500 font-mono">@{g.creator_username}</div>
                              )}
                            </div>
                          </div>
                        </td>

                        <td className="py-2.5 px-3 text-gray-300">
                          <span className="inline-flex items-center space-x-1.5 px-2 py-0.5 rounded-md bg-white/5 border border-white/10 text-[11px] font-medium">
                            <Users size={11} className="text-indigo-400" />
                            <span>{g.member_count ?? 1} üye</span>
                          </span>
                        </td>

                        <td className="py-2.5 px-3 text-gray-400 font-mono text-[11px] whitespace-nowrap">
                          {formatDateTr(g.created_at)}
                        </td>

                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center space-x-1.5">
                            {groupVoice && onJoinVoiceSession && (
                              <button
                                type="button"
                                onClick={() => handleJoinSession(groupVoice)}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/40 text-emerald-200 border border-emerald-500/35 text-[11px] font-semibold transition cursor-pointer"
                                title="Aktif sesli sohbete katıl"
                              >
                                Sese Katıl
                              </button>
                            )}
                            {onOpenGroupAsAdmin && (
                              <button
                                type="button"
                                onClick={() => handleJoinOrOpenGroup(g)}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                                  isAdminMember
                                    ? 'bg-indigo-600/25 hover:bg-indigo-600/40 text-indigo-200 border-indigo-500/35'
                                    : 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500/40'
                                }`}
                                title={isAdminMember ? 'Grubu aç ve yönet' : 'Gruba yönetici olarak katıl ve aç'}
                              >
                                {isAdminMember ? 'Grubu Aç' : 'Gruba Katıl'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setDeleteConfirmGroup(g)}
                              className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/30 text-[11px] font-semibold transition cursor-pointer"
                              title="Grubu Kalıcı Olarak Sil"
                            >
                              <Trash2 size={12} />
                              <span>Sil</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Sağ Tık Kullanıcı İşlemleri Menüsü */}
      {contextMenu && typeof document !== 'undefined' && createPortal(
        <div
          ref={contextMenuRef}
          onContextMenu={(e) => e.preventDefault()}
          style={{ top: `${contextMenu.y}px`, left: `${contextMenu.x}px` }}
          className="fixed z-[210] w-60 rounded-2xl bg-[#131418] border border-white/10 shadow-xl p-2 text-xs text-gray-200 select-none"
        >
          <div className="px-2.5 py-1.5 border-b border-white/10 mb-1">
            <div className="font-semibold text-white truncate">
              {contextMenu.user.display_name || contextMenu.user.username || 'Kullanıcı'}
            </div>
            <div className="text-[11px] text-gray-400 font-mono truncate">
              @{contextMenu.user.username || 'kullanici'}
            </div>
          </div>

          {contextUserVoiceSession && onJoinVoiceSession && (
            <button
              type="button"
              onClick={() => {
                setContextMenu(null);
                handleJoinSession(contextUserVoiceSession);
              }}
              className="w-full flex items-center space-x-2 px-2.5 py-2 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 transition-colors text-left font-semibold mb-1 cursor-pointer"
            >
              <LogIn size={13} className="flex-shrink-0" />
              <span className="truncate">Sesli Sohbetine Katıl</span>
            </button>
          )}

          {onOpenDmAsAdmin && contextMenu.user.id !== currentAuthUser?.id && (
            <button
              type="button"
              onClick={() => {
                const targetId = contextMenu.user.id;
                setContextMenu(null);
                onOpenDmAsAdmin(targetId);
              }}
              className="w-full flex items-center space-x-2 px-2.5 py-2 rounded-lg hover:bg-indigo-500/15 text-indigo-200 transition-colors text-left cursor-pointer"
            >
              <MessageSquare size={13} className="text-indigo-400 flex-shrink-0" />
              <span>Direkt Mesaj Aç</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => handleCopyText(contextMenu.user.id, 'Kullanıcı ID')}
            className="w-full flex items-center space-x-2 px-2.5 py-2 rounded-lg hover:bg-white/10 text-gray-200 transition-colors text-left cursor-pointer"
          >
            <Copy size={13} className="text-gray-400 flex-shrink-0" />
            <span>Kullanıcı ID Kopyala</span>
          </button>

          {contextMenu.user.email && (
            <button
              type="button"
              onClick={() => handleCopyText(contextMenu.user.email, 'E-posta adresi')}
              className="w-full flex items-center space-x-2 px-2.5 py-2 rounded-lg hover:bg-white/10 text-gray-200 transition-colors text-left cursor-pointer"
            >
              <Copy size={13} className="text-gray-400 flex-shrink-0" />
              <span>E-postayı Kopyala</span>
            </button>
          )}

          <div className="border-t border-white/10 my-1" />

          {isProtectedAdminIdentity(contextMenu.user) ? (
            <div
              className="w-full flex items-center space-x-2 px-2.5 py-2 rounded-lg text-amber-300/70 opacity-75 cursor-not-allowed text-left"
              title="Ana yönetici hesabı güvenlik nedeniyle silinemez"
            >
              <ShieldAlert size={13} className="flex-shrink-0" />
              <span>Ana Yönetici Silinemez</span>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                const target = contextMenu.user;
                setContextMenu(null);
                setDeleteConfirmUser(target);
              }}
              className="w-full flex items-center space-x-2 px-2.5 py-2 rounded-lg text-rose-400 hover:bg-rose-500/15 hover:text-rose-300 transition-colors text-left font-medium cursor-pointer"
            >
              <Trash2 size={13} className="flex-shrink-0" />
              <span>Kullanıcıyı Komple Sil</span>
            </button>
          )}
        </div>,
        document.body
      )}

      {/* Sağ Tık Grup İşlemleri Menüsü */}
      {groupContextMenu && typeof document !== 'undefined' && createPortal(
        <div
          ref={groupContextMenuRef}
          onContextMenu={(e) => e.preventDefault()}
          style={{ top: `${groupContextMenu.y}px`, left: `${groupContextMenu.x}px` }}
          className="fixed z-[210] w-56 rounded-2xl bg-[#131418] border border-white/10 shadow-xl p-2 text-xs text-gray-200 select-none"
        >
          <div className="px-2.5 py-1.5 border-b border-white/10 mb-1">
            <div className="font-semibold text-white truncate">
              {groupContextMenu.group.name || 'Grup'}
            </div>
            <div className="text-[11px] text-gray-400 font-mono truncate">
              #{String(groupContextMenu.group.id || '').replace(/^(text-|voice-)/i, '')}
            </div>
          </div>

          {onOpenGroupAsAdmin && !joinedChannelIdSet.has(String(groupContextMenu.group.id).toLowerCase()) && (
            <button
              type="button"
              onClick={() => {
                const g = groupContextMenu.group;
                setGroupContextMenu(null);
                handleJoinOrOpenGroup(g, { stayInSettings: true });
              }}
              className="w-full flex items-center space-x-2 px-2.5 py-2 rounded-lg hover:bg-emerald-500/15 text-emerald-300 transition-colors text-left font-medium cursor-pointer"
            >
              <LogIn size={13} className="flex-shrink-0" />
              <span>Gruba Katıl</span>
            </button>
          )}

          {onOpenGroupAsAdmin && (
            <button
              type="button"
              onClick={() => {
                const g = groupContextMenu.group;
                setGroupContextMenu(null);
                handleJoinOrOpenGroup(g);
              }}
              className="w-full flex items-center space-x-2 px-2.5 py-2 rounded-lg hover:bg-indigo-500/15 text-indigo-200 transition-colors text-left font-medium cursor-pointer"
            >
              <MessageSquare size={13} className="text-indigo-400 flex-shrink-0" />
              <span>Grubu Aç &amp; Yönet</span>
            </button>
          )}

          {onJoinVoiceSession && (
            <button
              type="button"
              onClick={() => {
                const g = groupContextMenu.group;
                setGroupContextMenu(null);
                onJoinVoiceSession(g.id, { startMuted: false });
              }}
              className="w-full flex items-center space-x-2 px-2.5 py-2 rounded-lg hover:bg-emerald-500/15 text-emerald-300 transition-colors text-left font-medium cursor-pointer"
            >
              <LogIn size={13} className="flex-shrink-0" />
              <span>Sesli Sohbetine Katıl</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => handleCopyText(groupContextMenu.group.id, 'Grup ID')}
            className="w-full flex items-center space-x-2 px-2.5 py-2 rounded-lg hover:bg-white/10 text-gray-200 transition-colors text-left cursor-pointer"
          >
            <Copy size={13} className="text-gray-400 flex-shrink-0" />
            <span>Grup ID Kopyala</span>
          </button>

          <div className="border-t border-white/10 my-1" />

          <button
            type="button"
            onClick={() => {
              const g = groupContextMenu.group;
              setGroupContextMenu(null);
              setDeleteConfirmGroup(g);
            }}
            className="w-full flex items-center space-x-2 px-2.5 py-2 rounded-lg text-rose-400 hover:bg-rose-500/15 hover:text-rose-300 transition-colors text-left font-medium cursor-pointer"
          >
            <Trash2 size={13} className="flex-shrink-0" />
            <span>Grubu Kalıcı Sil</span>
          </button>
        </div>,
        document.body
      )}

      {/* Kalıcı Hesap Silme Onay Penceresi */}
      {deleteConfirmUser && typeof document !== 'undefined' && createPortal(
        <div
          onClick={() => {
            if (!deletingUserId) setDeleteConfirmUser(null);
          }}
          className="fixed inset-0 z-[220] flex items-center justify-center p-4 bg-black/80"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-[#121216] border border-white/10 shadow-2xl shadow-black/80 overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
              <div className="flex items-center space-x-2.5">
                <div className="w-8 h-8 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400">
                  <AlertTriangle size={16} />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-white">Kullanıcıyı Kalıcı Olarak Sil</h4>
                  <p className="text-[11px] text-gray-400">Bu işlem geri alınamaz</p>
                </div>
              </div>
              <button
                type="button"
                disabled={Boolean(deletingUserId)}
                onClick={() => setDeleteConfirmUser(null)}
                className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-white/10 transition-colors disabled:opacity-40"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="flex items-center space-x-3 p-3 rounded-xl bg-white/[0.03] border border-white/10">
                {deleteConfirmUser.avatar_url ? (
                  <img
                    src={deleteConfirmUser.avatar_url}
                    alt={deleteConfirmUser.username}
                    className="w-10 h-10 rounded-full object-cover border border-white/10 flex-shrink-0"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-indigo-500/20 text-indigo-300 flex items-center justify-center font-bold text-sm flex-shrink-0">
                    {(deleteConfirmUser.display_name || deleteConfirmUser.username || '?')[0].toLocaleUpperCase('tr-TR')}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-white truncate">
                    {deleteConfirmUser.display_name || deleteConfirmUser.username}
                  </div>
                  <div className="text-xs text-gray-400 font-mono truncate">
                    @{deleteConfirmUser.username || 'kullanici'} · {deleteConfirmUser.email || 'E-posta yok'}
                  </div>
                  <div className="text-[10px] text-gray-500 font-mono truncate mt-0.5">
                    ID: {deleteConfirmUser.id}
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-200 space-y-1.5 leading-relaxed">
                <div className="font-semibold text-rose-300">
                  Aşağıdaki tüm veriler hem Voys uygulamasından hem Supabase’den tamamen silinecek:
                </div>
                <ul className="list-disc list-inside space-y-0.5 text-[11px] text-rose-200/90">
                  <li>Supabase Auth hesabı, tüm oturumlar ve profil kaydı</li>
                  <li>Kullanıcının gönderdiği/aldığı tüm DM ve kanal mesajları</li>
                  <li>Arkadaşlık ilişkileri ve grup üyelikleri</li>
                  <li>Storage (<code className="font-mono">avatars</code> / <code className="font-mono">chat-attachments</code>) dosyaları ve uygulama önbelleği</li>
                </ul>
              </div>

              <div className="flex items-center justify-end space-x-2.5 pt-1">
                <button
                  type="button"
                  disabled={Boolean(deletingUserId)}
                  onClick={() => setDeleteConfirmUser(null)}
                  className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-gray-300 transition-colors disabled:opacity-40"
                >
                  Vazgeç
                </button>
                <button
                  type="button"
                  disabled={Boolean(deletingUserId)}
                  onClick={handleConfirmDeleteUser}
                  className="flex items-center space-x-2 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white transition-colors disabled:opacity-60"
                >
                  <Trash2 size={13} />
                  <span>{deletingUserId ? 'Siliniyor...' : 'Evet, Hesabı ve Verileri Sil'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Kalıcı Grup Silme Onay Penceresi */}
      {deleteConfirmGroup && typeof document !== 'undefined' && createPortal(
        <div
          onClick={() => {
            if (!deletingGroupId) setDeleteConfirmGroup(null);
          }}
          className="fixed inset-0 z-[220] flex items-center justify-center p-4 bg-black/80"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-[#121216] border border-white/10 shadow-2xl shadow-black/80 overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
              <div className="flex items-center space-x-2.5">
                <div className="w-8 h-8 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400">
                  <AlertTriangle size={16} />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-white">Grubu Kalıcı Olarak Sil</h4>
                  <p className="text-[11px] text-gray-400">Bu işlem geri alınamaz</p>
                </div>
              </div>
              <button
                type="button"
                disabled={Boolean(deletingGroupId)}
                onClick={() => setDeleteConfirmGroup(null)}
                className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-white/10 transition-colors disabled:opacity-40"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 text-xs text-gray-200 space-y-1">
                <div className="font-bold text-white text-sm">{deleteConfirmGroup.name}</div>
                <div className="text-[11px] text-gray-400 font-mono">
                  ID: {deleteConfirmGroup.id} · {deleteConfirmGroup.member_count ?? 0} üye
                </div>
              </div>
              <p className="text-xs text-rose-200/90 leading-relaxed">
                Bu gruba ait tüm mesajlar, üyelik kayıtları ve kanal kaydı tüm kullanıcılar için kalıcı olarak silinecektir.
              </p>
              <div className="flex items-center justify-end space-x-2.5">
                <button
                  type="button"
                  disabled={Boolean(deletingGroupId)}
                  onClick={() => setDeleteConfirmGroup(null)}
                  className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-gray-300 transition-colors disabled:opacity-40"
                >
                  Vazgeç
                </button>
                <button
                  type="button"
                  disabled={Boolean(deletingGroupId)}
                  onClick={handleConfirmDeleteGroup}
                  className="flex items-center space-x-2 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white transition-colors disabled:opacity-60"
                >
                  <Trash2 size={13} />
                  <span>{deletingGroupId ? 'Siliniyor...' : 'Grubu Sil'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};
