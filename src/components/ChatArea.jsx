import React, { useState, useRef, useEffect, useLayoutEffect, useCallback, useMemo, lazy, Suspense } from 'react';
import { useDropzone } from 'react-dropzone';
import {
  Send,
  Smile,
  SmilePlus,
  Reply,
  CornerDownRight,
  Plus,
  Crown,
  ArrowDown,
  ArrowLeft,
  ShieldCheck,
  Hash,
  UploadCloud,
  X,
  Search,
  Download,
  ExternalLink,
  FileText,
  FileArchive,
  FileCode,
  Film,
  Image as ImageIcon,
  File,
  Loader2,
  Trash2,
  Users,
  UserPlus,
  UserCheck,
  UserMinus,
  UserX,
  Clock,
  Volume2,
  Volume1,
  VolumeX,
  Headphones,
  MessageSquare,
  RotateCcw,
  Settings2,
  Eye,
  MoreVertical,
  MoreHorizontal,
  User,
  Phone,
  PhoneOff,
  LogOut,
  LogIn,
  Mic,
  MicOff,
  Monitor,
  Play,
  ChevronLeft,
  ChevronRight,
  Check,
  Copy,
  Camera,
  Upload,
  Paperclip
} from 'lucide-react';
import GifPicker, { GifIcon } from './GifPicker';
import { FreezeGifImage } from './FreezeGifImage';
import ZoomableLightboxMedia from './ZoomableLightboxMedia';
const EmojiPicker = lazy(() => import('emoji-picker-react'));
import { useSettings } from '../context/useSettings';
import { formatShortcutLabel } from '../services/shortcutService';

// Helper to extract a valid Date object from message timestamp/sentAt/created_at
function getMessageDate(msg) {
  if (!msg) return null;
  const raw = msg.sentAt ?? msg.sent_at ?? msg.created_at ?? msg.createdAt;
  if (raw) {
    const num = Number(raw);
    if (!isNaN(num) && num > 0) {
      const d = new Date(num);
      if (!isNaN(d.getTime())) return d;
    } else {
      const d = new Date(raw);
      if (!isNaN(d.getTime())) return d;
    }
  }
  if (msg.timestamp && typeof msg.timestamp === 'string') {
    const d = new Date(msg.timestamp);
    if (!isNaN(d.getTime())) return d;
  }
  return null;
}

// Check if two dates fall on the exact same day
function isSameDay(d1, d2) {
  if (!d1 || !d2) return false;
  return (
    d1.getDate() === d2.getDate() &&
    d1.getMonth() === d2.getMonth() &&
    d1.getFullYear() === d2.getFullYear()
  );
}

// Format chat date divider (e.g. "5 Kasım 2026 Perşembe", "4 Kasım 2026 Çarşamba")
function formatChatDateDivider(date) {
  if (!date || isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('tr-TR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    weekday: 'long',
  }).format(date);
}

