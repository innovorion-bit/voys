import { supabase, isSupabaseConfigured, withTimeout } from '../lib/supabase';
import { createSignalVerifier } from '../utils/signalVerification';

const queryRows = async (query) => {
  const { data, error } = await withTimeout(query, 6000);
  if (error) throw error;
  return (data || []).length > 0;
};

const signalVerifier = createSignalVerifier({
  db: {
    hasSession: async () => Boolean((await withTimeout(supabase.auth.getSession(), 6000)).data?.session),
    profileExists: (id) => queryRows(supabase.from('profiles').select('id').eq('id', id).limit(1)),
    // Yükteki isDm alanına güvenilmez: iki tabloya da bakılır.
    messageExists: async (id) => (await Promise.all(
      ['channel_messages', 'direct_messages'].map((table) =>
        queryRows(supabase.from(table).select('id').eq('id', id).limit(1)))
    )).some(Boolean),
    channelHasMessages: (ids) =>
      queryRows(supabase.from('channel_messages').select('id').in('channel_id', ids).limit(1)),
  },
});

class RealtimeChatService {
  constructor() {
    this.socket = null;
    this.broadcastChannel = null;
    this.presenceBroadcastChannel = null;
    this.supabaseCallChannel = null;
    this.supabasePresenceChannel = null;
    this.supabaseAdminChannel = null;
    this.authWatcher = null;
    this.realtimeUserId = null;
    this.realtimeSetup = Promise.resolve();
    this.currentPresencePayload = null;
    this.activeVoiceChannelId = null;
    this.room = 'home';
    this.listeners = {
      message: [],
      reaction: [],
      typing: [],
      connected: [],
      presence: [],
      all_presences: [],
      call_status: [],
      call_query: [],
      account_deleted: [],
      delete_message: [],
      clear_chat: [],
      peer_mute_update: [],
      admin_voice_control: [],
    };
  }

  on(event, cb) {
    if (this.listeners[event]) {
      this.listeners[event].push(cb);
    }
  }

  off(event, cb) {
    if (this.listeners[event]) {
      this.listeners[event] = this.listeners[event].filter(fn => fn !== cb);
    }
  }

  emitLocal(event, data) {
    if (this.listeners[event]) {
      this.listeners[event].forEach(fn => fn(data));
    }
  }

  init(initialRoom = 'home') {
    this.room = initialRoom;
    this.setupBroadcastChannel(initialRoom);
    this.setupPresenceBroadcastChannel();

    // The Socket.IO server only exists inside the Vite dev server (vite.config.js).
    // Production (Vercel) has no socket endpoint, so only load the client in dev.
    if (import.meta.env.DEV && !this.socket && !this.socketLoading && typeof window !== 'undefined') {
      this.socketLoading = true;
      import('socket.io-client')
        .then(({ io }) => this.connectDevSocket(io))
        .catch((err) => console.warn('Socket.IO load error:', err))
        .finally(() => {
          this.socketLoading = false;
        });
    }
  }

  connectDevSocket(io) {
    if (this.socket) return;
    try {
      const socketUrl = window.location.origin;
      this.socket = io(socketUrl, {
        transports: ['websocket', 'polling'],
        reconnectionAttempts: 5,
        timeout: 5000,
      });

      this.socket.on('connect', () => {
        this.emitLocal('connected', true);
        this.socket.emit('join_room', this.room);
        this.socket.emit('get_presences');
      });

      this.socket.on('receive_message', (msg) => {
        if (msg.room === this.room) {
          this.emitLocal('message', msg);
        }
      });

      this.socket.on('receive_reaction', (data) => {
        if (data.room === this.room) {
          this.emitLocal('reaction', data);
        }
      });

      this.socket.on('user_typing', (data) => {
        if (data.room === this.room) {
          this.emitLocal('typing', data);
        }
      });

      // Realtime Presence listeners
      this.socket.on('presence_updated', (data) => {
        this.emitLocal('presence', data);
      });

      this.socket.on('presence_sync', (list) => {
        this.emitLocal('all_presences', list);
      });

      // Realtime In-Chat Voice Call Status listener
      this.socket.on('call_status_updated', (data) => {
        this.emitLocal('call_status', data);
      });

      // Realtime message read receipt listener
      this.socket.on('message_read', (data) => {
        this.emitLocal('message_read', data);
      });

      this.socket.on('disconnect', () => {
        this.emitLocal('connected', false);
      });
    } catch (err) {
      console.warn('Socket.IO initialization error:', err);
    }
  }

