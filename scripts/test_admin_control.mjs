import assert from 'node:assert/strict';
import {
  buildAdminVoiceSessions,
  findUserVoiceSession,
  resolveVoiceSessionTitle,
} from '../src/utils/adminMonitor.js';
import { buildJoinCallPayload } from '../src/utils/voiceCallState.js';
import { mergeChannelCallsWithPresences, partitionSidebarGroupMembers } from '../src/utils/userDisplay.js';
import { getCanonicalDmRoomId } from '../src/utils/dmIsolation.js';
import { ADMIN_USER_ID } from '../src/utils/userPurge.js';

const test = (name, fn) => {
  try {
    fn();
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
};

const USER_A = '11111111-1111-1111-1111-111111111111';
const USER_B = '22222222-2222-2222-2222-222222222222';
const USER_C = '33333333-3333-3333-3333-333333333333';
const DM_ROOM = getCanonicalDmRoomId(USER_A, USER_B);
const GROUP_ROOM = 'text-oyun-odasi';

const directoryUsers = [
  { id: USER_A, username: 'ahmet', display_name: 'Ahmet', avatar_url: '' },
  { id: USER_B, username: 'mehmet', display_name: 'Mehmet', avatar_url: '' },
  { id: USER_C, username: 'stray', display_name: 'StrayUser', avatar_url: '' },
  { id: ADMIN_USER_ID, username: 'lyring', display_name: 'Lyring', is_admin: true, avatar_url: '' },
];

const groups = [
  { id: GROUP_ROOM, name: 'Oyun Odası', member_count: 4 },
];

test('buildAdminVoiceSessions discovers and deduplicates personal DM and group voice chats in real time', () => {
  const presences = {
    [USER_A]: { userId: USER_A, name: 'Ahmet', status: 'online', isOnline: true, voiceChannelId: DM_ROOM },
    [USER_B]: { userId: USER_B, name: 'Mehmet', status: 'online', isOnline: true, voiceChannelId: DM_ROOM },
    [USER_C]: { userId: USER_C, name: 'StrayUser', status: 'online', isOnline: true, voiceChannelId: GROUP_ROOM },
  };

  const effectiveChannelCalls = mergeChannelCallsWithPresences({
    channelCalls: {
      [DM_ROOM]: {
        active: true,
        channelId: DM_ROOM,
        members: [{ id: USER_A, name: 'Ahmet' }, { id: USER_B, name: 'Mehmet', isMuted: true }],
        receivedAt: Date.now(),
      },
      [GROUP_ROOM]: {
        active: true,
        channelId: GROUP_ROOM,
        members: [{ id: USER_C, name: 'StrayUser' }],
        receivedAt: Date.now(),
      },
    },
    presences,
    knownProfiles: directoryUsers,
    currentUser: { id: ADMIN_USER_ID, name: 'Lyring' },
  });

  const sessions = buildAdminVoiceSessions({
    effectiveChannelCalls,
    presences,
    users: directoryUsers,
    groups,
    currentUserId: ADMIN_USER_ID,
  });

  assert.equal(sessions.length, 2);
  const dmSession = sessions.find((s) => s.type === 'dm');
  const groupSession = sessions.find((s) => s.type === 'group');

  assert.ok(dmSession);
  assert.equal(dmSession.channelId, DM_ROOM);
  assert.equal(dmSession.title, 'Ahmet ↔ Mehmet');
  assert.equal(dmSession.participantCount, 2);
  assert.equal(dmSession.isSelfConnected, false);

  assert.ok(groupSession);
  assert.equal(groupSession.title, 'Oyun Odası');
  assert.equal(groupSession.participantCount, 1);

  const foundForA = findUserVoiceSession(USER_A, sessions);
  assert.equal(foundForA?.channelId, DM_ROOM);
});

test('Admin joining an existing personal DM voice chat preserves both DM participants and blocks unrelated users', () => {
  const adminProfile = { id: ADMIN_USER_ID, name: 'Lyring', username: 'lyring', isAdmin: true };
  const presences = {
    [USER_A]: { userId: USER_A, name: 'Ahmet', status: 'online', isOnline: true, voiceChannelId: DM_ROOM },
    [USER_B]: { userId: USER_B, name: 'Mehmet', status: 'online', isOnline: true, voiceChannelId: DM_ROOM },
    [USER_C]: { userId: USER_C, name: 'StrayUser', status: 'online', isOnline: true, voiceChannelId: DM_ROOM },
  };

  const payload = buildJoinCallPayload({
    channelCalls: {
      [DM_ROOM]: {
        active: true,
        channelId: DM_ROOM,
        members: [
          { id: USER_A, name: 'Ahmet' },
          { id: USER_B, name: 'Mehmet' },
          { id: USER_C, name: 'StrayUser' },
        ],
        receivedAt: Date.now(),
      },
    },
    channelId: DM_ROOM,
    joiningUser: adminProfile,
    presences,
    knownProfiles: directoryUsers,
  });

  const memberIds = payload.members.map((m) => m.id).sort();
  assert.deepEqual(memberIds, [USER_A, USER_B, ADMIN_USER_ID].sort());
});

test('partitionSidebarGroupMembers shows Admin inside DM voice participants while still rejecting stray non-members', () => {
  const effectiveMembers = [
    { id: USER_A, name: 'Ahmet', isOnline: true, status: 'online' },
    { id: USER_B, name: 'Mehmet', isOnline: true, status: 'online' },
  ];

  const partitioned = partitionSidebarGroupMembers({
    effectiveMembers,
    callMembers: [
      { id: USER_A, name: 'Ahmet' },
      { id: USER_B, name: 'Mehmet' },
      { id: ADMIN_USER_ID, name: 'Lyring', isAdmin: true },
      { id: USER_C, name: 'StrayUser' },
    ],
    isCallActive: true,
    isInCall: true,
    currentUser: effectiveMembers[0],
  });

  assert.equal(partitioned.showVoiceSection, true);
  assert.deepEqual(
    partitioned.voiceMembers.map((m) => m.id).sort(),
    [USER_A, USER_B, ADMIN_USER_ID].sort()
  );
});

test('resolveVoiceSessionTitle formats third-party DM, own DM, and group names cleanly', () => {
  assert.equal(
    resolveVoiceSessionTitle(DM_ROOM, { users: directoryUsers, currentUserId: ADMIN_USER_ID }),
    'Ahmet ↔ Mehmet'
  );
  assert.equal(
    resolveVoiceSessionTitle(DM_ROOM, { users: directoryUsers, currentUserId: USER_A }),
    'Mehmet'
  );
  assert.equal(
    resolveVoiceSessionTitle(GROUP_ROOM, { groups, currentUserId: ADMIN_USER_ID }),
    'Oyun Odası'
  );
});