// Full date & time for hover tooltip (e.g. "4 Kasım 2026 Çarşamba 02:33")
function formatFullDateTime(rawDate) {
  if (!rawDate) return '';
  const d = new Date(typeof rawDate === 'string' && /^\d+$/.test(rawDate) ? Number(rawDate) : rawDate);
  if (isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('tr-TR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    weekday: 'long',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}
import { toast } from 'sonner';
import { UserAvatar } from './UserAvatar';
import { ScreenShareStage } from './ScreenShareStage';
import { ScreenShareModal } from './ScreenShareModal';
import { dbService, getDmRoomId, isAuthorizedAdminUser } from '../lib/supabase';
import { isProtectedAdminIdentity } from '../utils/userPurge';
import {
  pickDisplayName,
  isRealDisplayName,
  getCachedUserProfile,
  isUuidLike,
  partitionSidebarGroupMembers,
  computeMemberOnlineStatus,
  resolveMemberPresence,
  getUserColor,
  CLASSIC_PURPLE,
} from '../utils/userDisplay';
import { RetentionBanner, RetentionSelect } from './RetentionControl';
import { MAX_VOLUME_PERCENT, getVolumeSliderFillStyle } from '../utils/remoteAudioGain';
import { MessageTextWithLinks } from './MessageTextWithLinks';
import { openExternalUrl, isTauriEnvironment } from '../utils/windowManager';
import { ImageCropModal } from './ImageCropModal';

// Helper for Turkish and case-insensitive search matching
function normalizeForSearch(str) {
  if (!str) return '';
  return String(str)
    .toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c');
}

// Helper to format file sizes nicely
function formatFileSize(bytes) {
  if (!bytes || bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

// Helper to format typing indicator text nicely in Turkish with user-specific colors & animated dots
function formatTypingText(users = []) {
  if (!users || users.length === 0) return null;

  const resolveTypingItem = (item) => {
    if (!item) return { name: 'Biri', color: getUserColor('Biri', false) };
    if (typeof item === 'string') {
      return { name: item, color: getUserColor(item, false) };
    }
    const name = item.name || item.user || 'Biri';
    const color = item.color || getUserColor(item.id || item.userId || name, false);
    return { name, color };
  };

  const items = users.map(resolveTypingItem);
  const primaryColor = items[0]?.color || CLASSIC_PURPLE;

  const renderTypingDots = (dotColor) => (
    <span className="inline-flex items-center gap-1 ml-1.5 align-middle" aria-hidden="true">
      <span
        className="w-1.5 h-1.5 rounded-full animate-bounce [animation-delay:-0.3s]"
        style={{ backgroundColor: dotColor }}
      />
      <span
        className="w-1.5 h-1.5 rounded-full animate-bounce [animation-delay:-0.15s]"
        style={{ backgroundColor: dotColor }}
      />
      <span
        className="w-1.5 h-1.5 rounded-full animate-bounce"
        style={{ backgroundColor: dotColor }}
      />
    </span>
  );

  if (items.length === 1) {
    return (
      <span className="inline-flex items-center">
        <span className="font-semibold" style={{ color: items[0].color }}>
          {items[0].name}
        </span>
        <span className="ml-1 text-gray-400">yazıyor</span>
        {renderTypingDots(items[0].color)}
      </span>
    );
  }

  if (items.length === 2) {
    return (
      <span className="inline-flex items-center">
        <span className="font-semibold" style={{ color: items[0].color }}>
          {items[0].name}
        </span>
        <span className="mx-1 text-gray-400">ve</span>
        <span className="font-semibold" style={{ color: items[1].color }}>
          {items[1].name}
        </span>
        <span className="ml-1 text-gray-400">yazıyor</span>
        {renderTypingDots(primaryColor)}
      </span>
    );
  }

  if (items.length === 3) {
    return (
      <span className="inline-flex items-center">
        <span className="font-semibold" style={{ color: items[0].color }}>
          {items[0].name}
        </span>
        <span className="text-gray-400">, </span>
        <span className="font-semibold ml-1" style={{ color: items[1].color }}>
          {items[1].name}
        </span>
        <span className="mx-1 text-gray-400">ve</span>
        <span className="font-semibold" style={{ color: items[2].color }}>
          {items[2].name}
        </span>
        <span className="ml-1 text-gray-400">yazıyor</span>
        {renderTypingDots(primaryColor)}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center">
      <span className="font-semibold" style={{ color: items[0].color }}>
        {items[0].name}
      </span>
      <span className="text-gray-400">, </span>
      <span className="font-semibold ml-1" style={{ color: items[1].color }}>
        {items[1].name}
      </span>
      <span className="ml-1 text-gray-400">ve {items.length - 2} kişi daha yazıyor</span>
      {renderTypingDots(primaryColor)}
    </span>
  );
}

// Helper to get matching Lucide icon based on MIME type or extension
function getFileIcon(type = '', name = '') {
  const ext = (name.split('.').pop() || '').toLowerCase();
  if (type.startsWith('image/')) return <ImageIcon size={18} className="text-emerald-400" />;
  if (type.startsWith('video/')) return <Film size={18} className="text-sky-400" />;
  if (type.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'm4a', 'flac'].includes(ext)) {
    return <Volume2 size={18} className="text-purple-400" />;
  }
  if (ext === 'pdf') return <FileText size={18} className="text-rose-400" />;
  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) return <FileArchive size={18} className="text-amber-400" />;
  if (['js', 'jsx', 'ts', 'tsx', 'html', 'css', 'json', 'py', 'c', 'cpp', 'rs', 'sql'].includes(ext)) {
    return <FileCode size={18} className="text-violet-400" />;
  }
  if (['doc', 'docx', 'txt', 'md', 'rtf'].includes(ext) || type.includes('text')) {
    return <FileText size={18} className="text-indigo-400" />;
  }
  return <File size={18} className="text-gray-400" />;
}

// Helper to format readable file type badge
function getFileTypeLabel(type = '', name = '') {
  const ext = (name.split('.').pop() || '').toUpperCase();
  if (type.startsWith('image/')) return `${ext || 'Görsel'} Resmi`;
  if (type.startsWith('video/')) return `${ext || 'Video'} Dosyası`;
  if (type.startsWith('audio/')) return `${ext || 'Ses'} Kaydı`;
  if (ext === 'PDF') return 'PDF Belgesi';
  if (['ZIP', 'RAR', '7Z', 'TAR', 'GZ'].includes(ext)) return 'Sıkıştırılmış Arşiv';
  if (['JS', 'JSX', 'TS', 'TSX', 'HTML', 'CSS', 'JSON', 'PY', 'C', 'CPP', 'RS', 'SQL'].includes(ext)) {
    return `${ext} Kodu`;
  }
  return ext ? `${ext} Belgesi` : 'Dosya';
}

// Helper to extract clean HH:mm time only, stripping dates and prefixes like "Today"
function formatMessageTimeOnly(timestamp, sentAt) {
  if (sentAt) {
    const d = new Date(Number(sentAt) || sentAt);
    if (!isNaN(d.getTime())) {
      const hours = d.getHours().toString().padStart(2, '0');
      const minutes = d.getMinutes().toString().padStart(2, '0');
      return `${hours}:${minutes}`;
    }
  }
  if (!timestamp || typeof timestamp !== 'string') return '';
  const match = timestamp.match(/(\d{1,2}:\d{2}(?:\s*(?:AM|PM|am|pm))?)/i);
  if (match) {
    const timeStr = match[1].trim();
    if (/am|pm/i.test(timeStr)) {
      const [rawTime, modifier] = timeStr.split(/\s+/);
      let [hours, minutes] = rawTime.split(':').map(Number);
      if (modifier.toLowerCase() === 'pm' && hours < 12) hours += 12;
      if (modifier.toLowerCase() === 'am' && hours === 12) hours = 0;
      return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`;
    }
    return timeStr;
  }
  return timestamp;
}

const DEFAULT_STATUS_LABELS = ['Çevrimiçi', 'Boşta', 'Rahatsız Etmeyin', 'Görünmez', 'Çevrimdışı', 'P2P Bağlantısı'];

function getMemberStatusDisplay(member) {
  if (!member?.isOnline || member?.status === 'offline' || member?.status === 'invisible') {
    return 'Çevrimdışı';
  }
  const statusMap = {
    online: 'Çevrimiçi',
    idle: 'Boşta',
    dnd: 'Rahatsız Etmeyin',
  };
  const customSub = (member?.substatus || '').trim();
  if (customSub && !DEFAULT_STATUS_LABELS.includes(customSub)) {
    return customSub;
  }
  return statusMap[member?.status] || 'Çevrimiçi';
}

export const ChatArea = React.memo(({
  activeChannel = 'home',
  channelData = null,
  onUpdateChannel = null,
  onDeleteChannel = null,
  onLeaveChannel = null,
  channelExists = true,
  onOpenCreateChannel = null,
  onOpenAddMember = null,
  onOpenGroupAddMember = null,
  friends = [],
  incomingRequests = [],
  outgoingRequests = [],
  onFriendshipUpdated = null,
  onMemberAdded = null,
  onMemberRemoved = null,
  isDmMode = false,
  activeDmFriend: rawActiveDmFriend = null,
  retention = null,
  onBackToChannels,
  onOpenSettings = null,
  onClearChat = null,
  clearMessages = null,
  onAvatarPreviewChange = null,
  onToggleDmCall,
  _isDmCallActive = false,
  // Universal In-Chat Voice Call Props
  isCallActive = false,
  isInCall = false,
  callMembers = [],
  callState = 'active',
  isCaller = false,
  callInitiator = null,
  targetUser = null,
  ringCount = 1,
  maxRings = 3,
  onCancelCall = null,
  onAcceptCall = null,
  onDeclineCall = null,
  onStartCall = null,
  onLeaveCall = null,
  messages = [],
  onSendMessage,
  onToggleReaction,
  onDeleteMessage = null,
  currentUser = null,
  channelMembers = [],
  presences = {},
  onTyping,
  typingUsers = [],
  searchTerm = '',
  onSearchChange: propOnSearchChange,
  isSidebarCollapsed = false,
  onToggleSidebar,
  onOpenMobileSidebar,
  // Screen Sharing props
  activeScreenShare = null,
  availableScreenShares = [],
  onSelectScreenShare,
  onStartScreenShare,
  onStopScreenShare,
  isScreenSharing = false,
  onToggleScreenShare,
  // Voice Controls props
  isConnected = false,
  isMuted = false,
  isDeafened = false,
  isSpeaking = false,
  onToggleMute,
  onToggleDeafen,
  onDisconnect,
  onConnect,
  peerAudioPrefs = {},
  onSetPeerVolume,
  onTogglePeerMute,
  onSelectDm,
  onAdminVoiceControl = null,
}) => {
  const [inputText, setInputText] = useState('');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showGifPicker, setShowGifPicker] = useState(false);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [prevChannel, setPrevChannel] = useState(activeChannel);
  const [isMemberListOpen, setIsMemberListOpen] = useState(true);
  const [isScreenShareModalOpen, setIsScreenShareModalOpen] = useState(false);
  const [isScreenSharePip, setIsScreenSharePip] = useState(false);

  useEffect(() => {
    if (!activeScreenShare) {
      setIsScreenSharePip(false);
    }
  }, [activeScreenShare]);

  const isFullChatScreenShare = Boolean(activeScreenShare && !isScreenSharePip);

  // Right sidebar inline add-member state (declared early to prevent TDZ in updateRightPanelCompact)
  const [isAddingMember, setIsAddingMember] = useState(false);
  const [addMemberSearch, setAddMemberSearch] = useState('');
  const [addingMemberId, setAddingMemberId] = useState(null);

  // Reset add member panel state when active channel changes
  useEffect(() => {
    setIsAddingMember(false);
    setAddMemberSearch('');
    setAddingMemberId(null);
  }, [activeChannel]);

  const [isRightPanelCompact, setIsRightPanelCompact] = useState(() => {
    try {
      return localStorage.getItem('voys_right_panel_compact') === 'true';
    } catch {
      return false;
    }
  });
  const updateRightPanelCompact = (next) => {
    setIsRightPanelCompact(next);
    if (next) setIsAddingMember(false);
    try {
      localStorage.setItem('voys_right_panel_compact', next ? 'true' : 'false');
    } catch {
      // Ignore storage write errors
    }
  };
  const [expiredMediaKeys, setExpiredMediaKeys] = useState(() => new Set());

  // Sistem yöneticisi (Global Admin) ve Grup yöneticisi / kurucusu kontrolü
  const isGlobalAdmin = useMemo(() => isAuthorizedAdminUser(currentUser), [currentUser]);

  const isCurrentUserGroupAdmin = useMemo(() => {
    if (isDmMode) return false;
    if (isGlobalAdmin) return true;
    const currentId = currentUser?.id ? String(currentUser.id) : null;
    if (!currentId) return false;
    if (channelData?.created_by && String(channelData.created_by) === currentId) {
      return true;
    }
    const list = Array.isArray(channelMembers) ? channelMembers : [];
    return list.some((m) => String(m.id || m.user_id) === currentId && m.role === 'admin');
  }, [isDmMode, isGlobalAdmin, currentUser?.id, channelData?.created_by, channelMembers]);

  const markMediaExpired = useCallback((mediaKey) => {
    if (!mediaKey) return;
    setExpiredMediaKeys((prev) => {
      if (prev.has(mediaKey)) return prev;
      const next = new Set(prev);
      next.add(mediaKey);
      return next;
    });
  }, []);

  const handleAttachmentDownload = useCallback(async (att, mediaKey) => {
    if (!att?.url) return;
    const res = await dbService.downloadFile(att.url, att.name || 'download');
    if (res && res.ok === false) {
      if (res.expired) {
        markMediaExpired(mediaKey);
        toast.error('Bu dosyanın 2 günlük saklama süresi dolduğu için silinmiş.');
      } else {
        toast.error('Dosya indirilemedi.');
      }
    }
  }, [markMediaExpired]);

  // Unified member & voice participant right-click context menu state
  const [voiceContextMenu, setVoiceContextMenu] = useState(null); // { x, y, member, source }
  const [contextActionLoading, setContextActionLoading] = useState(null);
  const [confirmContextAction, setConfirmContextAction] = useState(null); // 'unfriend' | 'kick'
  const voiceContextMenuRef = useRef(null);

  const closeContextMenu = useCallback(() => {
    setVoiceContextMenu(null);
    setConfirmContextAction(null);
    setContextActionLoading(null);
  }, []);

  const openVoiceContextMenu = useCallback((e, member, { source = 'voice' } = {}) => {
    if (!member) return;
    e.preventDefault();
    e.stopPropagation();
    const menuW = 268;
    const menuH = 380;
    const x = Math.min(e.clientX, Math.max(8, window.innerWidth - menuW - 12));
    const y = Math.min(e.clientY, Math.max(8, window.innerHeight - menuH - 12));
    setConfirmContextAction(null);
    setContextActionLoading(null);
    setVoiceContextMenu({ x, y, member, source });
  }, []);

  useEffect(() => {
    if (!voiceContextMenu) return;
    const handleOutside = (e) => {
      if (voiceContextMenuRef.current && !voiceContextMenuRef.current.contains(e.target)) {
        closeContextMenu();
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') closeContextMenu();
    };
    const handleResize = () => {
      closeContextMenu();
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    window.addEventListener('resize', handleResize);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
      window.removeEventListener('resize', handleResize);
    };
  }, [voiceContextMenu, closeContextMenu]);

  // Chat Settings Context
  const { chatSettings, updateChatSetting, inputMode, pttKey, isPttActive } = useSettings();

  // Chat inner view state: 'messages' (default) | 'userInfo'
  const [chatInnerView, setChatInnerView] = useState('messages');
  const [selectedUserInfoUser, setSelectedUserInfoUser] = useState(null);
  const [copiedId, setCopiedId] = useState(false);
  const [activeMediaModal, setActiveMediaModal] = useState(null); // Lightbox for images & profile photos
  const [isGroupInfoAddingMember, setIsGroupInfoAddingMember] = useState(false);
  const [groupInfoAddSearch, setGroupInfoAddSearch] = useState('');

  // Reset inner view to 'messages' when channel or friend changes
  useEffect(() => {
    setChatInnerView('messages');
    setSelectedUserInfoUser(null);
    setIsGroupInfoAddingMember(false);
    setGroupInfoAddSearch('');
  }, [activeChannel, rawActiveDmFriend?.id]);

  // Close inner view or active media modal on Escape key
  useEffect(() => {
    if (chatInnerView === 'messages' && !activeMediaModal && !isGroupInfoAddingMember) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (activeMediaModal) {
          setActiveMediaModal(null);
          return;
        }
        if (isGroupInfoAddingMember) {
          setIsGroupInfoAddingMember(false);
          return;
        }
        if (chatInnerView !== 'messages') {
          setChatInnerView('messages');
          setSelectedUserInfoUser(null);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [chatInnerView, activeMediaModal, isGroupInfoAddingMember]);


  // Chat options dropdown & modals state
  const [isOptionsMenuOpen, setIsOptionsMenuOpen] = useState(false);
  const [isConfirmDeleteOpen, setIsConfirmDeleteOpen] = useState(false);
  const [isDeletingChat, setIsDeletingChat] = useState(false);
  const [isConfirmDeleteGroupOpen, setIsConfirmDeleteGroupOpen] = useState(false);
  const [isDeletingGroup, setIsDeletingGroup] = useState(false);
  const [isConfirmLeaveGroupOpen, setIsConfirmLeaveGroupOpen] = useState(false);
  const [isLeavingGroup, setIsLeavingGroup] = useState(false);
  const optionsMenuRef = useRef(null);

  // In-chat search state
  const [localSearchTerm, setLocalSearchTerm] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const searchInputRef = useRef(null);

  const activeSearch = searchTerm || localSearchTerm || '';

  const handleSearchChange = (val) => {
    setLocalSearchTerm(val);
    if (propOnSearchChange) {
      propOnSearchChange(val);
    }
  };

  const handleCloseSearch = () => {
    handleSearchChange('');
    setIsSearchOpen(false);
  };

  // Filter messages if search is active (supports Turkish diacritics & ASCII) - declared early to prevent TDZ
  const filteredMessages = activeSearch.trim()
    ? (() => {
        const qNorm = normalizeForSearch(activeSearch.trim());
        return messages.filter((m) =>
          normalizeForSearch(m.user).includes(qNorm) ||
          m.lines?.some((l) => normalizeForSearch(l).includes(qNorm)) ||
          m.attachments?.some((a) => normalizeForSearch(a.name).includes(qNorm))
        );
      })()
    : messages;

  // Reset search when changing active channel or DM
  useEffect(() => {
    handleCloseSearch();
  }, [activeChannel, rawActiveDmFriend?.id]);

  useEffect(() => {
    if (!isOptionsMenuOpen) return;
    const handleClickOutside = (e) => {
      if (optionsMenuRef.current && !optionsMenuRef.current.contains(e.target)) {
        setIsOptionsMenuOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setIsOptionsMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOptionsMenuOpen]);

  const handleDeleteChat = async () => {
    setIsDeletingChat(true);
    setIsConfirmDeleteOpen(false);
    try {
      if (!isDmMode && !isCurrentUserGroupAdmin) {
        toast.error('Yalnızca grup yöneticisi grup sohbetini temizleyebilir.');
        return;
      }

      if (onClearChat) {
        await onClearChat();
      } else {
        const roomId = isDmMode && rawActiveDmFriend && currentUser
          ? getDmRoomId(currentUser.id, rawActiveDmFriend.id)
          : activeChannel;
        await dbService.deleteChatMessages(
          isDmMode ? roomId : null,
          isDmMode ? null : activeChannel,
          currentUser?.id,
          rawActiveDmFriend?.id
        );
      }

      if (!isDmMode && activeChannel) {
        chatService.sendClearChat?.(null, activeChannel, false);
      }

      clearMessages?.(activeChannel);

      try {
        if (activeChannel) {
          const rawChan = String(activeChannel);
          const cleanChan = rawChan.replace(/^text-/, '');
          localStorage.removeItem(`voys_cached_msgs_${rawChan}`);
          localStorage.removeItem(`voys_cached_msgs_${cleanChan}`);
          localStorage.removeItem(`voys_cached_msgs_text-${cleanChan}`);
          localStorage.removeItem('standupp_cached_messages');
        }
      } catch {}

      if (isDmMode) {
        toast.success('Sohbet geçmişiniz yalnızca sizden temizlendi');
      } else {
        toast.success('Grup sohbeti tüm üyeler için temizlendi');
      }
    } catch (err) {
      console.error('Sohbet silinirken hata:', err);
      toast.error('Sohbet geçmişi silinemedi');
    } finally {
      setIsDeletingChat(false);
      setIsConfirmDeleteOpen(false);
    }
  };

  const handleDeleteGroup = async () => {
    const targetChannelId = channelData?.id || activeChannel;
    if (!targetChannelId || isDmMode) return;
    try {
      setIsDeletingGroup(true);
      setIsConfirmDeleteGroupOpen(false);
      if (onDeleteChannel) {
        await onDeleteChannel(targetChannelId);
      } else {
        await dbService.deleteChannel(targetChannelId);
        if (onBackToChannels) onBackToChannels();
      }
      setChatInnerView('messages');
      toast.success('Grup başarıyla silindi');
    } catch (err) {
      console.error('Grup silinirken hata:', err);
      toast.error('Grup silinemedi', { description: err?.message });
    } finally {
      setIsDeletingGroup(false);
      setIsConfirmDeleteGroupOpen(false);
    }
  };

  const handleLeaveGroup = async () => {
    const targetChannelId = channelData?.id || activeChannel;
    if (!targetChannelId || isDmMode || !currentUser?.id || currentUser.id === 'you') return;
    try {
      setIsLeavingGroup(true);
      setIsConfirmLeaveGroupOpen(false);
      if (onLeaveChannel) {
        await onLeaveChannel(targetChannelId);
      } else {
        await dbService.removeChannelMember(targetChannelId, currentUser.id);
        if (onBackToChannels) onBackToChannels();
      }
      setChatInnerView('messages');
      toast.success('Gruptan ayrıldınız');
    } catch (err) {
      console.error('Gruptan ayrılma hatası:', err);
      toast.error('Gruptan ayrılınamadı', { description: err?.message });
    } finally {
      setIsLeavingGroup(false);
      setIsConfirmLeaveGroupOpen(false);
    }
  };

  // Group Avatar Upload & State
  const groupFileInputRef = useRef(null);
  const [isUploadingGroupAvatar, setIsUploadingGroupAvatar] = useState(false);
  const [groupCropImageSrc, setGroupCropImageSrc] = useState(null);
  const [isGroupCropModalOpen, setIsGroupCropModalOpen] = useState(false);
  const currentGroupAvatar = channelData?.avatar_url || channelData?.avatar || '';

  const handleGroupAvatarFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast.error('Lütfen geçerli bir görsel dosyası seçin.');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      toast.error('Fotoğraf boyutu 15MB\'dan küçük olmalıdır.');
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    setGroupCropImageSrc(objectUrl);
    setIsGroupCropModalOpen(true);
    if (groupFileInputRef.current) groupFileInputRef.current.value = '';
  };

  const handleApplyCroppedGroupAvatar = async (croppedBlob) => {
    setIsUploadingGroupAvatar(true);
    const previousAvatarUrl = channelData?.avatar_url || channelData?.avatar || '';

    try {
      const uploadedUrl = await dbService.uploadAvatar(croppedBlob, activeChannel || 'group');
      setIsUploadingGroupAvatar(false);
      if (onUpdateChannel && activeChannel) {
        onUpdateChannel(activeChannel, { avatar_url: uploadedUrl, avatar: uploadedUrl })
          .then(() => {
            if (previousAvatarUrl && previousAvatarUrl !== uploadedUrl) {
              dbService.deleteStorageObjectByUrl('avatars', previousAvatarUrl);
            }
          })
          .catch((err) => {
            console.warn('Grup fotoğrafı kaydetme uyarısı:', err);
          });
      }
      toast.success('Grup fotoğrafı güncellendi');
    } catch (err) {
      console.warn('Grup fotoğrafı yükleme hatası:', err);
      toast.error('Grup fotoğrafı güncellenemedi');
    } finally {
      setIsUploadingGroupAvatar(false);
      if (groupCropImageSrc) {
        URL.revokeObjectURL(groupCropImageSrc);
        setGroupCropImageSrc(null);
      }
    }
  };

  const handleCloseGroupCropModal = () => {
    setIsGroupCropModalOpen(false);
    if (groupCropImageSrc) {
      URL.revokeObjectURL(groupCropImageSrc);
      setGroupCropImageSrc(null);
    }
  };

  const handleRemoveGroupAvatar = async () => {
    setIsUploadingGroupAvatar(true);
    const previousAvatarUrl = channelData?.avatar_url || channelData?.avatar || '';
    try {
      if (onUpdateChannel && activeChannel) {
        onUpdateChannel(activeChannel, { avatar_url: '', avatar: '' })
          .then(() => {
            if (previousAvatarUrl) {
              dbService.deleteStorageObjectByUrl('avatars', previousAvatarUrl);
            }
          })
          .catch((err) => {
            console.warn('Grup fotoğrafı kaldırma uyarısı:', err);
          });
      }
      toast.success('Grup fotoğrafı kaldırıldı');
    } catch (err) {
      console.warn('Grup fotoğrafı kaldırma hatası:', err);
    } finally {
      setIsUploadingGroupAvatar(false);
    }
  };

  // Dynamic profile lookup map for automatically resolving current user avatars and safe names across chat
  const userProfileMap = useMemo(() => {
    const map = new Map();

    const upsertProfile = (uId, candidateNames, candidateAvatar, { alsoKeyYou = false } = {}) => {
      if (!uId) return;
      const existing = map.get(uId) || {};
      const cleanName = pickDisplayName([...candidateNames, existing.name], null);
      const av = candidateAvatar || existing.avatar || null;
      const entry = { id: uId, name: cleanName, avatar: av };
      map.set(uId, entry);
      if (alsoKeyYou) map.set('you', entry);
      if (isRealDisplayName(cleanName)) {
        map.set(cleanName.toLowerCase(), entry);
      }
    };

    // 1. Channel members profiles
    (channelMembers || []).forEach((m) => {
      const uId = m.user_id || m.id;
      const prof = m.profile || m.profiles || {};
      upsertProfile(
        uId,
        [m.name, prof.display_name, prof.username],
        m.avatar || prof.avatar_url || prof.avatar || null
      );
    });

    // 2. Real-time presences (live name & avatar broadcasts)
    Object.entries(presences || {}).forEach(([uId, p]) => {
      if (!p) return;
      upsertProfile(
        uId,
        [p.name, p.display_name, p.username],
        p.avatar || p.avatar_url || null
      );
    });

    // 3. Active DM Friend (never clobbers a real resolved name with a UUID or generic placeholder)
    if (rawActiveDmFriend && rawActiveDmFriend.id) {
      upsertProfile(
        rawActiveDmFriend.id,
        [rawActiveDmFriend.name, rawActiveDmFriend.display_name, rawActiveDmFriend.username],
        rawActiveDmFriend.avatar || rawActiveDmFriend.avatar_url || null
      );
    }

    // 4. Enrich from loaded message history (covers offline / not-yet-fetched senders)
    (messages || []).forEach((msg) => {
      const uId = msg?.userId || msg?.user_id || msg?.sender_id;
      if (!uId || uId === 'you') return;
      const existing = map.get(uId);
      const msgName = msg.user || msg.sender_name || msg.user_name;
      upsertProfile(
        uId,
        [existing?.name, msgName],
        existing?.avatar || msg.avatar || msg.sender_avatar || null
      );
    });

    // 5. Current user (authoritative for own messages)
    if (currentUser && currentUser.id) {
      upsertProfile(
        currentUser.id,
        [currentUser.display_name, currentUser.name, currentUser.username],
        currentUser.avatar_url || currentUser.avatar || null,
        { alsoKeyYou: true }
      );
    }

    return map;
  }, [channelMembers, presences, rawActiveDmFriend, messages, currentUser]);

  const activeDmFriend = useMemo(() => {
    if (!rawActiveDmFriend) return null;
    const fromMap = rawActiveDmFriend.id ? userProfileMap.get(rawActiveDmFriend.id) : null;
    const cached = rawActiveDmFriend.id ? getCachedUserProfile(rawActiveDmFriend.id) : null;
    const resolvedName = pickDisplayName(
      [
        rawActiveDmFriend.name,
        rawActiveDmFriend.display_name,
        rawActiveDmFriend.username,
        fromMap?.name,
        cached?.display_name,
        cached?.name,
        cached?.username,
      ],
      'Kullanıcı'
    );
    const resolvedAvatar =
      rawActiveDmFriend.avatar ||
      rawActiveDmFriend.avatar_url ||
      fromMap?.avatar ||
      cached?.avatar_url ||
      cached?.avatar ||
      '';
    return {
      ...rawActiveDmFriend,
      name: resolvedName,
      display_name: resolvedName,
      avatar: resolvedAvatar,
      avatar_url: resolvedAvatar,
    };
  }, [rawActiveDmFriend, userProfileMap]);

  // Compute live channel members merged with real-time presences
  const liveMembers = (channelMembers || []).map((m) => {
    const memberId = m.user_id || m.id;
    const isSelf = Boolean(
      currentUser?.id &&
      (String(memberId) === String(currentUser.id) || (m.user_id && String(m.user_id) === String(currentUser.id)))
    );
    const { status, isOnline, game, substatus } = computeMemberOnlineStatus({
      member: m,
      presences,
      isSelf,
      currentUser,
      activeVoiceMembers: callMembers,
      currentChannelId: activeChannel,
    });
    const p = resolveMemberPresence(presences, m);
    const profile = m.profile || m.profiles || {};

    return {
      ...m,
      id: memberId,
      user_id: m.user_id || memberId,
      name: isSelf
        ? pickDisplayName([currentUser?.name, currentUser?.display_name, currentUser?.username], 'Sen (You)')
        : pickDisplayName([p?.name, p?.display_name, p?.username, profile.display_name, profile.username, m.name], 'Üye'),
      username: isSelf
        ? (currentUser?.username || '')
        : ([p?.username, profile.username, m.username].find((u) => typeof u === 'string' && u.trim() && !isUuidLike(u)) || ''),
      avatar: isSelf ? (currentUser?.avatar || currentUser?.avatar_url) : (p?.avatar || profile.avatar_url || profile.avatar || m.avatar || ''),
      game,
      substatus,
      status,
      isOnline,
      role: m.role || 'member',
    };
  });

  const effectiveMembers = useMemo(() => {
    if (isDmMode && activeDmFriend) {
      const selfStatus = currentUser?.status || 'online';
      const selfOnline = selfStatus !== 'offline' && selfStatus !== 'invisible';
      const selfMember = {
        id: currentUser?.id || 'you',
        user_id: currentUser?.id || 'you',
        name: pickDisplayName([currentUser?.name, currentUser?.display_name, currentUser?.username], 'Sen (You)'),
        username: currentUser?.username || '',
        avatar: currentUser?.avatar || currentUser?.avatar_url || '',
        game: null,
        substatus: selfOnline ? currentUser?.substatus : '',
        status: selfStatus,
        isOnline: selfOnline,
        role: 'member',
      };

      const friendStatus = activeDmFriend.status || 'offline';
      const friendOnline = Boolean(activeDmFriend.isOnline);
      const friendMember = {
        id: activeDmFriend.id,
        user_id: activeDmFriend.id,
        name: pickDisplayName([activeDmFriend.name, activeDmFriend.display_name, activeDmFriend.username], 'Arkadaş'),
        username: activeDmFriend.username || '',
        avatar: activeDmFriend.avatar || activeDmFriend.avatar_url || '',
        game: null,
        substatus: friendOnline ? activeDmFriend.substatus : '',
        status: friendStatus,
        isOnline: friendOnline,
        role: 'member',
      };

      return [selfMember, friendMember];
    }

    if (liveMembers.length > 0) return liveMembers;

    // Check localStorage cache before falling back to only currentUser
    if (activeChannel) {
      try {
        const raw = localStorage.getItem(`voys_channel_members_${activeChannel}`);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) {
            return parsed;
          }
        }
      } catch {}
    }

    if (currentUser) {
      const selfStatus = currentUser.status || 'online';
      const selfOnline = selfStatus !== 'offline' && selfStatus !== 'invisible';
      return [{
        id: currentUser.id,
        user_id: currentUser.id,
        name: pickDisplayName([currentUser.name, currentUser.display_name, currentUser.username], 'Sen (You)'),
        username: currentUser.username || '',
        avatar: currentUser.avatar || currentUser.avatar_url,
        game: null,
        substatus: selfOnline ? currentUser.substatus : '',
        status: selfStatus,
        isOnline: selfOnline,
        role: 'admin',
      }];
    }

    return [];
  }, [isDmMode, activeDmFriend, currentUser, liveMembers]);

  const onlineMembers = effectiveMembers.filter((m) => m.isOnline);
  const offlineMembers = effectiveMembers.filter((m) => !m.isOnline);

  // Split sidebar display so voice-chat participants appear only under SESLİ SOHBET
  // and remaining members appear under GRUP ÜYELERİ.
  const {
    showVoiceSection,
    voiceMembers: sidebarVoiceMembers,
    groupMembers: sidebarGroupMembers,
  } = partitionSidebarGroupMembers({
    effectiveMembers,
    callMembers,
    isCallActive,
    isInCall,
    currentUser,
    callInitiator,
  });
  const sidebarOnlineMembers = sidebarGroupMembers.filter((m) => m.isOnline);
  const sidebarOfflineMembers = sidebarGroupMembers.filter((m) => !m.isOnline);

  // Determine whether right panel should be displayed (always in group chat; in DM only during voice call)
  const isDmVoiceActive = Boolean(
    isDmMode && (isCallActive || isInCall || showVoiceSection || (callMembers && callMembers.length > 0))
  );


  const memberIdSet = useMemo(() => {
    return new Set(
      (effectiveMembers || []).map((m) => String(m.user_id || m.id))
    );
  }, [effectiveMembers]);

  const filteredAddFriends = useMemo(() => {
    if (!Array.isArray(friends)) return [];
    if (!addMemberSearch.trim()) return friends;
    const q = addMemberSearch.trim().toLowerCase();
    return friends.filter((f) => {
      const name = (f.name || '').toLowerCase();
      const uname = (f.username || '').toLowerCase();
      return name.includes(q) || uname.includes(q);
    });
  }, [friends, addMemberSearch]);

  const groupMemberIdSet = useMemo(() => {
    const set = new Set();
    (effectiveMembers || []).forEach((m) => {
      if (m.id) set.add(String(m.id));
      if (m.user_id) set.add(String(m.user_id));
    });
    (liveMembers || []).forEach((m) => {
      if (m.id) set.add(String(m.id));
      if (m.user_id) set.add(String(m.user_id));
    });
    (channelMembers || []).forEach((m) => {
      if (m.id) set.add(String(m.id));
      if (m.user_id) set.add(String(m.user_id));
    });
    return set;
  }, [effectiveMembers, liveMembers, channelMembers]);

  const filteredGroupInfoFriends = useMemo(() => {
    if (!Array.isArray(friends)) return [];
    if (!groupInfoAddSearch.trim()) return friends;
    const q = groupInfoAddSearch.trim().toLowerCase();
    return friends.filter((f) => {
      const name = (f.name || '').toLowerCase();
      const uname = (f.username || '').toLowerCase();
      return name.includes(q) || uname.includes(q);
    });
  }, [friends, groupInfoAddSearch]);

  const handleAddMemberFromSidebar = async (friend) => {
    const targetChannelId = channelData?.id || activeChannel;
    if (!friend?.id || !targetChannelId || addingMemberId === friend.id) return;
    try {
      setAddingMemberId(friend.id);
      const addedRow = await dbService.addChannelMember(targetChannelId, friend.id, 'member');
      toast.success('Üye Gruba Eklendi', {
        description: `${friend.name || friend.username || 'Arkadaşınız'} bu gruba eklendi.`,
      });
      onMemberAdded?.(friend, addedRow);
    } catch (err) {
      toast.error('Üye Eklenemedi', {
        description: err.message || 'Bir problem oluştu.',
      });
    } finally {
      setAddingMemberId(null);
    }
  };

  // Reply and Reaction state
  const [replyingTo, setReplyingTo] = useState(null); // { id, user, color, text }
  const [activeReactionPickerMsgId, setActiveReactionPickerMsgId] = useState(null);

  // Message 3-dots action menu
  const [activeMsgMenuId, setActiveMsgMenuId] = useState(null);

  // File attachments state
  const [pendingFiles, setPendingFiles] = useState([]);
  const [isUploading, setIsUploading] = useState(false);

  const textInputRef = useRef(null);
  const fileInputRef = useRef(null);
  const messagesEndRef = useRef(null);
  const scrollContainerRef = useRef(null);
  const typingTimeoutRef = useRef(null);
  const lastTypingSentRef = useRef(0);
  const isNearBottomRef = useRef(true);
  const channelOpenedAtRef = useRef(0);
  const userScrolledUpRef = useRef(false);
  const isProgrammaticScrollRef = useRef(false);
  const prevRenderedChannelRef = useRef(null);

  // Close emoji picker and message options menu on outside click or Escape
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (!e.target.closest('.emoji-picker-container')) {
        if (!e.target.closest('.emoji-picker-trigger')) {
          setActiveReactionPickerMsgId(null);
        }
        if (!e.target.closest('.emoji-button-trigger')) {
          setShowEmojiPicker(false);
        }
      }
      if (!e.target.closest('.gif-picker-container') && !e.target.closest('.gif-button-trigger')) {
        setShowGifPicker(false);
      }
      if (!e.target.closest('.msg-options-menu') && !e.target.closest('.msg-options-trigger')) {
        setActiveMsgMenuId(null);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setActiveMsgMenuId(null);
        setActiveReactionPickerMsgId(null);
        setShowEmojiPicker(false);
        setShowGifPicker(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  // Reset pending state on channel switch (render-time state sync)
  if (prevChannel !== activeChannel) {
    setPrevChannel(activeChannel);
    setPendingFiles([]); // clear pending files on channel switch
    setReplyingTo(null); // reset reply state
    setActiveMsgMenuId(null);
  }

  // Instant jump to bottom (used on channel open, DB hydration, and media layout expansion)
  const scrollToBottomInstant = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    isProgrammaticScrollRef.current = true;
    el.scrollTop = el.scrollHeight;
    isNearBottomRef.current = true;
    setShowScrollBottom(false);
    requestAnimationFrame(() => {
      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = scrollContainerRef.current.scrollHeight;
      }
      isProgrammaticScrollRef.current = false;
    });
  }, []);

  // Scroll to bottom (smooth for user clicks / live messages, instant when requested)
  const scrollToBottom = useCallback((behavior = 'smooth') => {
    const el = scrollContainerRef.current;
    if (!el) return;
    if (behavior === 'auto' || behavior === 'instant') {
      scrollToBottomInstant();
      return;
    }
    userScrolledUpRef.current = false;
    isNearBottomRef.current = true;
    setShowScrollBottom(false);
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [scrollToBottomInstant]);

  // Monitor scroll position
  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el || isProgrammaticScrollRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = el;
    const distanceToBottom = scrollHeight - scrollTop - clientHeight;

    // Near bottom if within 120px
    const nearBottom = distanceToBottom < 120;
    isNearBottomRef.current = nearBottom;
    userScrolledUpRef.current = !nearBottom;
    setShowScrollBottom(scrollHeight > clientHeight + 2 && !nearBottom);
  };

  // Always jump straight to the latest message when opening or switching a chat
  useLayoutEffect(() => {
    if (!activeChannel || chatInnerView !== 'messages') return;
    if (prevRenderedChannelRef.current !== activeChannel) {
      prevRenderedChannelRef.current = activeChannel;
      channelOpenedAtRef.current = Date.now();
      userScrolledUpRef.current = false;
      isNearBottomRef.current = true;
      setShowScrollBottom(false);
    }
    scrollToBottomInstant();
  }, [activeChannel, chatInnerView, scrollToBottomInstant]);

  // Keep pinned to bottom when DB messages hydrate, new messages arrive, or search resets
  useLayoutEffect(() => {
    const el = scrollContainerRef.current;
    if (!el || chatInnerView !== 'messages') return;

    const inInitialHydrationWindow =
      Date.now() - channelOpenedAtRef.current < 1500 && !userScrolledUpRef.current;

    if (inInitialHydrationWindow || isNearBottomRef.current) {
      scrollToBottomInstant();
    }
  }, [filteredMessages, chatInnerView, scrollToBottomInstant]);

  // Keep pinned to bottom if images/GIFs/videos or panel resize expand message height
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el || chatInnerView !== 'messages') return;

    const keepPinnedIfAtBottom = () => {
      if (!scrollContainerRef.current || userScrolledUpRef.current) return;
      const inWindow = Date.now() - channelOpenedAtRef.current < 2500;
      if (inWindow || isNearBottomRef.current) {
        scrollToBottomInstant();
      }
    };

    const handleMediaLoad = () => {
      keepPinnedIfAtBottom();
    };
    el.addEventListener('load', handleMediaLoad, true);
    el.addEventListener('loadedmetadata', handleMediaLoad, true);

    let resizeObserver = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        keepPinnedIfAtBottom();
      });
      resizeObserver.observe(el);
    }

    const timer = setTimeout(keepPinnedIfAtBottom, 80);

    return () => {
      clearTimeout(timer);
      el.removeEventListener('load', handleMediaLoad, true);
      el.removeEventListener('loadedmetadata', handleMediaLoad, true);
      if (resizeObserver) resizeObserver.disconnect();
    };
  }, [activeChannel, chatInnerView, isDmMode, activeDmFriend, isRightPanelCompact, scrollToBottomInstant]);

  // Window-level Drag & Drop detection for smooth Windows desktop UX without flicker
  const [isWindowDragging, setIsWindowDragging] = useState(false);
  const dragCounterRef = useRef(0);

  useEffect(() => {
    const handleDragEnter = (e) => {
      e.preventDefault();
      dragCounterRef.current++;
      if (e.dataTransfer && e.dataTransfer.types && Array.from(e.dataTransfer.types).includes('Files')) {
        setIsWindowDragging(true);
      }
    };

    const handleDragOver = (e) => {
      e.preventDefault();
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = 'copy';
      }
    };

    const handleDragLeave = (e) => {
      e.preventDefault();
      dragCounterRef.current--;
      if (dragCounterRef.current <= 0) {
        dragCounterRef.current = 0;
        setIsWindowDragging(false);
      }
    };

    const handleDrop = (e) => {
      e.preventDefault();
      dragCounterRef.current = 0;
      setIsWindowDragging(false);
    };

    window.addEventListener('dragenter', handleDragEnter);
    window.addEventListener('dragover', handleDragOver);
    window.addEventListener('dragleave', handleDragLeave);
    window.addEventListener('drop', handleDrop);

    return () => {
      window.removeEventListener('dragenter', handleDragEnter);
      window.removeEventListener('dragover', handleDragOver);
      window.removeEventListener('dragleave', handleDragLeave);
      window.removeEventListener('drop', handleDrop);
    };
  }, []);

  // Handle files selected via file dialog (queued to pendingFiles)
  const handleFilesSelected = useCallback((files) => {
    if (!files || files.length === 0) return;

    const newPending = Array.from(files).map((file) => {
      const isImg = file.type.startsWith('image/');
      return {
        id: `pending-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        file,
        name: file.name,
        size: file.size,
        type: file.type || 'application/octet-stream',
        previewUrl: isImg ? URL.createObjectURL(file) : null,
      };
    });

    setPendingFiles((prev) => [...prev, ...newPending]);
    toast.info(`${files.length} dosya seçildi`, {
      description: 'Mesajınızı yazıp Gönder butonuna basarak paylaşabilirsiniz.',
    });
  }, []);

  // Directly upload dropped files to Supabase Storage and post as a message
  const handleDirectDropAndUpload = useCallback(async (files) => {
    if (!files || files.length === 0) return;
    setIsUploading(true);

    const toastText = files.length === 1
      ? `"${files[0].name}" Supabase Storage'a yükleniyor...`
      : `${files.length} dosya Supabase Storage'a yükleniyor...`;
    const uploadToastId = toast.loading(toastText);

    try {
      const uploadPromises = Array.from(files).map(async (file) => {
        const res = await dbService.uploadFile(file, isDmMode ? 'dm' : 'channel');
        return {
          id: res.id,
          name: res.name || file.name,
          size: res.size || file.size,
          type: res.type || file.type || 'application/octet-stream',
          url: res.url,
        };
      });

      const uploadedAttachments = await Promise.all(uploadPromises);
      toast.dismiss(uploadToastId);
      toast.success(
        files.length === 1
          ? `"${files[0].name}" başarıyla yüklendi ve paylaşıldı!`
          : `${files.length} dosya başarıyla yüklendi ve paylaşıldı!`
      );

      // If user had text typed in input, include it as message caption
      const textToSend = inputText.trim();
      onSendMessage(textToSend, uploadedAttachments, replyingTo);

      if (textToSend) setInputText('');
      setReplyingTo(null);
      setTimeout(() => scrollToBottom('smooth'), 50);
    } catch (err) {
      toast.dismiss(uploadToastId);
      toast.error('Dosya yüklenirken bir hata oluştu', {
        description: err.message || 'Lütfen tekrar deneyin.',
      });
    } finally {
      setIsUploading(false);
    }
  }, [isDmMode, inputText, onSendMessage, replyingTo, scrollToBottom]);

  // Dropzone configuration for desktop & browser drag-and-drop
  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    noClick: true,
    noKeyboard: true,
    maxSize: 50 * 1024 * 1024, // 50MB
    onDrop: async (acceptedFiles, _rejections, event) => {
      dragCounterRef.current = 0;
      setIsWindowDragging(false);
      if (acceptedFiles && acceptedFiles.length > 0) {
        // Ctrl+V also lands here: queue pasted files so the user decides when to send
        if (event?.type === 'paste') {
          handleFilesSelected(acceptedFiles);
          textInputRef.current?.focus();
          return;
        }
        await handleDirectDropAndUpload(acceptedFiles);
      }
    },
    onDropRejected: (fileRejections) => {
      dragCounterRef.current = 0;
      setIsWindowDragging(false);
      fileRejections.forEach((rej) => {
        toast.error(`Dosya yüklenemedi: ${rej.file.name}`, {
          description: rej.errors?.[0]?.message || 'Maksimum dosya boyutu 50MB olmalıdır.',
        });
      });
    },
  });

  // Remove a pending file from list
  const removePendingFile = (id) => {
    setPendingFiles((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target?.previewUrl) {
        URL.revokeObjectURL(target.previewUrl);
      }
      return prev.filter((item) => item.id !== id);
    });
  };

  // Clear all pending files
  const clearAllPendingFiles = () => {
    pendingFiles.forEach((f) => {
      if (f.previewUrl) URL.revokeObjectURL(f.previewUrl);
    });
    setPendingFiles([]);
  };

  // Handle typing change
  const handleInputChange = (e) => {
    const val = e.target.value;
    setInputText(val);

    if (onTyping) {
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);

      if (val.trim().length === 0) {
        lastTypingSentRef.current = 0;
        onTyping(false);
      } else {
        const now = Date.now();
        if (now - lastTypingSentRef.current > 1500) {
          lastTypingSentRef.current = now;
          onTyping(true);
        }
        typingTimeoutRef.current = setTimeout(() => {
          lastTypingSentRef.current = 0;
          onTyping(false);
        }, 2500);
      }
    }
  };

  // Send message with optional file uploads
  const handleSend = async (e) => {
    e?.preventDefault();
    const hasText = inputText.trim().length > 0;
    const hasFiles = pendingFiles.length > 0;

    if (!hasText && !hasFiles) return;

    let uploadedAttachments = [];

    // Upload files if any are queued
    if (hasFiles) {
      setIsUploading(true);
      const uploadToastId = toast.loading(`${pendingFiles.length} dosya yükleniyor...`);

      try {
        const uploadPromises = pendingFiles.map(async (item) => {
          const res = await dbService.uploadFile(item.file, isDmMode ? 'dm' : 'channel');
          return {
            id: res.id || item.id,
            name: res.name || item.name,
            size: res.size || item.size,
            type: res.type || item.type,
            url: res.url,
          };
        });

        uploadedAttachments = await Promise.all(uploadPromises);
        toast.dismiss(uploadToastId);
        toast.success('Dosyalar başarıyla yüklendi!');
      } catch (err) {
        toast.dismiss(uploadToastId);
        toast.error('Dosya yüklenirken bir hata oluştu', {
          description: err.message || 'Lütfen tekrar deneyin.',
        });
        setIsUploading(false);
        return;
      } finally {
        setIsUploading(false);
      }
    }

    // Call onSendMessage with text, attachment metadata, and active reply
    onSendMessage(inputText, uploadedAttachments, replyingTo);

    // Reset input states
    setInputText('');
    setReplyingTo(null);
    clearAllPendingFiles();
    setShowEmojiPicker(false);
    setShowGifPicker(false);

    if (onTyping) {
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      lastTypingSentRef.current = 0;
      onTyping(false);
    }

    // Force instant scroll down on own send
    setTimeout(() => scrollToBottom('smooth'), 50);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    } else if (e.key === 'Escape' && replyingTo) {
      e.preventDefault();
      setReplyingTo(null);
    }
  };

  const addEmoji = (emoji) => {
    setInputText((prev) => prev + emoji);
    setShowEmojiPicker(false);
  };

  // Handle selecting a GIF from the GIF picker
  const handleSelectGif = (gif) => {
    if (!gif) return;
    const cleanTitle = (gif.title || 'GIF').replace(/[\r\n\t]+/g, ' ').slice(0, 40).trim() || 'GIF';
    const gifAttachment = {
      id: `gif_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: `${cleanTitle}.gif`,
      size: 0,
      type: 'image/gif',
      url: gif.original || gif.preview,
      isGif: true,
    };

    onSendMessage(inputText.trim(), [gifAttachment], replyingTo);
    setInputText('');
    setReplyingTo(null);
    setShowGifPicker(false);

    if (onTyping) {
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      lastTypingSentRef.current = 0;
      onTyping(false);
    }

    setTimeout(() => scrollToBottom('smooth'), 50);
  };

  // Handle start replying to a message
  const handleStartReply = (msg, resolvedAuthorName, isMe = false) => {
    let previewText = msg.lines?.[0] || '';
    if (!previewText && typeof msg.text === 'string') previewText = msg.text.trim();
    if (!previewText && msg.attachments?.length > 0) {
      const att = msg.attachments[0] || {};
      const type = (att.type || '').toLowerCase();
      const name = (att.name || '').toLowerCase();
      const url = (att.url || '').toLowerCase();

      const isGif = Boolean(
        att.isGif ||
        type === 'image/gif' ||
        type.includes('gif') ||
        name.endsWith('.gif') ||
        url.includes('.gif') ||
        url.includes('giphy.com') ||
        url.includes('tenor.com')
      );
      if (isGif) {
        previewText = '🎬 GIF';
      } else if (
        att.isVideo ||
        type.startsWith('video/') ||
        /\.(mp4|mov|webm|mkv|avi)($|\?)/i.test(name) ||
        /\.(mp4|mov|webm|mkv|avi)($|\?)/i.test(url)
      ) {
        previewText = '🎥 Video';
      } else if (
        att.isAudio ||
        type.startsWith('audio/') ||
        /\.(mp3|wav|ogg|m4a|aac)($|\?)/i.test(name) ||
        /\.(mp3|wav|ogg|m4a|aac)($|\?)/i.test(url)
      ) {
        previewText = '🎤 Ses kaydı';
      } else if (
        att.isImage ||
        type.startsWith('image/') ||
        /\.(png|jpe?g|webp|bmp|svg)($|\?)/i.test(name) ||
        /\.(png|jpe?g|webp|bmp|svg)($|\?)/i.test(url)
      ) {
        previewText = '📷 Fotoğraf';
      } else {
        const isHashOrUuid = /^[0-9a-f-]{20,}/i.test(att.name || '');
        previewText = `📎 ${att.name && !isHashOrUuid ? att.name : 'Dosya'}`;
      }
    }
    if (!previewText) previewText = 'Mesaj';

    setReplyingTo({
      id: msg.id,
      user: pickDisplayName([resolvedAuthorName, msg.user], 'Kullanıcı'),
      userId: msg.userId || msg.sender_id || msg.user_id,
      color: isMe
        ? CLASSIC_PURPLE
        : (msg.color && msg.color !== '#90ba3c' && msg.color !== CLASSIC_PURPLE
            ? msg.color
            : getUserColor(msg.userId || msg.sender_id || resolvedAuthorName, false)),
      text: previewText,
    });
    textInputRef.current?.focus();
  };

  // Scroll to original replied message with visual pulse
  const scrollToMessage = (targetId) => {
    if (!targetId) return;
    const elem = document.getElementById(`msg-${targetId}`);
    if (elem) {
      elem.scrollIntoView({ behavior: 'smooth', block: 'center' });
      elem.classList.add('bg-[#8B51FF]/15', 'ring-1', 'ring-[#8B51FF]/60');
      setTimeout(() => {
        elem.classList.remove('bg-[#8B51FF]/15', 'ring-1', 'ring-[#8B51FF]/60');
      }, 1800);
    }
  };

  // Determine if a chat, DM, or verified group channel is currently active
  const hasActiveChat = Boolean(
    (isDmMode && (activeDmFriend || (activeChannel && activeChannel.startsWith('dm-')))) ||
    (!isDmMode && channelExists && channelData && activeChannel && activeChannel !== 'home')
  );

  // Global Ctrl+F / Cmd+F shortcut to trigger in-chat search & Escape to dismiss
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        if (chatInnerView === 'messages' && hasActiveChat) {
          e.preventDefault();
          setIsSearchOpen(true);
          setTimeout(() => searchInputRef.current?.focus(), 60);
        }
      } else if (e.key === 'Escape' && isSearchOpen) {
        handleCloseSearch();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [chatInnerView, hasActiveChat, isSearchOpen]);

  const shouldShowRightPanel = Boolean(hasActiveChat && (!isDmMode || isDmVoiceActive));

  if (!hasActiveChat) {
    return (
      <main className="flex-1 flex flex-col h-full bg-[#08080a] voys-glass-chat select-none relative overflow-hidden items-center justify-center p-6 text-center border-l border-white/5">
        <div className="max-w-md flex flex-col items-center space-y-4">
          <div className="space-y-1.5">
            <h3 className="text-sm font-bold text-gray-100 tracking-wide">
              Henüz Aktif Bir Sohbet Yok
            </h3>
            <p className="text-xs text-gray-400 leading-relaxed max-w-sm">
              Soldaki listeden bir arkadaşınızı seçebilir veya yeni bir sohbet başlatabilirsiniz.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {onOpenAddMember && (
              <button
                type="button"
                onClick={onOpenAddMember}
                className="px-4 py-2 bg-[#8B51FF] hover:bg-[#773BF5] text-white font-semibold rounded-xl text-xs transition flex items-center space-x-2 cursor-pointer"
              >
                <UserPlus size={15} />
                <span>Arkadaş Ekle</span>
              </button>
            )}
            {onOpenCreateChannel && (
              <button
                type="button"
                onClick={onOpenCreateChannel}
                className="px-4 py-2 bg-[#8B51FF] hover:bg-[#773BF5] text-white font-semibold rounded-xl text-xs transition flex items-center space-x-2 cursor-pointer"
              >
                <Plus size={15} />
                <span>Yeni Grup Oluştur</span>
              </button>
            )}
          </div>
        </div>
      </main>
    );
  }

  return (
    <div
      {...getRootProps()}
      className="flex-1 flex flex-col bg-[#08080a] voys-glass-chat relative min-w-0 h-full overflow-hidden"
    >
      <input {...getInputProps()} />

      {/* Drag and Drop Fullscreen Overlay (Windows Desktop & Browser) */}
      {(isDragActive || isWindowDragging) && (
        <div className="absolute inset-0 bg-[#08080a]/95 z-50 flex flex-col items-center justify-center p-6 select-none pointer-events-none">
          <div className="w-full h-full max-w-2xl max-h-[85%] border-2 border-dashed border-indigo-500/80 rounded-3xl bg-[#121216]/90 flex flex-col items-center justify-center p-8 text-center relative overflow-hidden">
            {/* Static Icon Container */}
            <div className="w-20 h-20 rounded-3xl bg-indigo-500/15 border border-indigo-500/40 text-indigo-400 flex items-center justify-center mb-5">
              <UploadCloud size={40} className="text-indigo-400" />
            </div>

            {/* Main Title */}
            <h3 className="text-xl font-bold text-white tracking-wide">
              Dosyayı Buraya Bırakın
            </h3>

            {/* Description */}
            <p className="text-sm text-gray-300 mt-2 max-w-md leading-relaxed">
              Masaüstünden sürüklediğiniz resim, video ve belgeler otomatik olarak{' '}
              <span className="text-indigo-400 font-semibold">Supabase Storage</span>'a yüklenip sohbette paylaşılır.
            </p>

            {/* Media Type Badges */}
            <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
              <span className="px-3 py-1 rounded-full text-[11px] font-semibold bg-white/5 border border-white/10 text-emerald-300">
                📷 Görseller (PNG, JPG, GIF, WebP)
              </span>
              <span className="px-3 py-1 rounded-full text-[11px] font-semibold bg-white/5 border border-white/10 text-sky-300">
                🎬 Videolar (MP4, WebM, MOV)
              </span>
              <span className="px-3 py-1 rounded-full text-[11px] font-semibold bg-white/5 border border-white/10 text-amber-300">
                📄 Belgeler & Kod (PDF, ZIP, TXT)
              </span>
            </div>

            {/* Security and Size Information */}
            <div className="mt-5 text-[11px] text-gray-400 font-mono flex items-center space-x-1.5">
              <ShieldCheck size={14} className="text-indigo-400" />
              <span>Maksimum dosya boyutu: 50 MB • Güvenli Supabase Storage</span>
            </div>
          </div>
        </div>
      )}

      {/* Top Header Bar (Channel or Direct Message) - Sadece normal mesajlaşma görünümünde gösterilir */}
      {chatInnerView === 'messages' && (
        <div className="min-h-[50px] px-2 sm:px-3 py-2 border-b border-white/5 flex items-center justify-between bg-[#0c0c0e] voys-chat-header select-none z-30 relative flex-shrink-0">
          <div className="flex items-center min-w-0">
              {isDmMode && activeDmFriend ? (
                /* Direct Message User Profile Header */
                <div className="flex items-center space-x-2 min-w-0">
                  {/* Back to Channels button on mobile / desktop */}
                  {onBackToChannels && (
                    <button
                      type="button"
                      onClick={onBackToChannels}
                      title="Sohbeti Kapat"
                      className="text-gray-400 hover:text-white p-1 rounded-lg hover:bg-white/10 transition flex-shrink-0"
                    >
                      <ArrowLeft size={16} />
                    </button>
                  )}

              {/* Friend Avatar (Tıklandığında büyük ekranda açar, sesli aramada konuşma halkası ve sağ tık menüsü gösterir) */}
              {(() => {
                const dmCallMember = (callMembers || []).find(
                  (m) => m && m.id !== currentUser?.id && (
                    m.id === activeDmFriend?.id ||
                    m.userId === activeDmFriend?.id ||
                    (m.name && activeDmFriend?.name && m.name.toLowerCase() === activeDmFriend.name.toLowerCase()) ||
                    isDmMode
                  )
                );

                return (
                  <div
                    onClick={(e) => {
                      e.stopPropagation();
                      const avatarUrl = activeDmFriend?.avatar || activeDmFriend?.avatar_url || activeDmFriend?.avatarUrl || null;
                      setActiveMediaModal({
                        url: avatarUrl,
                        name: `${activeDmFriend?.name || 'Kullanıcı'} - Profil Fotoğrafı`,
                        fallbackUser: activeDmFriend,
                        isProfile: true,
                      });
                    }}
                    onContextMenu={(e) => {
                      if (isInCall && (dmCallMember || activeDmFriend)) {
                        openVoiceContextMenu(e, dmCallMember || activeDmFriend);
                      }
                    }}
                    className="relative flex-shrink-0 cursor-pointer hover:opacity-85 hover:scale-105 active:scale-95 transition"
                    title={isInCall ? 'Profil fotoğrafını büyüt (Ses ayarları için sağ tıkla)' : 'Profil fotoğrafını büyüt'}
                  >
                    <UserAvatar
                      user={activeDmFriend}
                      size="md"
                      showStatus={false}
                      status={activeDmFriend.status}
                    />
                  </div>
                );
              })()}

              {/* Friend Name & Realtime Presence Status (Tıklandığında Kişi Bilgisini açar) */}
              <div
                onClick={() => setChatInnerView('userInfo')}
                className="min-w-0 flex flex-col cursor-pointer group transition"
                title="Kişi bilgisini görüntüle"
              >
                <div className="flex items-center space-x-1.5">
                  <span className={`text-[13px] font-bold truncate group-hover:text-indigo-300 transition ${activeDmFriend.isOnline ? 'text-white' : 'text-gray-400'}`}>
                    {activeDmFriend.name}
                  </span>
                  {activeDmFriend.hasCrown && (
                    <Crown size={12} className="text-amber-400 fill-amber-400 flex-shrink-0" />
                  )}
                </div>

                {/* Substatus / Realtime Status */}
                <div className="text-[11px] truncate flex items-center space-x-1.5">
                  {activeDmFriend.status === 'dnd' ? (
                    <span className="text-rose-400 font-medium truncate">
                      Rahatsız Etmeyin{activeDmFriend.substatus && !['Çevrimiçi', 'Rahatsız Etmeyin', 'Boşta', 'Çevrimdışı', 'P2P Bağlantısı'].includes(activeDmFriend.substatus) ? ` - ${activeDmFriend.substatus}` : ''}
                    </span>
                  ) : (activeDmFriend.status === 'idle' || activeDmFriend.isAway) ? (
                    <span className="text-amber-400 font-medium truncate">
                      Boşta{activeDmFriend.substatus && !['Çevrimiçi', 'Rahatsız Etmeyin', 'Boşta', 'Çevrimdışı', 'P2P Bağlantısı'].includes(activeDmFriend.substatus) ? ` - ${activeDmFriend.substatus}` : ''}
                    </span>
                  ) : activeDmFriend.isOnline ? (
                    <span className="text-emerald-400 font-medium truncate">
                      {activeDmFriend.substatus && !['Çevrimiçi', 'Boşta', 'Rahatsız Etmeyin', 'Çevrimdışı', 'P2P Bağlantısı'].includes(activeDmFriend.substatus) ? activeDmFriend.substatus : 'Çevrimiçi'}
                    </span>
                  ) : (
                    <span className="text-gray-500 truncate">{activeDmFriend.lastSeen || 'Çevrimdışı'}</span>
                  )}
                </div>
              </div>
            </div>
          ) : !hasActiveChat ? (
            /* Empty Home Header (When user is not yet added to any group) */
            <div className="flex items-center space-x-2.5 min-w-0">
              <div className="w-9 h-9 rounded-full bg-gradient-to-br from-indigo-500/20 to-emerald-500/20 border border-white/10 flex items-center justify-center text-indigo-300 shadow-sm flex-shrink-0">
                <Users size={17} />
              </div>
              <div className="min-w-0 flex flex-col">
                <span className="text-[13px] font-bold text-white truncate">Voys</span>
                <span className="text-[11px] text-gray-400 truncate">Henüz katıldığınız bir grup yok</span>
              </div>
            </div>
          ) : (
            /* Group Chat Header - Identical design & size to personal DM chat */
            <div className="flex items-center space-x-2 min-w-0">
              {/* Back to Channels button on mobile / desktop */}
              {onBackToChannels && (
                <button
                  type="button"
                  onClick={onBackToChannels}
                  title="Sohbeti Kapat"
                  className="text-gray-400 hover:text-white p-1 rounded-lg hover:bg-white/10 transition flex-shrink-0"
                >
                  <ArrowLeft size={16} />
                </button>
              )}

              {/* Group Avatar (Tıklandığında büyük ekranda açar) */}
              <div
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveMediaModal({
                    url: currentGroupAvatar || null,
                    name: `${channelData?.name || (typeof activeChannel === 'string' ? activeChannel.replace(/^(text-|voice-)/, '') : 'Grup')} - Grup Fotoğrafı`,
                    isGroup: true,
                    isProfile: true,
                  });
                }}
                className="relative flex-shrink-0 cursor-pointer hover:opacity-85 hover:scale-105 active:scale-95 transition"
                title="Grup fotoğrafını büyüt"
              >
                {currentGroupAvatar ? (
                  <FreezeGifImage
                    src={currentGroupAvatar}
                    alt={channelData?.name || 'Grup'}
                    className="w-9 h-9 rounded-full object-cover shadow-sm flex-shrink-0"
                  />
                ) : (
                  <div className="w-9 h-9 rounded-full bg-gradient-to-br from-indigo-500/25 to-purple-600/30 flex items-center justify-center text-indigo-300 shadow-sm flex-shrink-0">
                    <Users size={18} />
                  </div>
                )}
              </div>

              {/* Group Name & Realtime Member Count Subtitle (Tıklandığında Grup Bilgisini açar) */}
              <div
                onClick={() => setChatInnerView('userInfo')}
                className="min-w-0 flex flex-col cursor-pointer group transition"
                title="Grup bilgisini görüntüle"
              >
                <div className="flex items-center space-x-1.5">
                  <span className="text-[13px] font-bold text-white group-hover:text-indigo-300 transition truncate">
                    {activeChannel === 'home'
                      ? 'Home'
                      : (channelData?.name || (typeof activeChannel === 'string' ? activeChannel.replace(/^(text-|voice-)/, '') : 'Grup'))}
                  </span>
                </div>

                {/* Subtitle / Realtime Members Count */}
                <div className="text-[11px] truncate flex items-center space-x-1.5 text-gray-400">
                  <span>
                    {effectiveMembers.length > 0
                      ? `${effectiveMembers.length} üye${onlineMembers.length > 0 ? `, ${onlineMembers.length} çevrimiçi` : ''}`
                      : 'Grup Sohbeti'}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right side of Top Bar: Universal Call Button + Search Filter */}
        {hasActiveChat && (
        <div className="flex items-center space-x-1 sm:space-x-1.5 flex-shrink-0">
          {/* Universal Call Button:
              - Sesli sohbet yokken başlatmak için telefon butonu görünür (Grup & DM).
              - Sesli sohbet aktifken veya sohbete girildiğinde üst bardaki bu buton kaybolur (katılma ve kontroller sağ paneldeki sesli menüdedir).
          */}
          {!isCallActive && !isInCall && !isConnected && (
            <button
              type="button"
              onClick={onStartCall || onToggleDmCall || onConnect}
              title="Sesli Sohbet Başlat"
              className="w-8 h-8 rounded-xl flex items-center justify-center text-gray-300 hover:text-white hover:bg-white/10 transition active:scale-95 cursor-pointer"
            >
              <Phone size={17} />
            </button>
          )}

          {/* Sohbette Mesaj Arama (Sesli Sohbet ile Üç Nokta Arasında) */}
          {isSearchOpen ? (
            <div className="flex items-center bg-[#141418] border border-white/15 focus-within:border-indigo-500/70 focus-within:ring-1 focus-within:ring-indigo-500/30 rounded-xl px-2.5 py-1 transition-all duration-200 w-36 sm:w-52 md:w-60 shadow-inner">
              <Search size={14} className="text-gray-400 flex-shrink-0 mr-1.5" />
              <input
                ref={searchInputRef}
                type="text"
                value={activeSearch}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder="Sohbette ara..."
                className="bg-transparent text-xs text-white placeholder-gray-500 focus:outline-none w-full min-w-0"
              />
              {activeSearch && (
                <span className="text-[10px] text-gray-400 font-mono flex-shrink-0 px-1 select-none">
                  {filteredMessages.length}
                </span>
              )}
              <button
                type="button"
                onClick={handleCloseSearch}
                className="w-5 h-5 rounded-md hover:bg-white/10 text-gray-400 hover:text-white flex items-center justify-center transition flex-shrink-0 ml-0.5 cursor-pointer"
                title="Aramayı Kapat (ESC)"
              >
                <X size={13} />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setIsSearchOpen(true);
                setTimeout(() => searchInputRef.current?.focus(), 60);
              }}
              title="Sohbette Ara (Ctrl+F)"
              className={`w-8 h-8 rounded-xl flex items-center justify-center transition active:scale-95 cursor-pointer ${
                activeSearch
                  ? 'bg-indigo-600/20 text-indigo-400 border border-indigo-500/30'
                  : 'text-gray-300 hover:text-white hover:bg-white/10'
              }`}
            >
              <Search size={17} />
            </button>
          )}

          {/* Chat Options Button (3 Nokta) */}
          <div className="relative" ref={optionsMenuRef}>
            <button
              type="button"
              onClick={() => setIsOptionsMenuOpen((prev) => !prev)}
              className={`w-8 h-8 rounded-full flex items-center justify-center transition ${
                isOptionsMenuOpen
                  ? 'bg-white/15 text-white'
                  : 'text-gray-400 hover:text-white hover:bg-white/10'
              }`}
              title="Seçenekler"
            >
              <MoreVertical size={17} />
            </button>

            {/* Açılır Küçük Popup (Dropdown) */}
            {isOptionsMenuOpen && (
              <>
                <div 
                  className="fixed inset-0 z-40 bg-transparent"
                  onClick={() => setIsOptionsMenuOpen(false)}
                />
                <div className="absolute right-0 top-full mt-2 w-64 bg-[#121216] border border-white/10 rounded-2xl shadow-xl p-1.5 z-50">
                  <button
                    type="button"
                    onClick={() => {
                      setIsOptionsMenuOpen(false);
                      setChatInnerView('userInfo');
                    }}
                    className="w-full flex items-center space-x-2.5 px-3 py-2 text-xs font-medium text-gray-200 hover:text-white hover:bg-white/10 rounded-xl transition text-left cursor-pointer"
                  >
                    {isDmMode ? (
                      <>
                        <User size={15} className="text-indigo-400 flex-shrink-0" />
                        <span>Kişi bilgisi</span>
                      </>
                    ) : (
                      <>
                        <Users size={15} className="text-indigo-400 flex-shrink-0" />
                        <span>Grup bilgisi</span>
                      </>
                    )}
                  </button>

                  {retention?.supported && (
                    <div className="px-3 py-2">
                      <RetentionSelect
                        key={activeChannel}
                        ttlHours={retention.ttlHours}
                        canEdit={isDmMode || isCurrentUserGroupAdmin}
                        onChange={retention.setTtl}
                      />
                    </div>
                  )}

                  {(isDmMode || isCurrentUserGroupAdmin) && (
                    <>
                      <div className="my-1 border-t border-white/5" />

                      <button
                        type="button"
                        onClick={() => {
                          setIsOptionsMenuOpen(false);
                          setIsConfirmDeleteOpen(true);
                        }}
                        className="w-full flex items-center space-x-2.5 px-3 py-2 text-xs font-medium text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 rounded-xl transition text-left cursor-pointer"
                      >
                        <Trash2 size={15} className="text-rose-400 flex-shrink-0" />
                        <span>Sohbeti temizle</span>
                      </button>
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
        )}
      </div>
      )}

      {chatInnerView === 'messages' && hasActiveChat && retention?.supported && (
        <RetentionBanner ttlHours={retention.ttlHours} />
      )}

      {/* Main Content Area OR Inline User/Group Info */}
      {chatInnerView === 'userInfo' && hasActiveChat ? (
        /* Inline Kişi Bilgisi / Kanal Bilgisi (Hesap Ayarları Düzeni) */
        <div className="relative flex-1 flex flex-col h-full min-h-0 overflow-hidden bg-[#08080a]">
          <div className="flex-1 flex flex-col h-full min-h-0 overflow-y-auto custom-scrollbar px-6 md:px-10 py-8 select-none">
            <div className="max-w-2xl mx-auto w-full space-y-6">
            {/* Header: Kişi Bilgisi veya Grup Bilgisi */}
            <div className="pb-4 border-b border-white/[0.08] flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-white tracking-tight">
                  {(selectedUserInfoUser || isDmMode) ? 'Kişi Bilgisi' : 'Grup Bilgisi'}
                </h2>
                <p className="text-xs text-gray-400 mt-1">
                  {(selectedUserInfoUser || isDmMode)
                    ? 'Kişisel profil detayları ve kullanıcı bilgileri.'
                    : 'Grup profili, katılımcı yönetimi ve grup ayarları.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setChatInnerView('messages');
                  setSelectedUserInfoUser(null);
                }}
                className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white flex items-center justify-center transition border border-white/10 cursor-pointer shadow-md flex-shrink-0 ml-4"
                title="Kapat (ESC)"
              >
                <X size={16} />
              </button>
            </div>

            {(() => {
              const targetProfileUser = selectedUserInfoUser || (isDmMode ? activeDmFriend : null);
              if (targetProfileUser) {
                const avatarUrl = targetProfileUser?.avatar || targetProfileUser?.avatar_url || targetProfileUser?.avatarUrl || null;
                const isUserOnline = Boolean(targetProfileUser.isOnline);
                const userStatus = targetProfileUser.status;

                return (
                  <div className="p-5 bg-[#111214] border border-white/10 rounded-xl space-y-5">
                    {/* Üst Kısım: Profil Fotoğrafı & Temel Bilgiler */}
                    <div className="flex flex-col sm:flex-row items-center gap-5">
                      <div
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveMediaModal({
                            url: avatarUrl,
                            name: `${targetProfileUser?.name || 'Kullanıcı'} - Profil Fotoğrafı`,
                            fallbackUser: targetProfileUser,
                            isProfile: true,
                          });
                        }}
                        className="relative group w-20 h-20 rounded-full overflow-hidden border-2 border-white/10 hover:border-[#8B51FF] flex items-center justify-center cursor-pointer transition flex-shrink-0"
                        title="Profil fotoğrafını görüntüle"
                      >
                        <UserAvatar
                          user={targetProfileUser}
                          size="2xl"
                          showStatus={false}
                          className="!w-full !h-full !rounded-full"
                        />
                        <div className="absolute inset-0 flex flex-col items-center justify-center opacity-0 group-hover:opacity-100 bg-black/60 transition text-white text-[10px] font-semibold">
                          <Eye size={16} className="mb-0.5 text-white" />
                          <span>Görüntüle</span>
                        </div>
                      </div>

                      <div className="flex-1 space-y-1.5 text-center sm:text-left min-w-0">
                        <div className="flex items-center justify-center sm:justify-start space-x-2">
                          <h3 className="text-base font-bold text-white truncate">
                            {targetProfileUser.name}
                          </h3>
                          {targetProfileUser?.hasCrown && (
                            <Crown size={14} className="text-amber-400 fill-amber-400 flex-shrink-0" />
                          )}
                        </div>
                        <p className="text-xs text-gray-400 font-mono truncate">
                          {targetProfileUser.username ? `@${targetProfileUser.username}` : (targetProfileUser.email || 'Voys Kullanıcısı')}
                        </p>
                        <div className="pt-1 flex flex-wrap items-center justify-center sm:justify-start gap-2">
                          <span className={`inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border ${
                            userStatus === 'dnd'
                              ? 'bg-rose-500/10 text-rose-300 border-rose-500/20'
                              : (userStatus === 'idle' || targetProfileUser.isAway)
                              ? 'bg-amber-500/10 text-amber-300 border-amber-500/20'
                              : isUserOnline
                              ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/20'
                              : 'bg-zinc-800 text-zinc-400 border-zinc-700'
                          }`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${
                              userStatus === 'dnd'
                                ? 'bg-rose-400'
                                : (userStatus === 'idle' || targetProfileUser.isAway)
                                ? 'bg-amber-400'
                                : isUserOnline
                                ? 'bg-emerald-400'
                                : 'bg-zinc-500'
                            }`} />
                            <span>
                              {userStatus === 'dnd'
                                ? 'Rahatsız Etmeyin'
                                : (userStatus === 'idle' || targetProfileUser.isAway)
                                ? 'Boşta'
                                : isUserOnline
                                ? 'Çevrimiçi'
                                : 'Çevrimdışı'}
                            </span>
                          </span>

                        </div>
                      </div>
                    </div>

                    {/* İnce Ayırıcı Çizgi */}
                    <div className="border-t border-white/[0.08]" />

                    {/* Alt Kısım: Detaylı Bilgiler */}
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="text-xs font-semibold text-gray-300 block mb-1.5">
                            Görünen İsim
                          </label>
                          <div className="w-full rounded-lg px-3.5 py-2.5 text-xs bg-[#161719]/80 text-gray-200 border border-white/5 select-text">
                            {targetProfileUser.name}
                          </div>
                        </div>

                        <div>
                          <label className="text-xs font-semibold text-gray-300 block mb-1.5">
                            Kullanıcı Adı
                          </label>
                          <div className="w-full rounded-lg px-3.5 py-2.5 text-xs font-mono bg-[#161719]/80 text-gray-200 border border-white/5 select-text">
                            {targetProfileUser.username ? `@${targetProfileUser.username}` : '@kullanici'}
                          </div>
                        </div>

                        <div className="sm:col-span-2">
                          <label className="text-xs font-semibold text-gray-300 block mb-1.5">
                            Biyografi / Durum
                          </label>
                          <div className="w-full rounded-lg px-3.5 py-2.5 text-xs bg-[#161719]/80 text-gray-300 border border-white/5 select-text leading-relaxed">
                            {targetProfileUser.substatus || targetProfileUser.bio || 'Henüz bir durum veya biyografi eklenmemiş.'}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              }
              return (
                <>
                  {/* Bölüm 1: Grup Profili & Fotoğrafı */}
                <div className="space-y-3">
                  <div>
                    <label className="text-xs font-bold text-gray-200 uppercase tracking-wider block">
                      GRUP FOTOĞRAFI
                    </label>
                  </div>
                  <div className="p-4 bg-[#111214] border border-white/10 rounded-xl flex flex-col sm:flex-row items-center gap-5">
                    <input
                      ref={groupFileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      onChange={handleGroupAvatarFileChange}
                      className="hidden"
                    />
                    <div
                      onClick={(e) => {
                        if (currentGroupAvatar) {
                          e.stopPropagation();
                          setActiveMediaModal({
                            url: currentGroupAvatar,
                            name: `${channelData?.name || (typeof activeChannel === 'string' ? activeChannel.replace(/^(text-|voice-)/, '') : 'Grup')} - Grup Fotoğrafı`,
                            isGroup: true,
                            isProfile: true,
                          });
                        } else if (!isUploadingGroupAvatar) {
                          groupFileInputRef.current?.click();
                        }
                      }}
                      className={`relative group w-20 h-20 rounded-full overflow-hidden border-2 flex flex-col items-center justify-center cursor-pointer transition flex-shrink-0 ${
                        currentGroupAvatar
                          ? 'border-white/10 hover:border-[#8B51FF] bg-black/40'
                          : 'bg-gradient-to-br from-indigo-500/25 to-purple-600/30 border-white/10 hover:border-[#8B51FF] text-indigo-300 shadow-sm'
                      }`}
                      title={currentGroupAvatar ? 'Grup fotoğrafını görüntüle' : 'Fotoğraf yüklemek için tıklayın'}
                    >
                      {currentGroupAvatar ? (
                        <>
                          <FreezeGifImage
                            src={currentGroupAvatar}
                            alt={channelData?.name || 'Grup'}
                            className="w-full h-full object-cover rounded-full group-hover:opacity-30 transition"
                          />
                          <div className="absolute inset-0 flex flex-col items-center justify-center opacity-0 group-hover:opacity-100 bg-black/60 rounded-full transition text-white text-[10px] font-semibold">
                            <Eye size={16} className="mb-0.5 text-white" />
                            <span>Görüntüle</span>
                          </div>
                        </>
                      ) : (
                        <>
                          <Users size={32} className="text-indigo-300 group-hover:scale-110 transition" />
                          <div className="absolute inset-0 flex flex-col items-center justify-center opacity-0 group-hover:opacity-100 bg-black/60 rounded-full transition text-white text-[10px] font-semibold">
                            <Camera size={16} className="mb-0.5 text-white" />
                            <span>Yükle</span>
                          </div>
                        </>
                      )}
                      {isUploadingGroupAvatar && (
                        <div className="absolute inset-0 flex items-center justify-center bg-black/70 rounded-full">
                          <Loader2 size={20} className="animate-spin text-white" />
                        </div>
                      )}
                    </div>

                    <div className="flex-1 space-y-1.5 text-center sm:text-left min-w-0">
                      <h3 className="text-base font-bold text-white truncate">
                        {channelData?.name || (typeof activeChannel === 'string' ? activeChannel.replace(/^(text-|voice-)/, '') : 'Grup')}
                      </h3>
                      <p className="text-xs text-gray-400">
                        Önerilen formatlar: PNG, JPG, WebP veya GIF.
                      </p>
                      <div className="pt-1 flex flex-wrap items-center justify-center sm:justify-start gap-2">
                        <button
                          type="button"
                          disabled={isUploadingGroupAvatar}
                          onClick={() => groupFileInputRef.current?.click()}
                          className="inline-flex items-center space-x-2 px-3.5 py-1.5 bg-[#8B51FF] hover:bg-[#773BF5] text-white rounded-lg text-xs font-semibold shadow transition active:scale-95 disabled:opacity-50 cursor-pointer"
                        >
                          <Upload size={13} />
                          <span>Fotoğraf Yükle</span>
                        </button>
                        {currentGroupAvatar && (
                          <button
                            type="button"
                            disabled={isUploadingGroupAvatar}
                            onClick={handleRemoveGroupAvatar}
                            className="inline-flex items-center space-x-1.5 px-2 py-1.5 text-rose-400 hover:text-rose-300 text-xs font-medium transition active:scale-95 disabled:opacity-50 cursor-pointer"
                          >
                            <Trash2 size={13} />
                            <span>Fotoğrafı Kaldır</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Bölüm 2: Grup Üyeleri & Üye Ekle */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-gray-200 uppercase tracking-wider block">
                      {isGroupInfoAddingMember
                        ? `ÜYE EKLE (${filteredGroupInfoFriends.length} Arkadaş)`
                        : `GRUP ÜYELERİ (${liveMembers.length})`}
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setIsGroupInfoAddingMember((prev) => !prev);
                        setGroupInfoAddSearch('');
                      }}
                      className={`inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold shadow transition active:scale-95 cursor-pointer ${
                        isGroupInfoAddingMember
                          ? 'bg-white/10 hover:bg-white/15 text-gray-200 border border-white/10'
                          : 'bg-[#8B51FF] hover:bg-[#773BF5] text-white'
                      }`}
                    >
                      {isGroupInfoAddingMember ? (
                        <>
                          <Users size={13} />
                          <span>Üye Listesini Gör ({liveMembers.length})</span>
                        </>
                      ) : (
                        <>
                          <UserPlus size={13} />
                          <span>Üye Ekle</span>
                        </>
                      )}
                    </button>
                  </div>
                  <div className="bg-[#111214] border border-white/10 rounded-xl overflow-hidden">
                    {isGroupInfoAddingMember ? (
                      /* Inline Üye Ekleme Alanı */
                      <div className="flex flex-col">
                        {/* Arama Alanı */}
                        <div className="p-3 border-b border-white/5 bg-white/[0.01]">
                          <div className="relative">
                            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                            <input
                              type="text"
                              value={groupInfoAddSearch}
                              onChange={(e) => setGroupInfoAddSearch(e.target.value)}
                              placeholder="Arkadaşlarınız arasında arayın..."
                              className="w-full bg-[#141418] border border-white/10 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/20 rounded-xl pl-8 pr-8 py-2 text-xs text-white placeholder-gray-500 focus:outline-none transition"
                              autoFocus
                            />
                            {groupInfoAddSearch && (
                              <button
                                type="button"
                                onClick={() => setGroupInfoAddSearch('')}
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white p-0.5 cursor-pointer"
                              >
                                <X size={12} />
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Arkadaş Listesi */}
                        <div className="divide-y divide-white/[0.04] max-h-72 overflow-y-auto overflow-x-hidden custom-scrollbar">
                          {friends.length === 0 ? (
                            <div className="p-6 text-center text-xs text-gray-400 space-y-1.5">
                              <Users size={22} className="mx-auto text-indigo-400/60" />
                              <div className="font-semibold text-gray-300">Henüz Arkadaşınız Yok</div>
                              <div className="text-[11px] text-gray-500">Gruba eklemek için önce arkadaş listenize kişi eklemelisiniz.</div>
                            </div>
                          ) : filteredGroupInfoFriends.length === 0 ? (
                            <div className="p-6 text-center text-xs text-gray-400">
                              Aramanızla eşleşen arkadaş bulunamadı.
                            </div>
                          ) : (
                            filteredGroupInfoFriends.map((friend) => {
                              const isAlready = groupMemberIdSet.has(String(friend.id));
                              const isAdding = addingMemberId === friend.id;

                              return (
                                <div
                                  key={friend.id}
                                  className="p-3 hover:bg-white/[0.03] transition flex items-center justify-between"
                                >
                                  <div className="flex items-center space-x-3 min-w-0">
                                    <UserAvatar
                                      user={friend}
                                      size="sm"
                                      showStatus={true}
                                      status={friend.status}
                                    />
                                    <div className="min-w-0">
                                      <div className="text-xs font-medium text-white truncate flex items-center space-x-1.5">
                                        <span>{friend.name || friend.username}</span>
                                        {friend.hasCrown && (
                                          <Crown size={12} className="text-amber-400 fill-amber-400 flex-shrink-0" />
                                        )}
                                      </div>
                                      <div className="text-[10px] text-gray-400 truncate">
                                        {getMemberStatusDisplay(friend)}
                                      </div>
                                    </div>
                                  </div>

                                  <div className="flex-shrink-0 ml-3">
                                    {isAlready ? (
                                      <span className="flex items-center space-x-1 text-xs font-medium text-emerald-400 select-none pr-1">
                                        <Check size={12} />
                                        <span>Üye</span>
                                      </span>
                                    ) : (
                                      <button
                                        type="button"
                                        disabled={isAdding}
                                        onClick={() => handleAddMemberFromSidebar(friend)}
                                        className="flex items-center space-x-1.5 px-3 py-1 bg-gradient-to-r from-indigo-600 to-indigo-500 hover:from-indigo-500 hover:to-indigo-400 text-white rounded-lg text-xs font-semibold shadow transition active:scale-95 disabled:opacity-50 cursor-pointer"
                                        title="Gruba Ekle"
                                      >
                                        {isAdding ? (
                                          <>
                                            <Loader2 size={12} className="animate-spin" />
                                            <span>Ekleniyor...</span>
                                          </>
                                        ) : (
                                          <>
                                            <UserPlus size={12} />
                                            <span>Ekle</span>
                                          </>
                                        )}
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })
                          )}
                        </div>

                        {/* Alt Bar: Mevcut Üye Sayısı ve Tamam Butonu */}
                        <div className="p-2.5 bg-white/[0.02] border-t border-white/5 flex items-center justify-between text-xs text-gray-400 px-3.5">
                          <span className="text-[11px]">
                            {liveMembers.length} mevcut üye
                          </span>
                          <button
                            type="button"
                            onClick={() => setIsGroupInfoAddingMember(false)}
                            className="px-3.5 py-1 bg-white/10 hover:bg-white/15 text-white rounded-lg text-xs font-semibold transition cursor-pointer"
                          >
                            Tamam
                          </button>
                        </div>
                      </div>
                    ) : (
                      /* Mevcut Üyeler Listesi */
                      <div className="divide-y divide-white/[0.04] max-h-72 overflow-y-auto overflow-x-hidden custom-scrollbar">
                        {liveMembers.map((member) => (
                          <div
                            key={member.id}
                            onContextMenu={(e) => openVoiceContextMenu(e, member, { source: 'member' })}
                            title="Seçenekler için sağ tıklayın"
                            className="p-3 hover:bg-white/[0.03] transition flex items-center justify-between cursor-context-menu"
                          >
                            <div className="flex items-center space-x-3 min-w-0">
                              <UserAvatar user={member} size="sm" showStatus={true} status={member.isOnline ? member.status : 'offline'} />
                              <div className="min-w-0">
                                <div className="text-xs font-medium text-white truncate flex items-center space-x-1.5">
                                  <span>{member.name}</span>
                                  {Boolean(
                                    member.role === 'admin' ||
                                    member.hasCrown ||
                                    (channelData?.created_by && (String(member.id) === String(channelData.created_by) || String(member.user_id) === String(channelData.created_by)))
                                  ) && (
                                    <Crown size={12} className="text-amber-400 fill-amber-400 flex-shrink-0" title="Grup Yöneticisi" />
                                  )}
                                  {member.id === currentUser?.id && (
                                    <span className="text-[10px] text-gray-400 font-semibold flex-shrink-0">(Sen)</span>
                                  )}
                                </div>
                                <div className="text-[10px] text-gray-400 truncate">
                                  {getMemberStatusDisplay(member)}
                                </div>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {retention?.supported && (
                  <div className="p-4 bg-[#111214] border border-white/10 rounded-xl">
                    <RetentionSelect
                      key={activeChannel}
                      ttlHours={retention.ttlHours}
                      canEdit={isCurrentUserGroupAdmin}
                      onChange={retention.setTtl}
                    />
                  </div>
                )}

                {/* Bölüm 3: Grup Yönetimi (Grubu Sil) */}
                {isCurrentUserGroupAdmin && activeChannel && activeChannel !== 'home' && !channelData?.is_home && (
                  <div className="space-y-3 pt-2">
                    <label className="text-xs font-bold text-rose-400/90 uppercase tracking-wider block">
                      GRUP YÖNETİMİ
                    </label>
                    <div className="p-4 bg-rose-500/[0.04] border border-rose-500/20 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <div className="text-xs font-semibold text-white">Grubu Kalıcı Olarak Sil</div>
                        <p className="text-[11px] text-gray-400">
                          Tüm grup mesajları, medya bağlantıları ve üyelikler kaldırılır.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsConfirmDeleteGroupOpen(true)}
                        className="inline-flex items-center justify-center space-x-1.5 px-3.5 py-2 rounded-lg bg-rose-600/20 hover:bg-rose-600 border border-rose-500/40 text-xs font-semibold text-rose-200 hover:text-white transition cursor-pointer flex-shrink-0"
                      >
                        <Trash2 size={13} />
                        <span>Grubu Sil</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Bölüm 4: Gruptan Ayrıl (Tüm Katılımcılar) */}
                {activeChannel && activeChannel !== 'home' && !channelData?.is_home && currentUser?.id && currentUser.id !== 'you' && (
                  <div className="pt-2">
                    <div className="p-4 bg-[#111214] border border-white/10 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <div className="text-xs font-semibold text-white">Gruptan Ayrıl</div>
                        <p className="text-[11px] text-gray-400">
                          Bu gruptan çıkarsanız sohbet listesinden kaldırılır.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={isLeavingGroup}
                        onClick={() => setIsConfirmLeaveGroupOpen(true)}
                        className="inline-flex items-center justify-center space-x-1.5 px-3.5 py-2 rounded-lg bg-rose-600/15 hover:bg-rose-600 border border-rose-500/35 text-xs font-semibold text-rose-300 hover:text-white transition cursor-pointer flex-shrink-0 disabled:opacity-50"
                      >
                        <LogOut size={13} />
                        <span>Gruptan Ayrıl</span>
                      </button>
                    </div>
                  </div>
                )}
              </>
            );
          })()}
          </div>
        </div>
      </div>
      ) : (
        /* Main Content Area: Left = Chat messages & input; Right = Channel Members */
        <div className="flex-1 flex min-h-0 relative overflow-hidden">
        <div className="flex-1 flex flex-col min-w-0 h-full relative overflow-hidden">
          {!isDmMode && hasActiveChat && (
            <button
              type="button"
              onClick={() => updateRightPanelCompact(!isRightPanelCompact)}
              className="absolute top-2.5 right-3 z-20 w-7 h-7 rounded-lg bg-[#13141a] hover:bg-[#1e1f28] border border-white/10 hover:border-white/20 text-gray-400 hover:text-white flex items-center justify-center transition cursor-pointer"
              title={isRightPanelCompact ? 'Üye menüsünü genişlet' : 'Üye menüsünü daralt'}
              aria-label={isRightPanelCompact ? 'Üye menüsünü genişlet' : 'Üye menüsünü daralt'}
            >
              {isRightPanelCompact ? <ChevronLeft size={15} /> : <ChevronRight size={15} />}
            </button>
          )}


          {/* Top Banner when Screen Shares are available but stage is hidden / minimized */}
          {availableScreenShares && availableScreenShares.length > 0 && !activeScreenShare && (
            <div className="px-3 sm:px-4 py-2 bg-gradient-to-r from-[#171329] to-[#12111d] border-b border-purple-500/20 flex items-center justify-between z-10 shrink-0">
              <div className="flex items-center space-x-2 text-xs text-purple-200 min-w-0 truncate">
                <Monitor size={14} className="text-purple-400 shrink-0 animate-pulse" />
                <span className="truncate">
                  {availableScreenShares.length === 1
                    ? `${availableScreenShares[0].userName || 'Bir kullanıcı'} ekranını paylaşıyor`
                    : `${availableScreenShares.length} kişi ekranını paylaşıyor`}
                </span>
              </div>
              <div className="flex items-center space-x-1.5 shrink-0 ml-2">
                {availableScreenShares.map((s) => (
                  <button
                    key={s.peerId}
                    type="button"
                    onClick={() => onSelectScreenShare?.(s.peerId)}
                    className="px-2.5 py-1 text-xs rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-medium transition cursor-pointer flex items-center space-x-1 shadow-sm"
                  >
                    <Play size={10} fill="currentColor" />
                    <span className="truncate max-w-[120px]">{s.userName ? `${s.userName}'i İzle` : 'İzle'}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Screen Share Stage (Takes entire chat when active and not PiP, or floats as PiP) */}
          {activeScreenShare && (
            <ScreenShareStage
              activeScreenShare={activeScreenShare}
              availableScreenShares={availableScreenShares}
              onSelectScreenShare={onSelectScreenShare}
              onStopScreenShare={onStopScreenShare}
              onCloseStage={() => onSelectScreenShare?.(null)}
              isPipMode={isScreenSharePip}
              onTogglePip={(pip) => setIsScreenSharePip(pip)}
            />
          )}

          {/* Sohbet İçi Sade Ekran Paylaşımı Kalite Ayarı Paneli */}
          {isScreenShareModalOpen && !isScreenSharing && (
            <ScreenShareModal
              isOpen={isScreenShareModalOpen}
              onClose={() => setIsScreenShareModalOpen(false)}
              onStartShare={(options) => {
                if (onStartScreenShare) {
                  return onStartScreenShare(options);
                } else if (onToggleScreenShare) {
                  return onToggleScreenShare();
                }
              }}
            />
          )}

          {/* Active Search Filter Banner */}
          {activeSearch.trim() && !isFullChatScreenShare && (
            <div className="px-3 sm:px-4 py-2 bg-[#12131a] border-b border-indigo-500/20 flex items-center justify-between text-xs text-indigo-200 select-none flex-shrink-0 z-10 shadow-sm">
              <div className="flex items-center space-x-2 truncate">
                <Search size={13} className="text-indigo-400 shrink-0" />
                <span className="truncate">
                  &ldquo;<strong className="text-white">{activeSearch}</strong>&rdquo; araması: <strong className="text-indigo-300">{filteredMessages.length}</strong> mesaj bulundu
                </span>
              </div>
              <button
                type="button"
                onClick={handleCloseSearch}
                className="text-[11px] text-gray-400 hover:text-white transition px-2 py-0.5 rounded hover:bg-white/5 cursor-pointer shrink-0 ml-2"
                title="Aramayı Kapat (ESC)"
              >
                Filtreyi Temizle
              </button>
            </div>
          )}

          {/* Channel Not Found / No Groups Empty State */}
          {!hasActiveChat && !isDmMode ? (
            <div className={`flex-1 flex flex-col items-center justify-center p-8 text-center select-none space-y-3 ${isFullChatScreenShare ? 'hidden' : ''}`}>
              <div className="w-14 h-14 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400 shadow-xl">
                {activeChannel ? <Hash size={24} /> : <Users size={24} />}
              </div>
              <div className="space-y-1.5 max-w-sm">
                <h3 className="text-sm font-bold text-gray-100 tracking-wide">
                  {activeChannel ? 'Grup Bulunamadı' : 'Henüz Bir Grubunuz Yok'}
                </h3>
                <p className="text-xs text-gray-400 leading-relaxed">
                  {activeChannel
                    ? 'Bu gruba erişiminiz yok veya grup silinmiş.'
                    : 'Bir grup yöneticisi sizi gruba eklediğinde burada görünecektir. Dilerseniz yeni bir grup oluşturabilir veya arkadaşlarınızla sohbet edebilirsiniz.'}
                </p>
              </div>
              {onOpenCreateChannel && (
                <button
                  type="button"
                  onClick={onOpenCreateChannel}
                  className="inline-flex items-center space-x-2 px-4 py-2 bg-[#8B51FF] hover:bg-[#773BF5] text-white rounded-xl text-xs font-semibold transition cursor-pointer"
                >
                  <Plus size={14} />
                  <span>Yeni Grup Oluştur</span>
                </button>
              )}
            </div>
          ) : (
            <div
              ref={scrollContainerRef}
              onScroll={handleScroll}
              onWheel={(e) => {
                if (e.deltaY < 0) userScrolledUpRef.current = true;
              }}
              className={`flex-1 px-2 md:px-4 py-3 space-y-0.5 select-text overflow-y-auto ${
                isFullChatScreenShare ? 'hidden' : ''
              } ${
                filteredMessages.length === 0 ? 'flex flex-col' : ''
              }`}
            >
              {filteredMessages.length === 0 ? (
                <div className="flex-1 my-auto flex flex-col items-center justify-center py-8 px-4 text-center select-none space-y-2">
                  <div className="space-y-1 max-w-sm">
                    <h3 className="text-sm font-bold text-gray-200 tracking-wide">
                      {activeSearch
                        ? 'Eşleşen Mesaj Yok'
                        : isDmMode && activeDmFriend
                          ? 'Sohbet Geçmişi Boş'
                          : 'Henüz mesaj yok'}
                    </h3>
                    <p className="text-xs text-gray-400 leading-relaxed">
                      {activeSearch
                        ? `"${activeSearch}" araması ile eşleşen mesaj bulunamadı.`
                        : isDmMode && activeDmFriend
                          ? `${activeDmFriend.name} ile henüz bir mesaj geçmişiniz yok. Bir merhaba diyerek konuşmayı başlatın!`
                          : 'Bu sohbette henüz mesaj paylaşılmadı. İlk mesajı siz yazarak sohbeti başlatın!'}
                    </p>
                  </div>
                </div>
              ) : (
                filteredMessages.map((msg, index) => {
                  const currentUserId = currentUser?.id || 'you';
                  const senderId = msg.userId || msg.user_id || msg.sender_id;
                  const isMe = Boolean(
                    msg.userId === 'you' ||
                    (currentUser?.id && senderId && senderId !== 'you'
                      ? String(senderId) === String(currentUser.id)
                      : (
                        (currentUser?.name && msg.user === currentUser.name) ||
                        (currentUser?.display_name && msg.user === currentUser.display_name) ||
                        (currentUser?.username && (msg.user === currentUser.username || msg.username === currentUser.username))
                      ))
                  );

                  const safeMsgUser = pickDisplayName([msg.user, msg.sender_name, msg.user_name], null);
                  const cachedSender = (!isMe && senderId) ? getCachedUserProfile(senderId) : null;
                  const resolvedProfile = isMe
                    ? {
                      id: currentUserId,
                      name: pickDisplayName([currentUser?.display_name, currentUser?.name, currentUser?.username, safeMsgUser], 'Sen (You)'),
                      avatar: currentUser?.avatar_url || currentUser?.avatar || msg.avatar,
                    }
                    : (senderId ? userProfileMap.get(senderId) : null) ||
                    (safeMsgUser ? userProfileMap.get(safeMsgUser.toLowerCase()) : null) ||
                    (isDmMode && activeDmFriend ? {
                      id: activeDmFriend.id,
                      name: activeDmFriend.name,
                      avatar: activeDmFriend.avatar || activeDmFriend.avatar_url || msg.avatar,
                    } : null) ||
                    (cachedSender ? {
                      id: cachedSender.id,
                      name: pickDisplayName([cachedSender.display_name, cachedSender.name, cachedSender.username], null),
                      avatar: cachedSender.avatar_url || cachedSender.avatar || msg.avatar,
                    } : null);

                  const messageUser = isMe
                    ? pickDisplayName([currentUser?.display_name, currentUser?.name, currentUser?.username, safeMsgUser], 'Sen (You)')
                    : pickDisplayName([resolvedProfile?.name, safeMsgUser, isDmMode ? activeDmFriend?.name : null], 'Kullanıcı');

                  const currentDate = getMessageDate(msg);
                  const prevMsg = index > 0 ? filteredMessages[index - 1] : null;
                  const prevDate = prevMsg ? getMessageDate(prevMsg) : null;

                  // Show date divider on day boundaries or for the very first message
                  const isFirstMsg = index === 0;
                  const isDifferentDay = currentDate && prevDate && !isSameDay(currentDate, prevDate);
                  const showDateDivider = (isFirstMsg && currentDate) || isDifferentDay;

                  const isGroupAdminForMsg = Boolean(
                    isGlobalAdmin ||
                    channelMembers?.some((m) => String(m.id) === String(currentUser?.id) && m.role === 'admin') ||
                    (channelData?.created_by && currentUser?.id && String(channelData.created_by) === String(currentUser.id))
                  );
                  const canDeleteMsg = Boolean(isMe || isGlobalAdmin || (!isDmMode && isGroupAdminForMsg));

                  return (
                    <React.Fragment key={msg.id}>
                      {showDateDivider && (
                        <div className="py-2.5 flex items-center justify-center select-none flex-shrink-0 my-2">
                          <div className="w-12 md:w-16 h-[1px] bg-white/10"></div>
                          <span className="text-[10.5px] md:text-[11px] text-gray-400 font-medium mx-3 tracking-wide">
                            {formatChatDateDivider(currentDate)}
                          </span>
                          <div className="w-12 md:w-16 h-[1px] bg-white/10"></div>
                        </div>
                      )}
                      <div
                        id={`msg-${msg.id}`}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setActiveReactionPickerMsgId(null);
                          setActiveMsgMenuId(activeMsgMenuId === msg.id ? null : msg.id);
                        }}
                        className="relative group/msg flex flex-col w-full py-1.5 px-2 sm:px-3 hover:bg-white/[0.025] transition-colors rounded-xl"
                      >
                      {/* Hover Floating Action Bar: Quick Reactions + Full Emoji Picker + 3 Dots More */}
                      <div
                        className={`voys-msg-action-bar absolute right-2 sm:right-3 ${
                          isFirstMsg && !showDateDivider ? 'top-0.5' : '-top-3'
                        } transition-all duration-150 z-20 flex items-center bg-[#141418] border border-white/10 rounded-lg shadow-lg px-1 py-0.5 gap-0.5 select-none ${
                          activeReactionPickerMsgId === msg.id || activeMsgMenuId === msg.id
                            ? 'opacity-100 pointer-events-auto'
                            : isOptionsMenuOpen
                              ? 'opacity-0 pointer-events-none'
                              : 'opacity-0 pointer-events-none group-hover/msg:opacity-100 group-hover/msg:pointer-events-auto'
                        }`}
                      >
                        {/* Quick Reactions */}
                        {['👍', '❤️', '😂'].map((emoji) => {
                          const hasReacted = msg.reactions?.some(r => r.emoji === emoji && r.users?.includes(currentUserId));
                          return (
                            <button
                              key={emoji}
                              type="button"
                              onClick={() => onToggleReaction?.(msg.id, emoji)}
                              className={`w-6 h-6 flex items-center justify-center rounded-md text-[13px] leading-none transition duration-100 hover:bg-white/10 hover:scale-110 active:scale-90 cursor-pointer ${
                                hasReacted ? 'bg-[#8B51FF]/25 ring-1 ring-[#8B51FF]/60' : ''
                              }`}
                              title={`Tepki: ${emoji}`}
                            >
                              {emoji}
                            </button>
                          );
                        })}

                        {/* "Tepki Ekle" Button */}
                        <button
                          type="button"
                          onClick={() => {
                            setActiveMsgMenuId(null);
                            setActiveReactionPickerMsgId(activeReactionPickerMsgId === msg.id ? null : msg.id);
                          }}
                          className={`emoji-picker-trigger w-6 h-6 flex items-center justify-center rounded-md transition cursor-pointer ${
                            activeReactionPickerMsgId === msg.id
                              ? 'text-[#a36eff] bg-[#8B51FF]/20'
                              : 'text-gray-400 hover:text-white hover:bg-white/10'
                          }`}
                          title="Tüm Emojilerle Tepki Ekle"
                        >
                          <SmilePlus size={13} />
                        </button>

                        <div className="w-px h-3.5 bg-white/10 mx-0.5" />

                        {/* "Daha Fazla" (3 Nokta) Button */}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveReactionPickerMsgId(null);
                            setActiveMsgMenuId(activeMsgMenuId === msg.id ? null : msg.id);
                          }}
                          className={`msg-options-trigger w-6 h-6 flex items-center justify-center rounded-md transition cursor-pointer ${
                            activeMsgMenuId === msg.id
                              ? 'text-[#a36eff] bg-[#8B51FF]/20'
                              : 'text-gray-400 hover:text-white hover:bg-white/10'
                          }`}
                          title="Daha fazla seçenek"
                        >
                          <MoreHorizontal size={13} />
                        </button>
                      </div>

                      {/* Floating Message Options Menu Popover anchored to this message */}
                      {activeMsgMenuId === msg.id && (
                        <div
                          className={`msg-options-menu absolute z-50 min-w-[170px] shadow-2xl rounded-xl border border-white/10 bg-[#16161b] backdrop-blur-md p-1 right-2 sm:right-3 ${
                            filteredMessages.length > 3 && index >= filteredMessages.length - 2
                              ? 'bottom-8'
                              : 'top-7'
                          } animate-in fade-in zoom-in-95 duration-100 select-none`}
                        >
                          {/* Metni Kopyala */}
                          {msg.lines && msg.lines.join('\n').trim() && (
                            <button
                              type="button"
                              onClick={() => {
                                const text = msg.lines.join('\n');
                                navigator.clipboard?.writeText(text);
                                setActiveMsgMenuId(null);
                              }}
                              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-gray-300 hover:text-white hover:bg-white/10 transition cursor-pointer text-left"
                            >
                              <Copy size={13} className="text-gray-400" />
                              <span>Metni Kopyala</span>
                            </button>
                          )}

                          {/* Yanıtla */}
                          <button
                            type="button"
                            onClick={() => {
                              handleStartReply(msg, messageUser, isMe);
                              setActiveMsgMenuId(null);
                            }}
                            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-gray-300 hover:text-white hover:bg-white/10 transition cursor-pointer text-left"
                          >
                            <Reply size={13} className="text-[#a36eff]" />
                            <span>Yanıtla</span>
                          </button>

                          {/* Mesajı Sil */}
                          {canDeleteMsg && (
                            <>
                              <div className="w-full h-px bg-white/10 my-1" />
                              <button
                                type="button"
                                onClick={async () => {
                                  setActiveMsgMenuId(null);
                                  try {
                                    if (onDeleteMessage) {
                                      await onDeleteMessage(msg.id);
                                    }
                                  } catch (err) {
                                    console.error('Mesaj silinirken hata oluştu:', err);
                                  }
                                }}
                                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-rose-400 hover:text-rose-200 hover:bg-rose-500/20 transition cursor-pointer text-left group/del"
                              >
                                <Trash2 size={13} className="text-rose-400 group-hover/del:text-rose-200" />
                                <span>Mesajı Sil</span>
                              </button>
                            </>
                          )}
                        </div>
                      )}

                      {/* Floating Emoji Picker Popover anchored to this message */}
                      {activeReactionPickerMsgId === msg.id && (
                        <div
                          className={`emoji-picker-container absolute z-50 shadow-xl rounded-2xl overflow-hidden border border-white/10 bg-[#141418] right-2 sm:right-3 ${
                            filteredMessages.length > 3 && index >= filteredMessages.length - 3
                              ? 'bottom-8'
                              : 'top-7'
                          }`}
                        >
                          <div className="bg-white/[0.02] p-2 px-3 border-b border-white/10 flex items-center justify-between text-xs text-gray-300">
                            <span className="font-semibold text-[11px] text-gray-200">Tepki Ekle</span>
                            <button
                              type="button"
                              onClick={() => setActiveReactionPickerMsgId(null)}
                              className="w-6 h-6 rounded-full bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white flex items-center justify-center transition cursor-pointer"
                            >
                              <X size={13} />
                            </button>
                          </div>
                          <Suspense fallback={<div className="w-[300px] h-[360px] flex items-center justify-center text-xs text-gray-500">Yükleniyor...</div>}>
                            <EmojiPicker
                              theme={chatSettings?.theme === 'light' ? 'light' : 'dark'}
                              onEmojiClick={(emojiData) => {
                                onToggleReaction?.(msg.id, emojiData.emoji);
                                setActiveReactionPickerMsgId(null);
                              }}
                              searchPlaceHolder="Emoji ara..."
                              width={300}
                              height={360}
                              lazyLoadEmojis
                              skinTonesDisabled
                              previewConfig={{ showPreview: false }}
                            />
                          </Suspense>
                        </div>
                      )}

                      {/* Message Content */}
                      <div className="w-full min-w-0 flex flex-col items-start">
                        {/* Quoted Message (Reply Preview) */}
                        {msg.reply_to && (() => {
                          const isReplyMe = Boolean(
                            msg.reply_to.userId === 'you' ||
                            (currentUser?.id && msg.reply_to.userId && String(msg.reply_to.userId) === String(currentUser.id)) ||
                            (currentUser?.name && msg.reply_to.user === currentUser.name) ||
                            (currentUser?.display_name && msg.reply_to.user === currentUser.display_name)
                          );
                          const replyAuthorColor = isReplyMe
                            ? CLASSIC_PURPLE
                            : (msg.reply_to.color && msg.reply_to.color !== '#90ba3c' && msg.reply_to.color !== CLASSIC_PURPLE
                                ? msg.reply_to.color
                                : getUserColor(msg.reply_to.userId || msg.reply_to.user, false));

                          return (
                            <button
                              type="button"
                              onClick={() => scrollToMessage(msg.reply_to.id)}
                              className="voys-reply-quote mb-1.5 inline-flex items-center gap-1.5 text-[11px] text-left cursor-pointer py-1 px-2.5 rounded-r-lg rounded-l-sm border-l-2 border-[#8B51FF] max-w-full transition group/reply bg-white/[0.03] hover:bg-white/[0.06] text-gray-400 hover:text-gray-200"
                              title="Orijinal mesaja git"
                            >
                              <CornerDownRight size={11} className="text-[#a36eff] flex-shrink-0" />
                              <span className="font-semibold truncate max-w-[130px]" style={{ color: replyAuthorColor }}>
                                @{pickDisplayName([msg.reply_to.user], 'Kullanıcı')}
                              </span>
                              <span className="truncate max-w-[200px] sm:max-w-md opacity-85">
                                {msg.reply_to.text}
                              </span>
                            </button>
                          );
                        })()}

                        {/* Header: Username + Crown + Timestamp (Saat) */}
                        <div className="flex items-center gap-2 leading-none mb-1 select-none">
                          <span
                            className="font-bold text-[13.5px] tracking-wide hover:underline cursor-pointer"
                            style={{
                              color: isMe
                                ? CLASSIC_PURPLE
                                : (msg.color && msg.color !== '#90ba3c' && msg.color !== CLASSIC_PURPLE
                                    ? msg.color
                                    : getUserColor(senderId || msg.userId || messageUser, false))
                            }}
                          >
                            {messageUser}
                          </span>
                          {msg.hasCrown && (
                            <Crown size={12} className="text-amber-400 fill-amber-400 flex-shrink-0" title="Grup Sahibi" />
                          )}
                          <span
                            className="text-[11px] font-mono text-gray-500 hover:text-gray-300 transition-colors cursor-default"
                            title={formatFullDateTime(msg.sentAt || msg.sent_at || msg.created_at)}
                          >
                            {formatMessageTimeOnly(msg.timestamp, msg.sentAt || msg.sent_at || msg.created_at)}
                          </span>
                        </div>

                        {/* Lines of text */}
                        {msg.lines && msg.lines.length > 0 && (
                          <div className="space-y-0.5 text-[13.5px] leading-relaxed break-words text-gray-200 max-w-full">
                            {msg.lines.map((line, idx) => (
                              <div key={idx} className="font-normal font-sans">
                                <MessageTextWithLinks text={line} highlightText={activeSearch} />
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Media & File Attachments */}
                        {msg.attachments && msg.attachments.length > 0 && (
                          <div className="mt-2.5 flex flex-wrap gap-3">
                            {msg.attachments.map((att, idx) => {
                              const mediaKey = att.id || `${msg.id}_att_${idx}`;
                              const isMediaExpired = expiredMediaKeys.has(mediaKey);
                              const ext = (att.name?.split('.').pop() || '').toLowerCase();
                              const isGif = Boolean(att.isGif || att.type === 'image/gif' || ext === 'gif');
                              const isImage = att.type?.startsWith('image/') || ext === 'gif';
                              const isVideo = att.type?.startsWith('video/');
                              const isAudio = att.type?.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'm4a', 'flac'].includes(ext);

                              if (isMediaExpired) {
                                return (
                                  <div
                                    key={att.id || idx}
                                    className="flex items-center space-x-3 px-3.5 py-2.5 rounded-2xl bg-[#111115] border border-amber-500/20 max-w-xs sm:max-w-md text-xs"
                                  >
                                    <div className="p-2 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20 flex-shrink-0">
                                      <File size={16} />
                                    </div>
                                    <div className="min-w-0">
                                      <div className="text-gray-300 font-semibold truncate">{att.name || 'Dosya'}</div>
                                      <div className="text-[11px] text-amber-300/80">
                                        Dosyanın 2 günlük süresi doldu veya silindi
                                      </div>
                                    </div>
                                  </div>
                                );
                              }

                              // Image & GIF Attachment (Constrained max dimensions, no bottom bar, no side letterbox margins)
                              if (isImage) {
                                return (
                                  <div
                                    key={att.id || idx}
                                    onClick={() => setActiveMediaModal(att)}
                                    className="group/img relative inline-block rounded-2xl overflow-hidden shadow-lg border border-white/10 hover:border-indigo-500/50 transition-all max-w-[280px] sm:max-w-[320px] cursor-pointer bg-transparent"
                                  >
                                    <FreezeGifImage
                                      src={att.url}
                                      alt={att.name || 'Görsel'}
                                      isGif={isGif}
                                      onError={() => markMediaExpired(mediaKey)}
                                      className="w-auto h-auto max-w-full max-h-[250px] sm:max-h-[280px] object-contain rounded-2xl block group-hover/img:scale-[1.01] transition-transform duration-200"
                                      loading="lazy"
                                    />
                                    {/* Hover zoom overlay */}
                                    <div className="absolute inset-0 bg-black/25 opacity-0 group-hover/img:opacity-100 transition-opacity flex items-center justify-center pointer-events-none">
                                      <div className="px-3 py-1.5 rounded-full bg-black/80 text-white text-xs font-semibold flex items-center space-x-1.5 border border-white/20 shadow-md">
                                        <Eye size={13} className="text-indigo-400" />
                                        <span>Büyüt</span>
                                      </div>
                                    </div>
                                  </div>
                                );
                              }

                              // Video Attachment (Constrained max dimensions, no bottom bar, no side letterbox margins)
                              if (isVideo) {
                                return (
                                  <div
                                    key={att.id || idx}
                                    className="relative inline-block rounded-2xl overflow-hidden border border-white/10 hover:border-indigo-500/50 shadow-lg max-w-[280px] sm:max-w-[320px] bg-black"
                                  >
                                    <video
                                      src={att.url}
                                      controls
                                      onError={() => markMediaExpired(mediaKey)}
                                      className="w-auto h-auto max-w-full max-h-[250px] sm:max-h-[280px] object-contain rounded-2xl block"
                                      preload="metadata"
                                    />
                                  </div>
                                );
                              }

                              // Audio Attachment
                              if (isAudio) {
                                return (
                                  <div
                                    key={att.id || idx}
                                    className="rounded-2xl p-3 bg-[#141418] border border-white/10 hover:border-indigo-500/40 transition max-w-xs sm:max-w-md shadow-md"
                                  >
                                    <div className="flex items-center justify-between mb-2">
                                      <div className="flex items-center space-x-2 min-w-0">
                                        <div className="w-8 h-8 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400 flex-shrink-0">
                                          <Volume2 size={16} />
                                        </div>
                                        <div className="min-w-0">
                                          <div className="text-xs font-semibold text-gray-200 truncate">{att.name}</div>
                                          <div className="text-[10px] text-gray-400 font-mono">{formatFileSize(att.size)} • Ses Kaydı</div>
                                        </div>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => handleAttachmentDownload(att, mediaKey)}
                                        className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-gray-300 hover:text-white transition flex-shrink-0 ml-2"
                                        title="Sesi İndir"
                                      >
                                        <Download size={13} />
                                      </button>
                                    </div>
                                    <audio src={att.url} controls onError={() => markMediaExpired(mediaKey)} className="w-full h-8 rounded-lg" preload="metadata" />
                                  </div>
                                );
                              }

                              // Document / Generic File Download Card
                              return (
                                <div
                                  key={att.id || idx}
                                  onClick={() => handleAttachmentDownload(att, mediaKey)}
                                  className="flex items-center space-x-3 px-3.5 py-3 rounded-2xl bg-[#141418] border border-white/10 hover:border-indigo-500/50 hover:bg-[#1a1a20] transition group/file w-full max-w-sm sm:max-w-md shadow-md cursor-pointer select-none"
                                >
                                  <div className="p-2.5 bg-white/5 group-hover/file:bg-indigo-500/20 text-indigo-400 rounded-xl flex-shrink-0 transition border border-white/5 group-hover/file:border-indigo-500/30">
                                    {getFileIcon(att.type, att.name)}
                                  </div>
                                  <div className="flex-1 min-w-0">
                                    <div className="text-xs font-semibold text-gray-200 truncate group-hover/file:text-white transition">
                                      {att.name}
                                    </div>
                                    <div className="text-[10px] text-gray-400 font-mono mt-0.5 flex items-center space-x-1.5">
                                      <span>{formatFileSize(att.size)}</span>
                                      <span>•</span>
                                      <span className="text-indigo-400 font-sans font-medium">{getFileTypeLabel(att.type, att.name)}</span>
                                    </div>
                                  </div>
                                  <div className="flex items-center space-x-1 flex-shrink-0">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleAttachmentDownload(att, mediaKey);
                                      }}
                                      className="px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-indigo-600/30 group-hover/file:bg-indigo-600 text-gray-300 group-hover/file:text-white border border-white/10 group-hover/file:border-indigo-500/40 text-xs font-semibold flex items-center space-x-1.5 transition"
                                      title="Dosyayı İndir"
                                    >
                                      <Download size={13} />
                                      <span>İndir</span>
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {/* Emoji Reactions Pill Badges */}
                        {msg.reactions && msg.reactions.length > 0 && (
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 select-none justify-start">
                            {msg.reactions.map((r) => {
                              const hasReacted = r.users?.includes(currentUserId);
                              const reactorNames = (r.users || [])
                                .map((uid) => {
                                  if (String(uid) === String(currentUserId)) return 'Sen';
                                  const mapped = userProfileMap.get(uid) || userProfileMap.get(String(uid));
                                  const cached = !mapped ? getCachedUserProfile(uid) : null;
                                  return pickDisplayName(
                                    [mapped?.name, cached?.display_name, cached?.name, cached?.username],
                                    'Kullanıcı'
                                  );
                                })
                                .filter(Boolean);
                              return (
                                <button
                                  key={r.emoji}
                                  type="button"
                                  onClick={() => onToggleReaction?.(msg.id, r.emoji)}
                                  className={`voys-reaction-pill h-[26px] inline-flex items-center gap-1.5 px-2 rounded-lg text-xs font-medium border transition active:scale-95 cursor-pointer ${
                                    hasReacted
                                      ? 'voys-reaction-pill-active bg-[#8B51FF]/20 border-[#8B51FF]/50 text-[#d4bcff]'
                                      : 'bg-white/[0.04] border-white/10 hover:border-white/20 hover:bg-white/[0.07] text-gray-300'
                                  }`}
                                  title={`${reactorNames.join(', ') || 'Kullanıcılar'} (${r.count})`}
                                >
                                  <span className="text-[13px] leading-none">{r.emoji}</span>
                                  <span className="text-[11px] font-semibold tabular-nums">{r.count}</span>
                                </button>
                              );
                            })}

                            {/* Plus button to add reaction */}
                            <button
                              type="button"
                              onClick={() => setActiveReactionPickerMsgId(activeReactionPickerMsgId === msg.id ? null : msg.id)}
                              className="emoji-picker-trigger voys-reaction-pill h-[26px] w-[26px] rounded-lg bg-white/[0.04] border border-white/10 hover:border-white/20 hover:bg-white/[0.07] text-gray-400 hover:text-white flex items-center justify-center transition cursor-pointer"
                              title="Tepki Ekle"
                            >
                              <SmilePlus size={12} />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </React.Fragment>
                );
                })
              )}
              <div ref={messagesEndRef} />
            </div>
          )}

          {/* Floating Scroll to Bottom Button */}
          {showScrollBottom && (
            <button
              type="button"
              onClick={() => scrollToBottom('smooth')}
              className="absolute bottom-20 right-6 w-9 h-9 rounded-full bg-[#141418] hover:bg-[#1e1e26] text-gray-300 hover:text-white border border-white/15 flex items-center justify-center transition-colors select-none z-20 cursor-pointer"
              title="En alta kaydır"
            >
              <ArrowDown size={16} />
            </button>
          )}

          {hasActiveChat && !isFullChatScreenShare && (
            <>
              {/* Typing Indicator */}
              <div className="h-5 px-4 text-[11px] text-gray-400 select-none flex items-center flex-shrink-0 transition-opacity duration-200">
                {typingUsers.length > 0 && (
                  <div className="text-gray-300">
                    {formatTypingText(typingUsers)}
                  </div>
                )}
              </div>

              {/* Pending Attachments Chip Bar */}
              {pendingFiles.length > 0 && (
                <div className="px-4 py-2 bg-[#0c0c0e] border-t border-white/5 flex items-center justify-between z-10 flex-shrink-0">
                  <div className="flex items-center space-x-2 overflow-x-auto py-1 max-w-full">
                    {pendingFiles.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center space-x-2 px-3 py-1.5 bg-[#141418] border border-white/10 rounded-xl text-xs text-gray-200 flex-shrink-0 shadow-sm"
                      >
                        {item.previewUrl ? (
                          <FreezeGifImage
                            src={item.previewUrl}
                            alt={item.name}
                            className="w-7 h-7 object-cover rounded-lg border border-white/10"
                          />
                        ) : (
                          <div className="text-indigo-400">
                            {getFileIcon(item.type, item.name)}
                          </div>
                        )}
                        <div className="flex flex-col min-w-0 max-w-[120px] sm:max-w-[180px]">
                          <span className="truncate font-medium">{item.name}</span>
                          <span className="text-[10px] text-gray-400 font-mono">{formatFileSize(item.size)}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => removePendingFile(item.id)}
                          className="w-5 h-5 rounded-full bg-white/5 hover:bg-rose-500/20 text-gray-400 hover:text-rose-400 flex items-center justify-center transition"
                          title="Kaldır"
                        >
                          <X size={13} />
                        </button>
                      </div>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={clearAllPendingFiles}
                    className="text-[11px] text-gray-400 hover:text-rose-400 ml-3 flex items-center space-x-1 flex-shrink-0 px-2.5 py-1 rounded-lg hover:bg-white/5 transition"
                    title="Tümünü Temizle"
                  >
                    <Trash2 size={12} />
                    <span className="hidden sm:inline">Temizle</span>
                  </button>
                </div>
              )}

              {/* Hidden File Input (Used by attachment '+' button) */}
              <input
                type="file"
                ref={fileInputRef}
                onChange={(e) => {
                  if (e.target.files) {
                    handleFilesSelected(e.target.files);
                    e.target.value = ''; // reset so same file can be picked again
                  }
                }}
                multiple
                className="hidden"
              />

              {/* Replying Preview Banner */}
              {replyingTo && (
                <div className="px-3 md:px-4 pt-2 bg-[#08080a] voys-chat-input-bar flex-shrink-0">
                  <div className="voys-reply-banner px-3.5 py-2 bg-[#141418] border border-white/10 border-l-2 border-l-[#8B51FF] rounded-xl flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Reply size={13} className="text-[#a36eff] flex-shrink-0" />
                      <span className="text-[11px] text-gray-400 flex-shrink-0">Yanıtlanıyor:</span>
                      <span
                        className="text-xs font-semibold truncate flex-shrink-0 max-w-[140px]"
                        style={{ color: replyingTo.color || CLASSIC_PURPLE }}
                      >
                        @{replyingTo.user}
                      </span>
                      <span className="text-xs text-gray-400 truncate max-w-xs sm:max-w-md">
                        {replyingTo.text}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReplyingTo(null)}
                      className="w-6 h-6 rounded-lg bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white flex items-center justify-center transition flex-shrink-0 cursor-pointer"
                      title="Yanıtı İptal Et (ESC)"
                    >
                      <X size={13} />
                    </button>
                  </div>
                </div>
              )}

              {/* Bottom Message Input Bar */}
              <div className={`${replyingTo ? 'pt-2 px-3 pb-3 md:px-4 md:pb-4' : 'p-3 md:p-4'} bg-[#08080a] voys-chat-input-bar flex items-center space-x-2 md:space-x-3 relative z-10 flex-shrink-0`}>

                {/* File Attachment Button placed directly to the left of the input box */}
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  title="Dosya veya Medya Paylaş"
                  className="w-10 h-10 text-gray-400 hover:text-white bg-white/5 hover:bg-white/10 border border-white/10 hover:border-white/20 rounded-xl transition flex items-center justify-center flex-shrink-0 group shadow-sm active:scale-95 cursor-pointer"
                >
                  <Paperclip size={16} className="text-gray-400 group-hover:text-white group-hover:scale-110 transition" />
                </button>

                {/* Input Wrapper */}
                <div className="flex-1 flex items-center bg-[#141418] voys-chat-input-wrapper border border-white/10 focus-within:border-indigo-500/50 focus-within:ring-2 focus-within:ring-indigo-500/20 rounded-2xl transition px-3.5 py-2 relative">
                  <input
                    ref={textInputRef}
                    type="text"
                    value={inputText}
                    onChange={handleInputChange}
                    onKeyDown={handleKeyDown}
                    placeholder={
                      replyingTo
                        ? `@${replyingTo.user} kişisine yanıt yaz...`
                        : isDmMode && activeDmFriend
                          ? `${activeDmFriend.name} kişisine mesaj gönder...`
                          : "Mesaj gönder..."
                    }
                    className="flex-1 bg-transparent text-sm text-[#e5e7eb] placeholder-gray-500 focus:outline-none min-w-0"
                  />

                  {/* Emoji Picker Popover */}
                  <div className="relative flex-shrink-0 ml-1">
                    {showEmojiPicker && (
                      <div className="emoji-picker-container absolute bottom-12 right-[-64px] shadow-2xl rounded-2xl overflow-hidden border border-white/10 bg-[#121216] z-50">
                        <Suspense fallback={<div className="w-[280px] h-[330px] flex items-center justify-center text-xs text-gray-500">Yükleniyor...</div>}>
                          <EmojiPicker
                            theme={chatSettings?.theme === 'light' ? 'light' : 'dark'}
                            onEmojiClick={(emojiData) => addEmoji(emojiData.emoji)}
                            searchPlaceHolder="Emoji ara..."
                            width={280}
                            height={330}
                            lazyLoadEmojis
                            skinTonesDisabled
                            previewConfig={{ showPreview: false }}
                          />
                        </Suspense>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setShowEmojiPicker(!showEmojiPicker);
                        setShowGifPicker(false);
                      }}
                      className={`emoji-button-trigger p-1.5 rounded-lg transition relative ${
                        showEmojiPicker
                          ? 'text-white bg-white/10'
                          : 'text-gray-400 hover:text-white hover:bg-white/10'
                      }`}
                      title="Emoji Ekle"
                    >
                      <Smile size={16} />
                    </button>
                  </div>

                  {/* GIF Picker Popover (between Emoji and Send button) */}
                  <div className="relative flex-shrink-0 ml-0.5">
                    {showGifPicker && (
                      <GifPicker
                        onSelectGif={handleSelectGif}
                        onClose={() => setShowGifPicker(false)}
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setShowGifPicker(!showGifPicker);
                        setShowEmojiPicker(false);
                      }}
                      className={`gif-button-trigger p-1.5 rounded-lg transition relative ${
                        showGifPicker
                          ? 'text-indigo-400 bg-white/10'
                          : 'text-gray-400 hover:text-white hover:bg-white/10'
                      }`}
                      title="GIF Gönder"
                    >
                      <GifIcon size={16} />
                    </button>
                  </div>

                  {/* Send Button or Upload Loader */}
                  {isUploading ? (
                    <div className="p-1.5 text-indigo-400 flex-shrink-0 flex items-center justify-center ml-1" title="Yükleniyor...">
                      <Loader2 size={16} className="animate-spin text-indigo-400" />
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={handleSend}
                      disabled={!inputText.trim() && pendingFiles.length === 0}
                      className={`p-1.5 rounded-lg transition flex-shrink-0 ml-1 ${
                        inputText.trim() || pendingFiles.length > 0
                          ? 'text-indigo-400 hover:text-white hover:bg-indigo-600/30'
                          : 'text-gray-500 cursor-not-allowed opacity-50'
                      }`}
                      title="Gönder"
                    >
                      <Send size={16} />
                    </button>
                  )}
                </div>


              </div>
            </>
          )}
        </div>

        {/* Right Side: Channel / Call Members Panel (Grup sohbetinde sürekli açık, kişisel DM'de yalnızca sesli sohbet varken açık) */}
        {shouldShowRightPanel && (
          <aside
            className={`flex-shrink-0 h-full border-l border-white/5 bg-[#0c0c0e] voys-glass-right-panel flex flex-col select-none overflow-y-auto z-10 custom-scrollbar transition-[width,padding] ease-out ${
              isRightPanelCompact
                ? 'w-[64px] px-1.5 py-2.5 items-center space-y-3'
                : 'w-56 md:w-64 p-3 space-y-3.5'
            }`}
          >
            {/* Sesli Sohbette Olan Kişiler (Yalnızca sesli sohbette birileri varken gösterilir) */}
            {showVoiceSection && (
              <div
                className={`w-full ${sidebarGroupMembers.length > 0 ? 'border-b border-white/10 pb-2.5' : ''} ${
                  isRightPanelCompact ? 'flex flex-col items-center space-y-2' : 'space-y-1.5'
                }`}
              >
                {!isRightPanelCompact && (
                  <div className="flex items-center justify-between px-1">
                    <span className="text-[11px] font-bold text-emerald-400 uppercase tracking-wider">
                      SESLİ SOHBET
                    </span>
                    {!isDmMode && sidebarGroupMembers.length === 0 && (
                      <button
                        type="button"
                        onClick={() => setIsAddingMember(true)}
                        className="text-[11px] text-indigo-400 hover:text-indigo-300 font-semibold flex items-center space-x-1 cursor-pointer transition"
                        title="Yeni Üye Ekle"
                      >
                        <UserPlus size={12} />
                        <span>Ekle</span>
                      </button>
                    )}
                  </div>
                )}

                <div className={isRightPanelCompact ? 'space-y-1.5 flex flex-col items-center w-full' : 'space-y-1'}>
                  {sidebarVoiceMembers.map((m, idx) => {
                    const isMe = m.id === currentUser?.id;
                    const pref = !isMe
                      ? (peerAudioPrefs[String(m.id)] || (m.peerId ? peerAudioPrefs[String(m.peerId)] : null))
                      : null;
                    const isLocallyMuted = Boolean(pref?.muted || pref?.volume === 0);
                    const isPttMember = isMe ? (inputMode === 'ptt') : Boolean(m.inputMode === 'ptt' || m.isPtt);
                    const memberMuted = Boolean(isMe ? isMuted : (!isPttMember && !m.isSpeaking && m.isMuted === true));
                    const memberDeafened = Boolean(isMe ? isDeafened : m.isDeafened === true);
                    const memberSpeaking = Boolean(
                      isMe
                        ? (!isMuted && !isDeafened && (isSpeaking || (inputMode === 'ptt' && isPttActive)))
                        : (!memberMuted && !memberDeafened && !isDeafened && !isLocallyMuted && m.isSpeaking)
                    );
                    const memberScreenShare = (availableScreenShares || []).find((s) =>
                      (isMe && s.isLocal) ||
                      (!isMe && !s.isLocal && (
                        s.peerId === m.peerId ||
                        s.peerId === m.id ||
                        s.userId === m.id ||
                        (s.userName && m.name && s.userName.toLowerCase() === m.name.toLowerCase())
                      ))
                    );
                    const isSharingScreen = Boolean(memberScreenShare);
                    const isBeingWatched = Boolean(isSharingScreen && activeScreenShare?.peerId === memberScreenShare?.peerId);
                    const voiceStatusLabel = isSharingScreen
                      ? (isBeingWatched ? 'Ekran Paylaşıyor • İzleniyor' : 'Ekran Paylaşıyor')
                      : memberDeafened
                        ? 'Sağırlaştırıldı'
                        : memberMuted
                          ? 'Mikrofon Kapalı'
                          : !isMe && isLocallyMuted
                            ? 'Sesi Kapatıldı'
                            : !isMe && typeof pref?.volume === 'number' && pref.volume !== 100
                              ? `Seste • %${pref.volume}`
                              : 'Seste';
                    const voiceStatusColorClass = isSharingScreen
                      ? 'text-[#c084fc] font-medium'
                      : memberDeafened || memberMuted || (!isMe && isLocallyMuted)
                        ? 'text-rose-400/90'
                        : !isMe && typeof pref?.volume === 'number' && pref.volume > 100
                          ? 'text-amber-400/90'
                          : 'text-gray-400';
                    const iconSize = isRightPanelCompact ? 10 : 13;
                    const voiceBadgeIcon = memberDeafened || memberMuted
                      ? (memberDeafened ? <Headphones size={iconSize} /> : <MicOff size={iconSize} />)
                      : (!isMe && isLocallyMuted ? <VolumeX size={iconSize} /> : null);
                    const voiceBadgeTitle = memberDeafened
                      ? 'Sağırlaştırıldı'
                      : memberMuted
                        ? 'Mikrofon Kapalı'
                        : 'Sesi Kapatıldı';
                    const memberKey = m.peerId || m.id || `call-member-${idx}`;

                    if (isRightPanelCompact) {
                      return (
                        <div
                          key={memberKey}
                          onClick={(e) => {
                            if (isSharingScreen && !isBeingWatched) {
                              onSelectScreenShare?.(memberScreenShare.peerId);
                            } else {
                              openVoiceContextMenu(e, m);
                            }
                          }}
                          onContextMenu={(e) => openVoiceContextMenu(e, m)}
                          className="relative p-1 rounded-xl hover:bg-white/[0.06] transition cursor-pointer flex items-center justify-center"
                          title={`${m.name || 'Katılımcı'}${isMe ? ' (Sen)' : ''} • ${voiceStatusLabel}${isSharingScreen && !isBeingWatched ? ' (İzlemek için tıklayın)' : ' (Ses ayarı için tıklayın)'}`}
                        >
                          <UserAvatar
                            user={m}
                            size="sm"
                            showStatus={false}
                            isSpeaking={memberSpeaking}
                          />
                          {voiceBadgeIcon ? (
                            <span
                              className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#13141a] border border-rose-500/40 text-rose-400 flex items-center justify-center shadow"
                              title={voiceBadgeTitle}
                            >
                              {voiceBadgeIcon}
                            </span>
                          ) : isSharingScreen ? (
                            <span
                              className={`absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#13141a] border ${
                                isBeingWatched ? 'border-purple-500/80 text-purple-300' : 'border-[#8B51FF]/50 text-[#c084fc]'
                              } flex items-center justify-center shadow`}
                              title={isBeingWatched ? 'Ekran Paylaşımı (İzleniyor)' : 'Ekran Paylaşımı (İzlemek için tıklayın)'}
                            >
                              <Monitor size={9} />
                            </span>
                          ) : null}
                        </div>
                      );
                    }

                    return (
                      <div
                        key={memberKey}
                        onClick={(e) => openVoiceContextMenu(e, m)}
                        onContextMenu={(e) => openVoiceContextMenu(e, m)}
                        className="flex items-center space-x-2.5 p-2 rounded-xl hover:bg-white/[0.06] transition cursor-pointer group"
                        title="Ses seviyesini ve seçenekleri ayarlamak için tıklayın"
                      >
                        <div className="relative flex-shrink-0">
                          <UserAvatar
                            user={m}
                            size="sm"
                            showStatus={false}
                            isSpeaking={memberSpeaking}
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center space-x-1">
                            <span className="text-xs font-semibold text-gray-100 group-hover:text-white truncate">
                              {m.name || 'Katılımcı'}
                            </span>
                            {m.role === 'admin' && (
                              <Crown size={12} className="text-amber-400 fill-amber-400 flex-shrink-0" />
                            )}
                            {isMe && (
                              <span className="text-[10px] text-gray-400 font-semibold">(Sen)</span>
                            )}
                          </div>
                          <div className="flex items-center space-x-1 truncate mt-0.5">
                            {isSharingScreen && (
                              <Monitor size={11} className="text-[#c084fc] flex-shrink-0" />
                            )}
                            <span className={`text-[10px] block truncate ${voiceStatusColorClass}`}>
                              {voiceStatusLabel}
                            </span>
                          </div>
                        </div>

                        {isSharingScreen && (
                          <div className="flex items-center shrink-0 ml-1">
                            {isBeingWatched ? (
                              <span className="px-1.5 py-0.5 rounded-md bg-purple-500/20 text-purple-300 text-[10px] font-medium flex items-center space-x-1">
                                <span className="w-1.5 h-1.5 rounded-full bg-purple-400 animate-pulse" />
                                <span>İzleniyor</span>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onSelectScreenShare?.(memberScreenShare.peerId);
                                }}
                                className="px-2 py-0.5 rounded-md bg-indigo-600/30 hover:bg-indigo-600 border border-indigo-500/40 text-[10px] text-indigo-200 hover:text-white transition flex items-center space-x-1 cursor-pointer shadow-sm"
                                title="Yayını İzle"
                              >
                                <Monitor size={10} />
                                <span>İzle</span>
                              </button>
                            )}
                          </div>
                        )}

                        {voiceBadgeIcon && (
                          <span className="text-rose-400 flex-shrink-0" title={voiceBadgeTitle}>
                            {voiceBadgeIcon}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Sesli Sohbet Kontrolleri (Ayrılma ve Mikrofon Kapatma) */}
                {isInCall ? (
                  <div
                    className={
                      isRightPanelCompact
                        ? 'flex flex-col items-center space-y-1.5 pt-1 w-full'
                        : 'flex items-center space-x-2 pt-1.5'
                    }
                  >
                    {/* Mikrofon Kapat / Aç Butonu */}
                    <button
                      type="button"
                      onClick={onToggleMute}
                      className={`${
                        isRightPanelCompact
                          ? 'w-9 h-8 flex items-center justify-center'
                          : 'flex-1 h-9 flex items-center justify-center'
                      } rounded-xl transition cursor-pointer border ${
                        isMuted
                          ? 'bg-rose-500/20 text-rose-300 border-rose-500/40 hover:bg-rose-500/30'
                          : inputMode === 'ptt' && isPttActive
                            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                            : 'bg-white/10 text-white border-white/10 hover:bg-white/15'
                      }`}
                      title={
                        isMuted
                          ? 'Mikrofonu Aç'
                          : inputMode === 'ptt'
                            ? `Bas-Konuş [${formatShortcutLabel(pttKey)}] (Mikrofonu kapatmak için tıklayın)`
                            : 'Mikrofonu Kapat'
                      }
                      aria-label={isMuted ? 'Mikrofonu Aç' : 'Mikrofonu Kapat'}
                    >
                      {isMuted ? (
                        <MicOff size={16} className="text-rose-400" />
                      ) : (
                        <Mic size={16} className={inputMode === 'ptt' && isPttActive ? 'text-emerald-400' : 'text-white'} />
                      )}
                    </button>

                    {/* Ekran Paylaşımı Butonu (Sadece İkon) */}
                    <button
                      type="button"
                      onClick={() => {
                        if (isScreenSharing) {
                          // Bu buton yayın başlatabilir ama yayını durduramaz.
                          // Eğer ekran paylaşımında sohbete dönüldüyse, ekrana geri dönmesini sağla:
                          if (!activeScreenShare) {
                            const myShare = availableScreenShares.find((s) => s.isLocal) || availableScreenShares[0];
                            if (myShare) {
                              onSelectScreenShare?.(myShare.peerId);
                            } else {
                              onSelectScreenShare?.('local');
                            }
                          }
                        } else {
                          // Yayın başlatabilir:
                          setIsScreenShareModalOpen((prev) => !prev);
                        }
                      }}
                      className={`${
                        isRightPanelCompact
                          ? 'w-9 h-8 flex items-center justify-center'
                          : 'flex-1 h-9 flex items-center justify-center'
                      } rounded-xl transition cursor-pointer border ${
                        isScreenSharing
                          ? 'bg-purple-600/20 text-purple-300 border-purple-500/40 hover:bg-purple-600/30'
                          : isScreenShareModalOpen
                          ? 'bg-white/20 text-white border-white/25 shadow-sm'
                          : 'bg-white/10 text-white border-white/10 hover:bg-white/15'
                      }`}
                      title={
                        isScreenSharing
                          ? !activeScreenShare
                            ? 'Ekran Paylaşımına Dön'
                            : 'Ekran Paylaşımı (Yayındasınız)'
                          : isScreenShareModalOpen
                          ? 'Yayın Panelini Kapat'
                          : 'Ekranını Paylaş'
                      }
                      aria-label={
                        isScreenSharing
                          ? !activeScreenShare
                            ? 'Ekran Paylaşımına Dön'
                            : 'Ekran Paylaşımı (Yayındasınız)'
                          : 'Ekranını Paylaş'
                      }
                    >
                      {isScreenSharing ? (
                        <Monitor size={16} className="text-purple-400" />
                      ) : (
                        <Monitor size={16} className="text-white" />
                      )}
                    </button>

                    {/* Ayrıl Butonu (Sadece İkon) */}
                    <button
                      type="button"
                      onClick={onLeaveCall || onToggleDmCall || onDisconnect}
                      className={`${
                        isRightPanelCompact
                          ? 'w-9 h-8 flex items-center justify-center'
                          : 'flex-1 h-9 flex items-center justify-center'
                      } rounded-xl bg-rose-600 hover:bg-rose-500 text-white transition cursor-pointer border border-rose-600 hover:border-rose-500`}
                      title="Sesli Sohbetten Ayrıl"
                      aria-label="Sesli Sohbetten Ayrıl"
                    >
                      <LogOut size={16} />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={onStartCall || onToggleDmCall || onConnect}
                    className={`${
                      isRightPanelCompact
                        ? 'w-9 h-8 mt-1 flex items-center justify-center'
                        : 'w-full mt-1.5 flex items-center justify-center space-x-1.5 py-1.5 px-3 text-xs font-bold'
                    } rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white transition cursor-pointer`}
                    title="Sese Katıl"
                    aria-label="Sese Katıl"
                  >
                    <LogIn size={isRightPanelCompact ? 16 : 14} />
                    {!isRightPanelCompact && <span>Sese Katıl</span>}
                  </button>
                )}
              </div>
            )}

            {isAddingMember && !isRightPanelCompact ? (
              <div className="flex flex-col space-y-3">
                {/* Header: Geri & Kapat */}
                <div className="flex items-center justify-between px-1 pb-1.5 border-b border-white/10">
                  <button
                    type="button"
                    onClick={() => setIsAddingMember(false)}
                    className="flex items-center space-x-1.5 text-[11px] font-bold text-indigo-400 hover:text-indigo-300 transition cursor-pointer"
                    title="Grup Üyelerine Dön"
                  >
                    <ArrowLeft size={12} />
                    <span className="uppercase tracking-wider">Kişi Ekle</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsAddingMember(false)}
                    className="w-6 h-6 rounded-lg bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white flex items-center justify-center transition border border-white/5 cursor-pointer"
                    title="Kapat"
                  >
                    <X size={12} />
                  </button>
                </div>

                {/* Filter Search Input */}
                <div className="relative">
                  <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                  <input
                    type="text"
                    value={addMemberSearch}
                    onChange={(e) => setAddMemberSearch(e.target.value)}
                    placeholder="Arkadaş ara..."
                    className="w-full bg-[#141418] border border-white/10 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/20 rounded-xl pl-7 pr-2.5 py-1.5 text-xs text-white placeholder-gray-500 focus:outline-none transition"
                    autoFocus
                  />
                  {addMemberSearch && (
                    <button
                      type="button"
                      onClick={() => setAddMemberSearch('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white cursor-pointer"
                    >
                      <X size={11} />
                    </button>
                  )}
                </div>

                {/* Friends List */}
                <div className="space-y-1 overflow-y-auto max-h-[calc(100vh-280px)] custom-scrollbar pr-0.5">
                  {friends.length === 0 ? (
                    <div className="py-6 text-center text-xs text-gray-400 bg-white/[0.02] rounded-xl border border-white/5 p-3 space-y-1.5">
                      <Users size={20} className="mx-auto text-indigo-400/60" />
                      <p className="font-semibold text-gray-300 text-xs">Henüz Arkadaş Yok</p>
                      <p className="text-[10px] text-gray-500">Gruba eklemek için önce arkadaş eklemelisiniz.</p>
                    </div>
                  ) : filteredAddFriends.length === 0 ? (
                    <div className="py-6 text-center text-[11px] text-gray-400 bg-white/[0.02] rounded-xl border border-white/5">
                      Eşleşen arkadaş bulunamadı.
                    </div>
                  ) : (
                    filteredAddFriends.map((friend) => {
                      const isAlready = memberIdSet.has(String(friend.id));
                      const isAdding = addingMemberId === friend.id;

                      return (
                        <div
                          key={friend.id}
                          className="flex items-center justify-between p-1.5 rounded-xl bg-white/[0.02] hover:bg-white/5 border border-white/5 transition group"
                        >
                          <div className="flex items-center space-x-2 min-w-0 mr-1.5">
                            <UserAvatar
                              user={friend}
                              size="sm"
                              showStatus={true}
                              status={friend.status}
                            />
                            <div className="min-w-0">
                              <div className="flex items-center space-x-1">
                                <span className="text-xs font-semibold text-gray-200 group-hover:text-white truncate">
                                  {friend.name || friend.username}
                                </span>
                                {friend.hasCrown && (
                                  <Crown size={11} className="text-amber-400 fill-amber-400 flex-shrink-0" />
                                )}
                              </div>
                              <p className="text-[10px] text-gray-400 truncate">
                                {getMemberStatusDisplay(friend)}
                              </p>
                            </div>
                          </div>

                          {isAlready ? (
                            <span className="flex-shrink-0 flex items-center space-x-1 text-[11px] font-medium text-emerald-400 select-none pr-1">
                              <Check size={11} />
                              <span>Üye</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={isAdding}
                              onClick={() => handleAddMemberFromSidebar(friend)}
                              className="flex-shrink-0 flex items-center space-x-1 px-2.5 py-1 bg-gradient-to-r from-indigo-600 to-indigo-500 hover:from-indigo-500 hover:to-indigo-400 text-white rounded-lg text-[11px] font-semibold transition active:scale-95 disabled:opacity-50 cursor-pointer shadow-sm"
                              title="Gruba Ekle"
                            >
                              {isAdding ? (
                                <Loader2 size={11} className="animate-spin" />
                              ) : (
                                <UserPlus size={11} />
                              )}
                              <span>Ekle</span>
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Back Button Footer */}
                <div className="pt-2 border-t border-white/5">
                  <button
                    type="button"
                    onClick={() => setIsAddingMember(false)}
                    className="w-full py-1.5 px-3 bg-white/5 hover:bg-white/10 text-gray-300 hover:text-white rounded-xl text-xs font-semibold border border-white/10 transition flex items-center justify-center space-x-1.5 cursor-pointer"
                  >
                    <ArrowLeft size={12} />
                    <span>Üye Listesine Dön</span>
                  </button>
                </div>
              </div>
            ) : sidebarGroupMembers.length > 0 ? (
              <>
                {/* Header: GRUP ÜYELERİ / SOHBET KATILIMCILARI */}
                {!isRightPanelCompact && (
                  <div className="flex items-center justify-between px-1">
                    <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">
                      {isDmMode ? 'SOHBET KATILIMCILARI' : 'Grup Üyeleri'}
                    </span>
                    {!isDmMode && (
                      <button
                        type="button"
                        onClick={() => setIsAddingMember(true)}
                        className="text-[11px] text-indigo-400 hover:text-indigo-300 font-semibold flex items-center space-x-1 cursor-pointer transition"
                        title="Yeni Üye Ekle"
                      >
                        <UserPlus size={12} />
                        <span>Ekle</span>
                      </button>
                    )}
                  </div>
                )}

                {/* Sesli Sohbette Olmayan Grup / Sohbet Üyeleri */}
                <div className={isRightPanelCompact ? 'space-y-1.5 flex flex-col items-center w-full' : 'space-y-1'}>
                  {[...sidebarOnlineMembers, ...sidebarOfflineMembers].map((member) => {
                    const memberStatusLabel = getMemberStatusDisplay(member);
                    const offlineOpacityClass = !member.isOnline ? 'opacity-60 hover:opacity-100' : '';

                    if (isRightPanelCompact) {
                      return (
                        <div
                          key={member.id}
                          onContextMenu={(e) => openVoiceContextMenu(e, member, { source: 'member' })}
                          title={`${member.name}${member.role === 'admin' ? ' (Yönetici)' : ''} • ${memberStatusLabel} — Seçenekler için sağ tıklayın`}
                          className={`relative p-1 rounded-xl hover:bg-white/5 transition cursor-pointer flex items-center justify-center ${offlineOpacityClass}`}
                        >
                          <UserAvatar
                            user={member}
                            size="sm"
                            isSpeaking={false}
                            showStatus={true}
                            status={member.isOnline ? member.status : 'offline'}
                          />
                        </div>
                      );
                    }

                    return (
                      <div
                        key={member.id}
                        onContextMenu={(e) => openVoiceContextMenu(e, member, { source: 'member' })}
                        title="Seçenekler için sağ tıklayın"
                        className={`flex items-center space-x-2.5 p-2 rounded-xl hover:bg-white/5 transition cursor-pointer group ${offlineOpacityClass}`}
                      >
                        <UserAvatar
                          user={member}
                          size="sm"
                          isSpeaking={false}
                          showStatus={true}
                          status={member.isOnline ? member.status : 'offline'}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center space-x-1">
                            <span className="text-xs font-semibold text-gray-200 group-hover:text-white truncate">
                              {member.name}
                            </span>
                            {Boolean(
                              member.role === 'admin' ||
                              member.hasCrown ||
                              (channelData?.created_by && (String(member.id) === String(channelData.created_by) || String(member.user_id) === String(channelData.created_by)))
                            ) && (
                              <Crown size={12} className="text-amber-400 fill-amber-400 flex-shrink-0" title="Grup Yöneticisi" />
                            )}
                            {member.id === currentUser?.id && (
                              <span className="text-[10px] text-gray-400 font-semibold flex-shrink-0">(Sen)</span>
                            )}
                          </div>

                          <p className={`text-[10px] truncate mt-0.5 ${
                            !member.isOnline || member.status === 'offline' || member.status === 'invisible'
                              ? 'text-gray-500'
                              : member.status === 'dnd'
                                ? 'text-rose-400/90'
                                : member.status === 'idle'
                                  ? 'text-amber-400/90'
                                  : 'text-gray-400'
                          }`}>
                            {memberStatusLabel}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : null}
          </aside>
        )}
      </div>
      )}

      {/* Unified Member & Voice Participant Right-Click Context Menu */}
      {voiceContextMenu?.member && (() => {
        const targetMember = voiceContextMenu.member;
        const targetId = targetMember.id || targetMember.user_id;
        const liveCallMember = (callMembers || []).find((cm) =>
          (targetMember.peerId && cm.peerId === targetMember.peerId) ||
          (targetId && cm.id === targetId)
        ) || null;
        const groupMemberMatch = liveMembers.find((m) => String(m.id) === String(targetId)) || null;
        const friendMatch = (friends || []).find((f) => String(f.id) === String(targetId)) || null;
        const incomingMatch = (incomingRequests || []).find((r) => String(r.id) === String(targetId)) || null;
        const outgoingMatch = (outgoingRequests || []).find((r) => String(r.id) === String(targetId)) || null;

        const baseTarget = liveCallMember || groupMemberMatch || targetMember;
        const liveTarget = {
          ...groupMemberMatch,
          ...friendMatch,
          ...baseTarget,
          id: targetId || baseTarget.id,
          name: pickDisplayName(
            [groupMemberMatch?.name, friendMatch?.name, baseTarget?.name, baseTarget?.display_name, baseTarget?.username],
            'Kullanıcı'
          ),
          username: [groupMemberMatch?.username, friendMatch?.username, baseTarget?.username].find(
            (u) => typeof u === 'string' && u.trim() && !isUuidLike(u)
          ) || '',
          avatar: baseTarget?.avatar || groupMemberMatch?.avatar || friendMatch?.avatar || baseTarget?.avatar_url || '',
        };

        const isMeTarget = Boolean(liveTarget.isMe || (currentUser?.id && String(liveTarget.id) === String(currentUser.id)));
        const isValidRealUser = Boolean(
          liveTarget.id &&
          liveTarget.id !== 'you' &&
          (!liveTarget.peerId || liveTarget.id !== liveTarget.peerId) &&
          !String(liveTarget.id).startsWith('peer-')
        );
        const isTargetInVoice = Boolean(liveCallMember || voiceContextMenu.source === 'voice');
        const pref = (liveTarget.id && peerAudioPrefs[liveTarget.id])
          || (liveTarget.peerId && peerAudioPrefs[liveTarget.peerId])
          || { volume: 100, muted: false };
        const targetVolume = typeof pref.volume === 'number' ? pref.volume : 100;
        const targetMuted = Boolean(pref.muted);
        const targetSpeaking = isTargetInVoice && (isMeTarget
          ? Boolean(isSpeaking && !isMuted && !isDeafened)
          : Boolean(liveTarget.isSpeaking && !liveTarget.isMuted && !liveTarget.isDeafened && !isDeafened && !targetMuted && targetVolume > 0));
        const canSendDm = Boolean(!isMeTarget && onSelectDm && isValidRealUser);
        const isVolumeModified = targetMuted || targetVolume !== 100;
        const isGroupAdminInMenu = Boolean(
          isGlobalAdmin ||
          liveMembers.some((m) => String(m.id) === String(currentUser?.id) && m.role === 'admin') ||
          (channelData?.created_by && currentUser?.id && String(channelData.created_by) === String(currentUser.id))
        );
        const canRemoveFromGroup = Boolean(
          !isMeTarget &&
          isValidRealUser &&
          !isProtectedAdminIdentity(liveTarget) &&
          !isDmMode &&
          activeChannel &&
          activeChannel !== 'home' &&
          !channelData?.is_home &&
          isGroupAdminInMenu &&
          groupMemberMatch &&
          (isGlobalAdmin || !(channelData?.created_by && String(channelData.created_by) === String(liveTarget.id)))
        );

        const copyValue = liveTarget.username ? `@${liveTarget.username}` : liveTarget.name;
        const avatarPreviewUrl = liveTarget.avatar || liveTarget.avatar_url || null;

        const handleCopyUsername = async () => {
          try {
            await navigator.clipboard.writeText(copyValue);
            toast.success('Kopyalandı', { description: `${copyValue} panoya kopyalandı.` });
          } catch {
            toast.error('Kopyalanamadı');
          }
          closeContextMenu();
        };

        const handleOpenAvatarModal = () => {
          setActiveMediaModal({
            url: avatarPreviewUrl,
            name: `${liveTarget.name || 'Kullanıcı'} - Profil Fotoğrafı`,
            fallbackUser: liveTarget,
            isProfile: true,
          });
          closeContextMenu();
        };

        const handleSendFriendReq = async () => {
          if (!currentUser?.id || currentUser.id === 'you' || !isValidRealUser || contextActionLoading) return;
          try {
            setContextActionLoading('friend');
            await dbService.sendFriendRequest(currentUser.id, liveTarget.id);
            toast.success('Arkadaşlık İsteği Gönderildi', {
              description: `${liveTarget.name} kullanıcısına istek gönderildi.`,
            });
            await onFriendshipUpdated?.();
            closeContextMenu();
          } catch (err) {
            toast.error('İstek Gönderilemedi', {
              description: err?.message || 'Lütfen tekrar deneyin.',
            });
            if (err?.code === 'ALREADY_FRIENDS' || err?.code === 'PENDING_INCOMING' || err?.code === 'PENDING_OUTGOING') {
              onFriendshipUpdated?.();
            }
            setContextActionLoading(null);
          }
        };

        const handleAcceptFriendReq = async () => {
          if (!incomingMatch?.friendshipId || contextActionLoading) return;
          try {
            setContextActionLoading('accept');
            await dbService.acceptFriendRequest(incomingMatch.friendshipId);
            toast.success('Arkadaş Eklendi', {
              description: `${liveTarget.name} ile artık arkadaşsınız.`,
            });
            await onFriendshipUpdated?.();
            closeContextMenu();
          } catch (err) {
            toast.error('İstek Kabul Edilemedi', { description: err?.message || 'Lütfen tekrar deneyin.' });
            setContextActionLoading(null);
          }
        };

        const handleRemoveOrCancelFriendship = async (friendshipId, successMsg) => {
          if (!friendshipId || contextActionLoading) return;
          try {
            setContextActionLoading('removeFriend');
            await dbService.rejectFriendRequest(friendshipId);
            toast.info(successMsg);
            await onFriendshipUpdated?.();
            closeContextMenu();
          } catch (err) {
            toast.error('İşlem Tamamlanamadı', { description: err?.message || 'Lütfen tekrar deneyin.' });
            setContextActionLoading(null);
          }
        };

        const handleKickFromGroup = async () => {
          if (!canRemoveFromGroup || contextActionLoading) return;
          if (confirmContextAction !== 'kick') {
            setConfirmContextAction('kick');
            return;
          }
          try {
            setContextActionLoading('kick');
            await dbService.removeChannelMember(activeChannel, liveTarget.id);
            onMemberRemoved?.(liveTarget.id);
            toast.success('Üye Gruptan Çıkarıldı', {
              description: `${liveTarget.name} bu gruptan çıkarıldı.`,
            });
            closeContextMenu();
          } catch (err) {
            toast.error('Üye Çıkarılamadı', { description: err?.message || 'Lütfen tekrar deneyin.' });
            setContextActionLoading(null);
          }
        };

        return (
          <div
            ref={voiceContextMenuRef}
            style={{ top: voiceContextMenu.y, left: voiceContextMenu.x }}
            onContextMenu={(e) => e.preventDefault()}
            className="fixed z-50 w-[268px] max-h-[calc(100vh-24px)] overflow-y-auto custom-scrollbar rounded-2xl bg-[#131418] border border-white/10 shadow-xl p-2 text-xs text-gray-200 select-none"
          >
            {/* Header Info */}
            <div className="flex items-center space-x-2.5 px-2 py-1.5 mb-1 border-b border-white/5">
              <button
                type="button"
                onClick={handleOpenAvatarModal}
                title="Profil fotoğrafını görüntüle"
                aria-label="Profil fotoğrafını görüntüle"
                className="relative flex-shrink-0 rounded-full cursor-pointer transition hover:opacity-90 hover:scale-105 active:scale-95 focus:outline-none"
              >
                <UserAvatar
                  user={liveTarget}
                  size="sm"
                  isSpeaking={targetSpeaking}
                  showStatus={!isTargetInVoice}
                  status={liveTarget.isOnline ? liveTarget.status : 'offline'}
                />
              </button>
              <div className="min-w-0 flex-1">
                <div className="flex items-center space-x-1">
                  <p className="text-xs font-semibold text-white truncate">
                    {liveTarget.name || 'Kullanıcı'}{isMeTarget ? ' (Sen)' : ''}
                  </p>
                  {liveTarget.role === 'admin' && (
                    <Crown size={11} className="text-amber-400 fill-amber-400 flex-shrink-0" />
                  )}
                  <button
                    type="button"
                    onClick={handleCopyUsername}
                    title={`Kullanıcı adını kopyala (${copyValue})`}
                    aria-label="Kullanıcı adını kopyala"
                    className="p-1 rounded-md text-gray-400 hover:text-white hover:bg-white/10 transition cursor-pointer flex-shrink-0"
                  >
                    <Copy size={12} />
                  </button>
                </div>
                <div className="flex items-center justify-between gap-1.5 mt-0.5">
                  <p className="text-[10px] text-gray-400 truncate">
                    {liveTarget.username ? `@${liveTarget.username}` : ''}
                  </p>
                  <span className={`text-[10px] flex-shrink-0 ml-auto ${
                    isTargetInVoice
                      ? 'text-emerald-400/90'
                      : liveTarget.isOnline
                        ? 'text-gray-400'
                        : 'text-gray-500'
                  }`}>
                    {isTargetInVoice
                      ? 'Sesli Sohbette'
                      : getMemberStatusDisplay(liveTarget)}
                  </span>
                </div>
              </div>
            </div>

            {!isMeTarget ? (
              <div className="space-y-1">
                {/* Kişi Bilgisi */}
                {isValidRealUser && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedUserInfoUser(liveTarget);
                      setChatInnerView('userInfo');
                      closeContextMenu();
                    }}
                    className="w-full flex items-center space-x-2.5 px-2.5 py-2 rounded-xl hover:bg-indigo-500/15 hover:text-white transition text-left text-gray-100 cursor-pointer font-medium"
                  >
                    <User size={14} className="text-indigo-400 flex-shrink-0" />
                    <span>Kişi Bilgisi</span>
                  </button>
                )}

                {/* Mesaj Gönder */}
                {canSendDm && (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectDm(liveTarget.id);
                      closeContextMenu();
                    }}
                    className="w-full flex items-center space-x-2.5 px-2.5 py-2 rounded-xl hover:bg-indigo-500/15 hover:text-white transition text-left text-gray-100 cursor-pointer font-medium"
                  >
                    <MessageSquare size={14} className="text-indigo-400 flex-shrink-0" />
                    <span>Mesaj Gönder</span>
                  </button>
                )}

                {isValidRealUser && (
                  incomingMatch ? (
                    <>
                      <button
                        type="button"
                        disabled={Boolean(contextActionLoading)}
                        onClick={handleAcceptFriendReq}
                        className="w-full flex items-center space-x-2.5 px-2.5 py-2 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 transition text-left cursor-pointer font-medium disabled:opacity-50"
                      >
                        {contextActionLoading === 'accept' ? (
                          <Loader2 size={14} className="animate-spin flex-shrink-0" />
                        ) : (
                          <UserCheck size={14} className="text-emerald-400 flex-shrink-0" />
                        )}
                        <span>Arkadaşlık İsteğini Kabul Et</span>
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(contextActionLoading)}
                        onClick={() => handleRemoveOrCancelFriendship(incomingMatch.friendshipId, 'Arkadaşlık isteği reddedildi')}
                        className="w-full flex items-center space-x-2.5 px-2.5 py-2 rounded-xl hover:bg-rose-500/15 text-rose-300 transition text-left cursor-pointer disabled:opacity-50"
                      >
                        <X size={14} className="text-rose-400 flex-shrink-0" />
                        <span>İsteği Reddet</span>
                      </button>
                    </>
                  ) : outgoingMatch ? (
                    <button
                      type="button"
                      disabled={Boolean(contextActionLoading)}
                      onClick={() => handleRemoveOrCancelFriendship(outgoingMatch.friendshipId, 'Arkadaşlık isteği iptal edildi')}
                      className="w-full flex items-center space-x-2.5 px-2.5 py-2 rounded-xl hover:bg-amber-500/15 text-amber-300 transition text-left cursor-pointer disabled:opacity-50"
                    >
                      {contextActionLoading === 'removeFriend' ? (
                        <Loader2 size={14} className="animate-spin flex-shrink-0" />
                      ) : (
                        <Clock size={14} className="text-amber-400 flex-shrink-0" />
                      )}
                      <span>İstek Gönderildi (İptal Et)</span>
                    </button>
                  ) : friendMatch ? (
                    <button
                      type="button"
                      disabled={Boolean(contextActionLoading)}
                      onClick={() => {
                        if (confirmContextAction !== 'unfriend') {
                          setConfirmContextAction('unfriend');
                          return;
                        }
                        handleRemoveOrCancelFriendship(friendMatch.friendshipId, `${liveTarget.name} arkadaş listenizden çıkarıldı`);
                      }}
                      className={`w-full flex items-center space-x-2.5 px-2.5 py-2 rounded-xl transition text-left cursor-pointer disabled:opacity-50 ${
                        confirmContextAction === 'unfriend'
                          ? 'bg-rose-500/20 text-rose-300 font-semibold'
                          : 'hover:bg-rose-500/10 text-gray-300 hover:text-rose-300'
                      }`}
                    >
                      {contextActionLoading === 'removeFriend' ? (
                        <Loader2 size={14} className="animate-spin flex-shrink-0" />
                      ) : (
                        <UserMinus size={14} className={confirmContextAction === 'unfriend' ? 'text-rose-400 flex-shrink-0' : 'text-gray-400 flex-shrink-0'} />
                      )}
                      <span>
                        {confirmContextAction === 'unfriend' ? 'Çıkarmayı Onayla' : 'Arkadaşlıktan Çıkar'}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={Boolean(contextActionLoading)}
                      onClick={handleSendFriendReq}
                      className="w-full flex items-center space-x-2.5 px-2.5 py-2 rounded-xl hover:bg-indigo-500/15 text-indigo-300 hover:text-indigo-200 transition text-left cursor-pointer font-medium disabled:opacity-50"
                    >
                      {contextActionLoading === 'friend' ? (
                        <Loader2 size={14} className="animate-spin flex-shrink-0" />
                      ) : (
                        <UserPlus size={14} className="text-indigo-400 flex-shrink-0" />
                      )}
                      <span>Arkadaş Ekle</span>
                    </button>
                  )
                )}

                {/* Voice Call Volume Controls (if target is in active voice session) */}
                {isTargetInVoice && (
                  <div className="border-t border-white/5 pt-1.5 mt-1 space-y-1">
                    <div className="px-2 py-2 rounded-xl bg-white/[0.03] border border-white/5">
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="flex items-center space-x-1.5 text-[11px] font-medium text-gray-300">
                          <Volume1
                            size={14}
                            className={
                              !targetMuted && targetVolume > 100
                                ? 'text-amber-400'
                                : 'text-emerald-400'
                            }
                          />
                          <span>Kullanıcı Ses Seviyesi</span>
                        </span>
                        <span
                          className={`text-[11px] font-semibold tabular-nums ${
                            targetMuted
                              ? 'text-rose-400'
                              : targetVolume > 100
                                ? 'text-amber-400'
                                : 'text-emerald-400'
                          }`}
                        >
                          {targetMuted ? 'Kapalı' : `%${targetVolume}`}
                        </span>
                      </div>
                      <div className="relative flex items-center py-0.5">
                        <span
                          className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[1.5px] h-2.5 bg-white/30 rounded-full z-0"
                          aria-hidden="true"
                        />
                        <input
                          type="range"
                          min={0}
                          max={MAX_VOLUME_PERCENT}
                          step={1}
                          value={targetMuted ? 0 : targetVolume}
                          onChange={(e) => onSetPeerVolume?.(liveTarget, Number(e.target.value))}
                          className={`relative z-10 w-full h-1.5 rounded-lg appearance-none cursor-pointer ${
                            !targetMuted && targetVolume > 100
                              ? 'accent-amber-400'
                              : 'accent-emerald-400'
                          }`}
                          style={{
                            background: getVolumeSliderFillStyle(
                              targetMuted ? 0 : targetVolume,
                              MAX_VOLUME_PERCENT
                            ),
                          }}
                        />
                      </div>
                      <div className="flex justify-between text-[9px] text-gray-500 font-mono mt-1 select-none">
                        <span>%0</span>
                        <span>%100</span>
                        <span>%200</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        onTogglePeerMute?.(liveTarget);
                        closeContextMenu();
                      }}
                      className="w-full flex items-center space-x-2.5 px-2.5 py-2 rounded-xl hover:bg-white/10 transition text-left cursor-pointer"
                    >
                      {targetMuted ? (
                        <Volume1 size={14} className="text-emerald-400 flex-shrink-0" />
                      ) : (
                        <VolumeX size={14} className="text-rose-400 flex-shrink-0" />
                      )}
                      <span className={targetMuted ? 'text-emerald-300 font-medium' : 'text-gray-200'}>
                        {targetMuted ? 'Kişinin Sesini Aç' : 'Kişinin Sesini Kapat'}
                      </span>
                    </button>

                    {isVolumeModified && (
                      <button
                        type="button"
                        onClick={() => {
                          if (targetMuted) onTogglePeerMute?.(liveTarget);
                          if (targetVolume !== 100) onSetPeerVolume?.(liveTarget, 100);
                          closeContextMenu();
                        }}
                        className="w-full flex items-center space-x-2.5 px-2.5 py-2 rounded-xl hover:bg-white/10 transition text-left text-gray-300 cursor-pointer"
                      >
                        <RotateCcw size={14} className="text-gray-400 flex-shrink-0" />
                        <span>Sesi Sıfırla (%100)</span>
                      </button>
                    )}
                  </div>
                )}

                {/* Group Admin Remove Action */}
                {canRemoveFromGroup && (
                  <div className="border-t border-white/5 pt-1 mt-1">
                    <button
                      type="button"
                      disabled={Boolean(contextActionLoading)}
                      onClick={handleKickFromGroup}
                      className={`w-full flex items-center space-x-2.5 px-2.5 py-2 rounded-xl transition text-left cursor-pointer disabled:opacity-50 ${
                        confirmContextAction === 'kick'
                          ? 'bg-rose-500/25 text-rose-200 font-semibold'
                          : 'hover:bg-rose-500/15 text-rose-400'
                      }`}
                    >
                      {contextActionLoading === 'kick' ? (
                        <Loader2 size={14} className="animate-spin flex-shrink-0" />
                      ) : (
                        <UserX size={14} className="flex-shrink-0" />
                      )}
                      <span>
                        {confirmContextAction === 'kick' ? 'Gruptan Çıkarmayı Onayla' : 'Gruptan Çıkar'}
                      </span>
                    </button>
                  </div>
                )}

                {/* Global Admin Voice Kick Action */}
                {isGlobalAdmin && !isMeTarget && isTargetInVoice && isValidRealUser && !isProtectedAdminIdentity(liveTarget) && onAdminVoiceControl && (
                  <div className="border-t border-white/5 pt-1 mt-1">
                    <button
                      type="button"
                      onClick={() => {
                        onAdminVoiceControl({
                          action: 'kick_user',
                          channelId: activeChannel,
                          targetUserId: liveTarget.id,
                        });
                        toast.success(`${liveTarget.name} sesli sohbetten çıkarıldı.`);
                        closeContextMenu();
                      }}
                      className="w-full flex items-center space-x-2.5 px-2.5 py-2 rounded-xl hover:bg-rose-500/15 text-rose-400 transition text-left cursor-pointer font-medium"
                    >
                      <LogOut size={14} className="flex-shrink-0" />
                      <span>Sesten Çıkar (Admin)</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-1">
                {isInCall && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        onToggleMute?.();
                        closeContextMenu();
                      }}
                      className="w-full flex items-center space-x-2.5 px-2.5 py-2 rounded-xl hover:bg-white/10 transition text-left cursor-pointer"
                    >
                      {isMuted ? (
                        <Mic size={14} className="text-emerald-400 flex-shrink-0" />
                      ) : (
                        <MicOff size={14} className="text-rose-400 flex-shrink-0" />
                      )}
                      <span>{isMuted ? 'Mikrofonu Aç' : 'Mikrofonu Kapat'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onToggleDeafen?.();
                        closeContextMenu();
                      }}
                      className="w-full flex items-center space-x-2.5 px-2.5 py-2 rounded-xl hover:bg-white/10 transition text-left cursor-pointer"
                    >
                      <Headphones size={14} className={isDeafened ? 'text-emerald-400 flex-shrink-0' : 'text-gray-400 flex-shrink-0'} />
                      <span>{isDeafened ? 'Sağırlaştırmayı Kapat' : 'Sağırlaştır'}</span>
                    </button>
                  </>
                )}

                {onOpenSettings && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        onOpenSettings('account');
                        closeContextMenu();
                      }}
                      className="w-full flex items-center space-x-2.5 px-2.5 py-2 rounded-xl hover:bg-white/10 transition text-left cursor-pointer"
                    >
                      <User size={14} className="text-indigo-400 flex-shrink-0" />
                      <span>Profili Düzenle</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onOpenSettings('devices');
                        closeContextMenu();
                      }}
                      className="w-full flex items-center space-x-2.5 px-2.5 py-2 rounded-xl hover:bg-white/10 transition text-left cursor-pointer"
                    >
                      <Settings2 size={14} className="text-gray-400 flex-shrink-0" />
                      <span>Ses ve Aygıt Ayarları</span>
                    </button>
                  </>
                )}

                {isInCall && (onLeaveCall || onDisconnect) && (
                  <button
                    type="button"
                    onClick={() => {
                      (onLeaveCall || onDisconnect)?.();
                      closeContextMenu();
                    }}
                    className="w-full flex items-center space-x-2.5 px-2.5 py-2 rounded-xl hover:bg-rose-500/15 text-rose-400 transition text-left border-t border-white/5 mt-1 pt-2 cursor-pointer"
                  >
                    <LogOut size={14} className="flex-shrink-0" />
                    <span>Sesli Sohbetten Ayrıl</span>
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })()}

      {/* Fullscreen Lightbox Modal for Image Previews & Profile Pictures */}
      {activeMediaModal && (() => {
        const isProfileView = Boolean(
          activeMediaModal.isProfile ||
          activeMediaModal.fallbackUser ||
          activeMediaModal.isGroup ||
          activeMediaModal.name?.includes('Profil Fotoğrafı') ||
          activeMediaModal.name?.includes('Grup Fotoğrafı')
        );

        return (
          <div
            onClick={() => setActiveMediaModal(null)}
            className="fixed top-8 inset-x-0 bottom-0 bg-black/90 z-[120] flex flex-col items-center justify-center p-4 sm:p-6 select-none animate-in fade-in duration-200"
          >
            {/* Yalnızca sağ üstte kapat (X) butonu kalır */}
            <button
              type="button"
              onClick={() => setActiveMediaModal(null)}
              className="absolute top-4 right-4 sm:top-6 sm:right-6 z-50 w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-gray-300 hover:text-white flex items-center justify-center transition border border-white/10 cursor-pointer shadow-lg"
              title="Kapat (ESC)"
            >
              <X size={18} />
            </button>

            {/* Centered Image, Video or Fallback Avatar */}
            {activeMediaModal.url && (activeMediaModal.isVideo || activeMediaModal.url?.match(/\.(mp4|webm|mov|ogg)($|\?)/i)) ? (
              <div
                onClick={(e) => e.stopPropagation()}
                className="flex items-center justify-center"
              >
                <video
                  src={activeMediaModal.url}
                  controls
                  autoPlay
                  className="max-h-[80vh] max-w-[90vw] rounded-2xl shadow-2xl object-contain border border-white/10"
                />
              </div>
            ) : (
              <ZoomableLightboxMedia
                key={activeMediaModal.url || activeMediaModal.fallbackUser?.id || activeMediaModal.name}
              >
                {activeMediaModal.url ? (
                  <FreezeGifImage
                    src={activeMediaModal.url}
                    alt={activeMediaModal.name}
                    isGif={activeMediaModal.isGif}
                    className={
                      isProfileView
                        ? "w-72 h-72 sm:w-80 sm:h-80 md:w-96 md:h-96 max-w-[85vw] max-h-[85vh] aspect-square object-cover rounded-none border border-white/15 shadow-2xl"
                        : "max-h-[80vh] max-w-[90vw] rounded-2xl shadow-2xl object-contain border border-white/10"
                    }
                  />
                ) : activeMediaModal.fallbackUser ? (
                  <div className="w-72 h-72 sm:w-80 sm:h-80 md:w-96 md:h-96 max-w-[85vw] max-h-[85vh] aspect-square bg-[#141418] border border-white/15 flex items-center justify-center shadow-2xl text-white font-bold select-none p-4 rounded-none">
                    <UserAvatar user={activeMediaModal.fallbackUser} size="full" showStatus={false} className="!w-full !h-full !text-7xl !rounded-none" />
                  </div>
                ) : (
                  <div className="w-72 h-72 sm:w-80 sm:h-80 md:w-96 md:h-96 max-w-[85vw] max-h-[85vh] aspect-square bg-gradient-to-br from-indigo-500/20 to-purple-600/30 border border-white/15 flex items-center justify-center text-indigo-300 shadow-2xl rounded-none">
                    <Users size={80} />
                  </div>
                )}
              </ZoomableLightboxMedia>
            )}
          </div>
        );
      })()}

      {/* 2. Sohbeti Sil Onay Modalı */}
      {isConfirmDeleteOpen && (
        <div 
          onClick={() => setIsConfirmDeleteOpen(false)}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 select-none animate-fade-in"
        >
          <div 
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs bg-[#121216] border border-white/10 rounded-2xl p-5 shadow-2xl space-y-4"
          >
            <div className="text-center space-y-1.5">
              <h3 className="text-sm font-bold text-white">
                {isDmMode ? 'Sohbeti Temizle' : 'Grup Sohbetini Temizle'}
              </h3>
              <p className="text-xs text-gray-400 leading-relaxed">
                {isDmMode ? (
                  <>
                    <strong className="text-white">{activeDmFriend?.name || 'Bu kişi'}</strong> ile olan sohbet geçmişi yalnızca sizin ekranınızdan temizlenecektir.
                    <br />
                    <span className="text-gray-400">Karşı taraf mesajları görmeye devam eder.</span>
                  </>
                ) : (
                  <>
                    Bu gruptaki tüm mesajlar <strong className="text-white">tüm üyeler için</strong> kalıcı olarak silinecektir.
                    <br />
                    <span className="text-rose-400/90 font-medium">Bu işlem geri alınamaz.</span>
                  </>
                )}
              </p>
            </div>

            <div className="flex items-center space-x-2.5 pt-1">
              <button
                type="button"
                disabled={isDeletingChat}
                onClick={() => setIsConfirmDeleteOpen(false)}
                className="flex-1 py-2 text-xs font-medium text-gray-300 hover:text-white bg-white/5 hover:bg-white/10 rounded-xl transition border border-white/5 cursor-pointer disabled:opacity-50"
              >
                Vazgeç
              </button>
              <button
                type="button"
                disabled={isDeletingChat}
                onClick={handleDeleteChat}
                className="flex-1 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-xl transition flex items-center justify-center space-x-1.5 cursor-pointer disabled:opacity-50"
              >
                {isDeletingChat ? (
                  <>
                    <Loader2 size={13} className="animate-spin" />
                    <span>Temizleniyor...</span>
                  </>
                ) : (
                  <span>{isDmMode ? 'Benden Temizle' : 'Herkes İçin Sil'}</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. Grubu Sil Onay Modalı */}
      {isConfirmDeleteGroupOpen && (
        <div 
          onClick={() => setIsConfirmDeleteGroupOpen(false)}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 select-none animate-fade-in"
        >
          <div 
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs bg-[#121216] border border-white/10 rounded-2xl p-5 shadow-2xl space-y-4"
          >
            <div className="text-center space-y-1.5">
              <h3 className="text-sm font-bold text-white">Grubu Sil</h3>
              <p className="text-xs text-gray-400 leading-relaxed">
                <span className="font-semibold text-white">"{channelData?.name || 'Grup'}"</span> adlı grubu silmek istediğinize emin misiniz?
                <br />
                Tüm mesajlar, dosyalar ve grup üyeliği kalıcı olarak kaldırılacaktır.
                <br />
                <span className="text-rose-400 font-semibold">Bu işlem geri alınamaz.</span>
              </p>
            </div>

            <div className="flex items-center space-x-2.5 pt-1">
              <button
                type="button"
                disabled={isDeletingGroup}
                onClick={() => setIsConfirmDeleteGroupOpen(false)}
                className="flex-1 py-2 text-xs font-medium text-gray-300 hover:text-white bg-white/5 hover:bg-white/10 rounded-xl transition border border-white/5 cursor-pointer disabled:opacity-50"
              >
                Vazgeç
              </button>
              <button
                type="button"
                disabled={isDeletingGroup}
                onClick={handleDeleteGroup}
                className="flex-1 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-xl transition flex items-center justify-center space-x-1.5 cursor-pointer disabled:opacity-50"
              >
                {isDeletingGroup ? (
                  <>
                    <Loader2 size={13} className="animate-spin" />
                    <span>Siliniyor...</span>
                  </>
                ) : (
                  <span>Grubu Sil</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. Gruptan Ayrıl Onay Modalı */}
      {isConfirmLeaveGroupOpen && (
        <div 
          onClick={() => { if (!isLeavingGroup) setIsConfirmLeaveGroupOpen(false); }}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 select-none animate-fade-in"
        >
          <div 
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs bg-[#121216] border border-white/10 rounded-2xl p-5 shadow-2xl space-y-4"
          >
            <div className="text-center space-y-1.5">
              <h3 className="text-sm font-bold text-white">Gruptan Ayrıl</h3>
              <p className="text-xs text-gray-400 leading-relaxed">
                <span className="font-semibold text-white">"{channelData?.name || 'Grup'}"</span> grubundan ayrılmak istediğinize emin misiniz?
                <br />
                Tekrar davet edilene kadar bu grubu göremezsiniz.
              </p>
            </div>

            <div className="flex items-center space-x-2.5 pt-1">
              <button
                type="button"
                disabled={isLeavingGroup}
                onClick={() => setIsConfirmLeaveGroupOpen(false)}
                className="flex-1 py-2 text-xs font-medium text-gray-300 hover:text-white bg-white/5 hover:bg-white/10 rounded-xl transition border border-white/5 cursor-pointer disabled:opacity-50"
              >
                Vazgeç
              </button>
              <button
                type="button"
                disabled={isLeavingGroup}
                onClick={handleLeaveGroup}
                className="flex-1 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-xl transition flex items-center justify-center space-x-1.5 cursor-pointer disabled:opacity-50"
              >
                {isLeavingGroup ? (
                  <>
                    <Loader2 size={13} className="animate-spin" />
                    <span>Ayrılıyor...</span>
                  </>
                ) : (
                  <span>Gruptan Ayrıl</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Grup Fotoğrafı Dairesel Kırpma Modalı */}
      <ImageCropModal
        isOpen={isGroupCropModalOpen}
        imageSrc={groupCropImageSrc}
        onClose={handleCloseGroupCropModal}
        onApply={handleApplyCroppedGroupAvatar}
        title="Grup Fotoğrafını Kırp"
        subtitle="Daire içerisindeki alan grup fotoğrafı olarak ayarlanacaktır."
      />

    </div>
  );
});