  setupBroadcastChannel(room) {
    if (typeof window === 'undefined' || !window.BroadcastChannel) return;

    if (this.broadcastChannel) {
      this.broadcastChannel.close();
      this.broadcastChannel = null;
    }

    try {
      this.broadcastChannel = new BroadcastChannel(`standupp_chat_${room}`);
      this.broadcastChannel.onmessage = (event) => {
        if (event.data?.type === 'CHAT_MESSAGE' && event.data.payload?.room === this.room) {
          this.emitLocal('message', event.data.payload);
        } else if (event.data?.type === 'MESSAGE_REACTION' && event.data.payload?.room === this.room) {
          this.emitLocal('reaction', event.data.payload);
        } else if (event.data?.type === 'USER_TYPING' && event.data.payload?.room === this.room) {
          this.emitLocal('typing', event.data.payload);
        } else if (event.data?.type === 'DELETE_MESSAGE' && event.data.payload) {
          this.emitLocal('delete_message', event.data.payload);
        } else if (event.data?.type === 'CLEAR_CHAT' && event.data.payload) {
          this.emitLocal('clear_chat', event.data.payload);
        }
      };
    } catch (err) {
      console.warn('BroadcastChannel error:', err);
    }
  }

  setupPresenceBroadcastChannel() {
    if (typeof window === 'undefined' || !window.BroadcastChannel) return;

    if (!this.presenceBroadcastChannel) {
      try {
        this.presenceBroadcastChannel = new BroadcastChannel('standupp_global_presence');
        this.presenceBroadcastChannel.onmessage = (event) => {
          if (event.data?.type === 'PRESENCE_UPDATE' && event.data.payload) {
            this.emitLocal('presence', event.data.payload);
          } else if (event.data?.type === 'PRESENCE_LEAVE' && event.data.payload) {
            this.emitLocal('presence', {
              ...event.data.payload,
              status: 'offline',
              isOnline: false,
            });
          } else if (event.data?.type === 'PRESENCE_REQUEST') {
            // Another tab requested presences - respond with our active presence if we are active
            if (this.currentPresencePayload && this.currentPresencePayload.isOnline) {
              this.presenceBroadcastChannel.postMessage({
                type: 'PRESENCE_UPDATE',
                payload: this.currentPresencePayload,
              });
            }
          } else if (event.data?.type === 'CALL_STATUS_UPDATE' && event.data.payload) {
            this.emitLocal('call_status', event.data.payload);
          } else if (event.data?.type === 'CALL_QUERY') {
            this.emitLocal('call_query', event.data.payload);
          } else if (event.data?.type === 'MESSAGE_READ' && event.data.payload) {
            this.emitLocal('message_read', event.data.payload);
          } else if (event.data?.type === 'ACCOUNT_DELETED' && event.data.payload) {
            this.emitLocal('account_deleted', event.data.payload);
          } else if (event.data?.type === 'DELETE_MESSAGE' && event.data.payload) {
            this.emitLocal('delete_message', event.data.payload);
          } else if (event.data?.type === 'CLEAR_CHAT' && event.data.payload) {
            this.emitLocal('clear_chat', event.data.payload);
          } else if (event.data?.type === 'PEER_MUTE_UPDATE' && event.data.payload) {
            this.emitLocal('peer_mute_update', event.data.payload);
          } else if (event.data?.type === 'ADMIN_VOICE_CONTROL' && event.data.payload) {
            this.emitLocal('admin_voice_control', event.data.payload);
          }
        };

        // When window/tab closes, broadcast leave to other tabs
        window.addEventListener('beforeunload', () => {
          this.leavePresence();
        });
      } catch (err) {
        console.warn('Presence BroadcastChannel error:', err);
      }
    }

    this.watchAuth();
    this.syncRealtimeChannels();
  }

  // Özel kanallara yalnızca oturumla girilebildiği için giriş/çıkışta yeniden kurulur.
  watchAuth() {
    if (!isSupabaseConfigured || this.authWatcher) return;
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') {
        // Supabase çağrıları bu geri çağrının içinden yapılırsa kilitlenebilir.
        setTimeout(() => this.syncRealtimeChannels(), 0);
      }
    });
    this.authWatcher = data?.subscription || true;
  }

  // Kanalları oturumdaki kullanıcıyla eşitler; çağrılar sırayla işlenir.
  syncRealtimeChannels() {
    if (!isSupabaseConfigured) return this.realtimeSetup;
    this.realtimeSetup = this.realtimeSetup.then(async () => {
      const { data } = await supabase.auth.getSession();
      const userId = data?.session?.user?.id || null;
      if (userId !== this.realtimeUserId) {
        await this.removeRealtimeChannels();
        this.realtimeUserId = userId;
      }
      if (!userId) return;
      await supabase.realtime.setAuth();
      this.createRealtimeChannels();
    }).catch((err) => console.warn('Realtime channel setup error:', err));
    return this.realtimeSetup;
  }

  async removeRealtimeChannels() {
    const channels = [this.supabasePresenceChannel, this.supabaseCallChannel, this.supabaseAdminChannel];
    this.supabasePresenceChannel = null;
    this.supabaseCallChannel = null;
    this.supabaseAdminChannel = null;
    await Promise.all(channels.filter(Boolean).map((channel) => supabase.removeChannel(channel).catch(() => {})));
  }

  createRealtimeChannels() {
    if (isSupabaseConfigured && !this.supabasePresenceChannel) {
      try {
        this.supabasePresenceChannel = supabase.channel('standupp_global_presence_v2', { config: { private: true } })
          .on('presence', { event: 'sync' }, () => {
            const state = this.supabasePresenceChannel.presenceState();
            const list = [];
            Object.values(state).forEach((items) => {
              if (Array.isArray(items)) {
                items.forEach((item) => list.push(item));
              }
            });
            this.emitLocal('all_presences', list);
          })
          .on('presence', { event: 'join' }, ({ newPresences }) => {
            if (Array.isArray(newPresences)) {
              newPresences.forEach((p) => this.emitLocal('presence', p));
            }
          })
          .on('presence', { event: 'leave' }, ({ currentPresences, leftPresences }) => {
            if (Array.isArray(currentPresences) && currentPresences.length > 0) {
              const newest = currentPresences[currentPresences.length - 1];
              if (newest) {
                this.emitLocal('presence', newest);
                return;
              }
            }
            if (Array.isArray(leftPresences)) {
              const state = this.supabasePresenceChannel?.presenceState?.() || {};
              const activeUserIds = new Set();
              Object.values(state).forEach((items) => {
                if (Array.isArray(items)) {
                  items.forEach((item) => {
                    const id = item?.userId || item?.id;
                    if (id) activeUserIds.add(String(id).toLowerCase());
                  });
                }
              });

              leftPresences.forEach((p) => {
                const uid = p?.userId || p?.id;
                if (!uid) return;
                if (activeUserIds.has(String(uid).toLowerCase())) return;
                this.emitLocal('presence', {
                  ...p,
                  status: 'offline',
                  isOnline: false,
                  voiceChannelId: null,
                  timestamp: Date.now(),
                });
              });
            }
          })
          .subscribe(async (status) => {
            if (status === 'SUBSCRIBED') {
              if (this.currentPresencePayload && this.currentPresencePayload.isOnline) {
                await this.supabasePresenceChannel.track(this.currentPresencePayload).catch(() => {});
              }
              this.requestPresences();
            }
          });
      } catch (err) {
        console.warn('Supabase presence channel error:', err);
      }
    }

    if (isSupabaseConfigured && !this.supabaseCallChannel) {
      try {
        this.supabaseCallChannel = supabase.channel('standupp_global_calls', { config: { private: true } })
          .on('broadcast', { event: 'call_update' }, ({ payload }) => {
            if (payload) {
              this.emitLocal('call_status', payload);
            }
          })
          .on('broadcast', { event: 'peer_mute_update' }, ({ payload }) => {
            if (payload) {
              this.emitLocal('peer_mute_update', payload);
            }
          })
          .on('broadcast', { event: 'call_query' }, ({ payload }) => {
            if (payload) {
              this.emitLocal('call_query', payload);
            }
          })
          .on('broadcast', { event: 'presence_update' }, ({ payload }) => {
            if (payload && (payload.userId || payload.id)) {
              this.emitLocal('presence', payload);
            }
          })
          .on('broadcast', { event: 'user_departed' }, ({ payload }) => {
            if (payload?.userId) {
              this.emitLocal('presence', {
                ...payload,
                status: 'offline',
                isOnline: false,
                voiceChannelId: null,
                timestamp: Date.now(),
              });
            }
          })
          .on('broadcast', { event: 'account_deleted' }, async ({ payload }) => {
            const verified = await signalVerifier.accountDeleted(payload);
            if (verified) this.emitLocal('account_deleted', verified);
          })
          .on('broadcast', { event: 'message_read' }, ({ payload }) => {
            if (payload) {
              this.emitLocal('message_read', payload);
            }
          })
          .on('broadcast', { event: 'message_delivered' }, ({ payload }) => {
            if (payload) {
              this.emitLocal('message_delivered', payload);
            }
          })
          .on('broadcast', { event: 'delete_message' }, async ({ payload }) => {
            const verified = await signalVerifier.deleteMessage(payload);
            if (verified) this.emitLocal('delete_message', verified);
          })
          .on('broadcast', { event: 'clear_chat' }, async ({ payload }) => {
            const verified = await signalVerifier.clearChat(payload);
            if (verified) this.emitLocal('clear_chat', verified);
          })
          .on('broadcast', { event: 'typing' }, ({ payload }) => {
            if (payload) {
              this.emitLocal('typing', payload);
            }
          })
          .subscribe((status) => {
            if (status === 'SUBSCRIBED') {
              this.requestCallStatus();
            }
          });
      } catch (err) {
        console.warn('Supabase call channel error:', err);
      }
    }

    // Yönetici komutları ayrı kanaldadır: sunucu yalnızca uygulama admininin göndermesine izin verir.
    if (isSupabaseConfigured && !this.supabaseAdminChannel) {
      try {
        this.supabaseAdminChannel = supabase.channel('voys_admin_control', { config: { private: true } })
          .on('broadcast', { event: 'admin_voice_control' }, ({ payload }) => {
            if (payload) {
              this.emitLocal('admin_voice_control', payload);
            }
          })
          .subscribe();
      } catch (err) {
        console.warn('Supabase admin channel error:', err);
      }
    }
  }

  setRoom(newRoom) {
    if (!newRoom || this.room === newRoom) return;
    const oldRoom = this.room;
    this.room = newRoom;

    if (this.socket && this.socket.connected) {
      this.socket.emit('leave_room', oldRoom);
      this.socket.emit('join_room', newRoom);
    }

    this.setupBroadcastChannel(newRoom);
  }

  sendMessage(messagePayload) {
    const formattedMsg = {
      ...messagePayload,
      room: this.room,
      sentAt: Date.now(),
    };

    // 1. Emit via Socket.IO
    if (this.socket && this.socket.connected) {
      this.socket.emit('send_message', formattedMsg);
    }

    // 2. Emit via BroadcastChannel
    if (this.broadcastChannel) {
      this.broadcastChannel.postMessage({
        type: 'CHAT_MESSAGE',
        payload: formattedMsg,
      });
    }

    // 3. Emit locally
    this.emitLocal('message', formattedMsg);
  }

  sendReaction(reactionData) {
    const payload = {
      ...reactionData,
      room: this.room,
      timestamp: Date.now(),
    };

    // 1. Emit via Socket.IO
    if (this.socket && this.socket.connected) {
      this.socket.emit('send_reaction', payload);
    }

    // 2. Emit via BroadcastChannel
    if (this.broadcastChannel) {
      this.broadcastChannel.postMessage({
        type: 'MESSAGE_REACTION',
        payload,
      });
    }

    // 3. Emit locally
    this.emitLocal('reaction', payload);
  }

  sendTyping(user, isTyping = true, userId = null) {
    if (!this.room) return;
    const data = {
      user,
      userId: userId || this.currentPresencePayload?.id || null,
      isTyping: Boolean(isTyping),
      room: this.room,
      sentAt: Date.now(),
    };

    // 1. Broadcast via Supabase Realtime (cross-device/network instant transmission)
    if (isSupabaseConfigured && this.supabaseCallChannel) {
      try {
        this.supabaseCallChannel.send({
          type: 'broadcast',
          event: 'typing',
          payload: data,
        });
      } catch (err) {
        console.warn('Supabase typing broadcast error:', err);
      }
    }

    // 2. Broadcast via BroadcastChannel (local browser tabs)
    if (this.broadcastChannel) {
      try {
        this.broadcastChannel.postMessage({
          type: 'USER_TYPING',
          payload: data,
        });
      } catch {}
    }

    // 3. Socket.IO if connected
    if (this.socket && this.socket.connected) {
      try {
        this.socket.emit('typing', data);
      } catch {}
    }
  }

  // Track active voice channel on global presence so non-joined group members see live participants
  setVoiceChannel(channelId, fallbackProfile = null) {
    const normalized = channelId ? String(channelId) : null;
    this.activeVoiceChannelId = normalized;

    const basePayload = this.currentPresencePayload || fallbackProfile;
    if (basePayload) {
      this.updatePresence({
        ...basePayload,
        voiceChannelId: normalized,
      });
    }
  }

  // Update real-time presence & rich presence activity
  updatePresence(presenceData) {
    if (!presenceData) return;

    const userId = presenceData.id || presenceData.userId;
    if (!userId || userId === 'you') return;

    const isOnline = presenceData.status !== 'offline' && presenceData.status !== 'invisible';
    const voiceChannelId =
      presenceData.voiceChannelId !== undefined
        ? (presenceData.voiceChannelId ? String(presenceData.voiceChannelId) : null)
        : (this.activeVoiceChannelId || null);

    const payload = {
      userId,
      id: userId,
      name: presenceData.name || presenceData.display_name || '',
      avatar: presenceData.avatar || presenceData.avatar_url || '',
      status: presenceData.status || 'online',
      game: presenceData.game || '',
      substatus: presenceData.substatus || '',
      isAway: presenceData.status === 'idle' || !!presenceData.isAway,
      isOnline,
      isAdmin: Boolean(presenceData.isAdmin),
      voiceChannelId: isOnline ? voiceChannelId : null,
      timestamp: Date.now(),
    };

    this.currentPresencePayload = payload;

    if (this.socket && this.socket.connected) {
      this.socket.emit('update_presence', payload);
    }

    if (this.presenceBroadcastChannel) {
      this.presenceBroadcastChannel.postMessage({
        type: isOnline ? 'PRESENCE_UPDATE' : 'PRESENCE_LEAVE',
        payload,
      });
    }

    if (this.supabasePresenceChannel) {
      if (isOnline) {
        this.supabasePresenceChannel.track(payload).catch(() => {});
      } else {
        this.supabasePresenceChannel.untrack().catch(() => {});
      }
    }

    if (isSupabaseConfigured && this.supabaseCallChannel) {
      try {
        this.supabaseCallChannel.send({
          type: 'broadcast',
          event: 'presence_update',
          payload,
        });
      } catch {}
    }

    this.emitLocal('presence', payload);
  }

  // Gracefully leave / set presence offline
  leavePresence(profile = null) {
    this.activeVoiceChannelId = null;
    const base = this.currentPresencePayload || profile || {};
    const userId = base.userId || base.id;
    if (!userId || userId === 'you') return;

    const payload = {
      ...base,
      userId: String(userId),
      id: String(userId),
      status: 'offline',
      isOnline: false,
      voiceChannelId: null,
      timestamp: Date.now(),
    };

    if (this.presenceBroadcastChannel) {
      try {
        this.presenceBroadcastChannel.postMessage({
          type: 'PRESENCE_LEAVE',
          payload,
        });
      } catch {}
    }

    if (isSupabaseConfigured && this.supabaseCallChannel) {
      try {
        this.supabaseCallChannel.send({
          type: 'broadcast',
          event: 'user_departed',
          payload: {
            userId: String(userId),
            id: String(userId),
            status: 'offline',
            isOnline: false,
          },
        }).catch(() => {});
      } catch {}
    }

    if (this.supabasePresenceChannel) {
      try {
        this.supabasePresenceChannel.untrack().catch(() => {});
      } catch {}
    }

    this.emitLocal('presence', payload);
    this.currentPresencePayload = null;
  }

  // Request all presences from server/network
  requestPresences() {
    if (this.socket && this.socket.connected) {
      this.socket.emit('get_presences');
    }
    if (this.presenceBroadcastChannel) {
      this.presenceBroadcastChannel.postMessage({
        type: 'PRESENCE_REQUEST',
        senderId: this.currentPresencePayload?.userId || null,
      });
    }
    if (this.supabasePresenceChannel) {
      try {
        const state = this.supabasePresenceChannel.presenceState?.();
        if (state && typeof state === 'object') {
          const list = [];
          Object.values(state).forEach((items) => {
            if (Array.isArray(items)) {
              items.forEach((item) => list.push(item));
            }
          });
          if (list.length > 0) {
            this.emitLocal('all_presences', list);
          }
        }
      } catch {}
    }
  }

  // Realtime in-chat voice call broadcast
  sendCallUpdate(callData) {
    if (!callData) return;

    if (this.socket && this.socket.connected) {
      this.socket.emit('call_update', callData);
    }

    if (this.presenceBroadcastChannel) {
      this.presenceBroadcastChannel.postMessage({
        type: 'CALL_STATUS_UPDATE',
        payload: callData,
      });
    }

    if (isSupabaseConfigured && this.supabaseCallChannel) {
      try {
        this.supabaseCallChannel.send({
          type: 'broadcast',
          event: 'call_update',
          payload: callData,
        });
      } catch (err) {
        console.warn('Supabase call broadcast send error:', err);
      }
    }

    this.emitLocal('call_status', callData);
  }

  // Broadcast microphone mute / deafen state across clients
  broadcastMuteUpdate(channelId, userId, isMuted, isDeafened = false) {
    const payload = {
      channelId: channelId ? String(channelId) : null,
      userId: String(userId),
      isMuted: Boolean(isMuted),
      isDeafened: Boolean(isDeafened),
      timestamp: Date.now(),
    };

    if (this.presenceBroadcastChannel) {
      try {
        this.presenceBroadcastChannel.postMessage({
          type: 'PEER_MUTE_UPDATE',
          payload,
        });
      } catch {}
    }

    if (isSupabaseConfigured && this.supabaseCallChannel) {
      try {
        this.supabaseCallChannel.send({
          type: 'broadcast',
          event: 'peer_mute_update',
          payload,
        });
      } catch (err) {
        console.warn('Supabase peer_mute_update broadcast error:', err);
      }
    }

    this.emitLocal('peer_mute_update', payload);
  }

  // Request active call state from network / other clients
  requestCallStatus(channelId = null) {
    const payload = {
      channelId: channelId ? String(channelId) : null,
      requestedAt: Date.now(),
    };

    if (this.presenceBroadcastChannel) {
      try {
        this.presenceBroadcastChannel.postMessage({
          type: 'CALL_QUERY',
          payload,
        });
      } catch {}
    }

    if (isSupabaseConfigured && this.supabaseCallChannel) {
      try {
        this.supabaseCallChannel.send({
          type: 'broadcast',
          event: 'call_query',
          payload,
        });
      } catch (err) {
        console.warn('Supabase call query broadcast error:', err);
      }
    }

    if (this.socket && this.socket.connected) {
      this.socket.emit('call_query', payload);
    }
  }

  // Broadcast account deletion event to connected clients and browser tabs
  broadcastAccountDeleted(userId) {
    if (!userId) return;
    const payload = {
      userId: String(userId),
      deletedAt: new Date().toISOString(),
    };

    if (this.presenceBroadcastChannel) {
      try {
        this.presenceBroadcastChannel.postMessage({
          type: 'ACCOUNT_DELETED',
          payload,
        });
      } catch { }
    }

    if (isSupabaseConfigured && this.supabaseCallChannel) {
      try {
        this.supabaseCallChannel.send({
          type: 'broadcast',
          event: 'account_deleted',
          payload,
        });
      } catch (err) {
        console.warn('Supabase account_deleted broadcast send error:', err);
      }
    }

    this.emitLocal('account_deleted', payload);
  }

  // Broadcast admin voice control commands (e.g., kick participant or end a voice session)
  sendAdminVoiceControl({ action, channelId = null, targetUserId = null, adminId = null, adminEmail = null }) {
    if (!action) return;
    const payload = {
      action: String(action),
      channelId: channelId ? String(channelId) : null,
      targetUserId: targetUserId ? String(targetUserId) : null,
      adminId: adminId ? String(adminId) : null,
      adminEmail: adminEmail ? String(adminEmail).trim().toLowerCase() : null,
      timestamp: Date.now(),
    };

    if (this.presenceBroadcastChannel) {
      try {
        this.presenceBroadcastChannel.postMessage({
          type: 'ADMIN_VOICE_CONTROL',
          payload,
        });
      } catch {}
    }

    if (isSupabaseConfigured && this.supabaseAdminChannel) {
      try {
        this.supabaseAdminChannel.send({
          type: 'broadcast',
          event: 'admin_voice_control',
          payload,
        });
      } catch (err) {
        console.warn('Supabase admin_voice_control broadcast error:', err);
      }
    }

    this.emitLocal('admin_voice_control', payload);
  }

  // Broadcast single message deletion to connected clients and browser tabs
  sendDeleteMessage(messageId, roomId, isDm = false) {
    if (!messageId) return;
    const payload = {
      messageId: String(messageId),
      roomId: roomId ? String(roomId) : null,
      isDm: Boolean(isDm),
      timestamp: Date.now(),
    };

    if (this.broadcastChannel) {
      try {
        this.broadcastChannel.postMessage({
          type: 'DELETE_MESSAGE',
          payload,
        });
      } catch { }
    }

    if (this.presenceBroadcastChannel) {
      try {
        this.presenceBroadcastChannel.postMessage({
          type: 'DELETE_MESSAGE',
          payload,
        });
      } catch { }
    }

    if (isSupabaseConfigured && this.supabaseCallChannel) {
      try {
        this.supabaseCallChannel.send({
          type: 'broadcast',
          event: 'delete_message',
          payload,
        });
      } catch (err) {
        console.warn('Supabase delete_message broadcast send error:', err);
      }
    }

    if (this.socket && this.socket.connected) {
      this.socket.emit('delete_message', payload);
    }

    this.emitLocal('delete_message', payload);
  }

  // Broadcast chat clearing to connected clients and browser tabs
  sendClearChat(roomId, channelId, isDm = false) {
    const payload = {
      roomId: roomId ? String(roomId) : null,
      channelId: channelId ? String(channelId) : null,
      isDm: Boolean(isDm),
      timestamp: Date.now(),
    };

    if (this.broadcastChannel) {
      try {
        this.broadcastChannel.postMessage({
          type: 'CLEAR_CHAT',
          payload,
        });
      } catch { }
    }

    if (this.presenceBroadcastChannel) {
      try {
        this.presenceBroadcastChannel.postMessage({
          type: 'CLEAR_CHAT',
          payload,
        });
      } catch { }
    }

    if (isSupabaseConfigured && this.supabaseCallChannel) {
      try {
        this.supabaseCallChannel.send({
          type: 'broadcast',
          event: 'clear_chat',
          payload,
        });
      } catch (err) {
        console.warn('Supabase clear_chat broadcast send error:', err);
      }
    }

    if (this.socket && this.socket.connected) {
      this.socket.emit('clear_chat', payload);
    }

    this.emitLocal('clear_chat', payload);
  }

  // Emit read receipt for a room
  sendReadReceipt(roomId, readerId, otherUserId = null) {
    if (!roomId) return;
    const payload = { room: roomId, roomId, readerId, otherUserId, readAt: Date.now() };

    if (this.socket && this.socket.connected) {
      this.socket.emit('message_read', payload);
    }

    if (this.presenceBroadcastChannel) {
      try {
        this.presenceBroadcastChannel.postMessage({
          type: 'MESSAGE_READ',
          payload,
        });
      } catch { }
    }

    if (isSupabaseConfigured && this.supabaseCallChannel) {
      try {
        this.supabaseCallChannel.send({
          type: 'broadcast',
          event: 'message_read',
          payload,
        });
      } catch (err) {
        console.warn('Supabase message_read broadcast error:', err);
      }
    }

    this.emitLocal('message_read', payload);
  }

  // Emit delivery receipt for a room
  sendDeliveryReceipt(roomId, receiverId, senderId = null) {
    if (!roomId) return;
    const payload = { room: roomId, roomId, receiverId, senderId, deliveredAt: Date.now() };

    if (this.socket && this.socket.connected) {
      this.socket.emit('message_delivered', payload);
    }

    if (this.presenceBroadcastChannel) {
      try {
        this.presenceBroadcastChannel.postMessage({
          type: 'MESSAGE_DELIVERED',
          payload,
        });
      } catch { }
    }

    if (isSupabaseConfigured && this.supabaseCallChannel) {
      try {
        this.supabaseCallChannel.send({
          type: 'broadcast',
          event: 'message_delivered',
          payload,
        });
      } catch { }
    }

    this.emitLocal('message_delivered', payload);
  }

  disconnect() {
    this.activeVoiceChannelId = null;
    this.leavePresence();
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
    if (this.broadcastChannel) {
      this.broadcastChannel.close();
      this.broadcastChannel = null;
    }
    if (this.presenceBroadcastChannel) {
      this.presenceBroadcastChannel.close();
      this.presenceBroadcastChannel = null;
    }
    this.realtimeUserId = null;
    this.removeRealtimeChannels();
  }
}

export const chatService = new RealtimeChatService();
