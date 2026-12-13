import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canAccessConversation,
  canSendMessage,
  canViewPost,
  canViewProfile,
  evaluateExamSubmission,
  filterPublicSearch,
  rankFeedPosts,
  validateFriendRequestAction,
} from './logic';
import type {
  BlockEdge,
  Conversation,
  ExamQuestion,
  FollowEdge,
  FriendRequest,
  Friendship,
  Group,
  Institution,
  Post,
  UserProfile,
} from './types';

function makeUser(overrides: Partial<UserProfile> & { id: string }): UserProfile {
  return {
    username: overrides.id,
    displayName: overrides.id,
    avatarUrl: '',
    coverUrl: '',
    bio: 'Scholar',
    country: 'Nigeria',
    institutionId: 'inst-unn',
    institutionName: 'University of Nigeria, Nsukka',
    institutionType: 'University',
    faculty: 'Law',
    academicLevel: '300 Level',
    professionalRole: 'Student',
    skills: ['Legal Research'],
    careerInterests: ['Corporate Law'],
    researchInterests: ['Constitutional Law'],
    achievements: [],
    website: '',
    verified: false,
    role: 'member',
    status: 'active',
    isOnline: true,
    privacy: {
      profileVisibility: 'public',
      showInstitution: true,
      showOnlineStatus: true,
      allowMessagesFrom: 'everyone',
    },
    studyHoursThisWeek: 10,
    studyStreakDays: 5,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

test('privacy and blocking rules prevent blocked or private access', () => {
  const alice = makeUser({ id: 'alice' });
  const bob = makeUser({
    id: 'bob',
    privacy: {
      profileVisibility: 'private',
      showInstitution: true,
      showOnlineStatus: false,
      allowMessagesFrom: 'friends',
    },
  });
  const carol = makeUser({ id: 'carol' });

  const blocks: BlockEdge[] = [
    { blockerId: 'alice', blockedId: 'carol', createdAt: '2026-01-02T00:00:00.000Z' },
  ];
  const friendships: Friendship[] = [];
  const follows: FollowEdge[] = [];

  assert.equal(canViewProfile('alice', bob, friendships, follows, blocks), false);
  assert.equal(canViewProfile('bob', bob, friendships, follows, blocks), true);
  assert.equal(canViewProfile('alice', carol, friendships, follows, blocks), false);
  assert.equal(canViewProfile('carol', alice, friendships, follows, blocks), false);

  const msgCheck = canSendMessage('alice', bob, friendships, follows, blocks);
  assert.equal(msgCheck.allowed, false);
});

test('non-member cannot access private conversation', () => {
  const conv: Conversation = {
    id: 'conv-1',
    isGroup: false,
    participantIds: ['alice', 'bob'],
    mutedBy: [],
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
  assert.equal(canAccessConversation('alice', conv, []), true);
  assert.equal(canAccessConversation('intruder', conv, []), false);
});

test('public search never leaks private posts, private profiles, or private groups', () => {
  const alice = makeUser({ id: 'alice' });
  const hiddenUser = makeUser({
    id: 'hidden',
    displayName: 'Secret Scholar',
    privacy: {
      profileVisibility: 'private',
      showInstitution: false,
      showOnlineStatus: false,
      allowMessagesFrom: 'friends',
    },
  });

  const posts: Post[] = [
    {
      id: 'p-pub',
      authorId: 'alice',
      type: 'post',
      body: 'Constitutional law principles across universities',
      mediaUrls: [],
      topicTags: ['ConstitutionalLaw'],
      category: 'Law',
      audience: 'public',
      status: 'published',
      reactionsByUser: {},
      repostUserIds: [],
      createdAt: '2026-01-05T00:00:00.000Z',
      updatedAt: '2026-01-05T00:00:00.000Z',
    },
    {
      id: 'p-priv',
      authorId: 'alice',
      type: 'post',
      body: 'Secret private draft note on constitutional law',
      mediaUrls: [],
      topicTags: [],
      category: 'Law',
      audience: 'private',
      status: 'published',
      reactionsByUser: {},
      repostUserIds: [],
      createdAt: '2026-01-06T00:00:00.000Z',
      updatedAt: '2026-01-06T00:00:00.000Z',
    },
  ];

  const groups: Group[] = [
    {
      id: 'g-priv',
      name: 'Secret Law Circle',
      description: 'Private',
      category: 'Law',
      visibility: 'private',
      discoverable: false,
      rules: [],
      institutionSpan: 'UNN',
      memberIds: ['alice'],
      pendingIds: [],
      adminIds: ['alice'],
      accentTone: 'orange',
      createdAt: '2026-01-01T00:00:00.000Z',
    },
  ];

  const institutions: Institution[] = [];
  const results = filterPublicSearch('Secret', 'bob', {
    users: [alice, hiddenUser],
    posts,
    groups,
    institutions,
    events: [],
    friendships: [],
    follows: [],
    blocks: [],
  });

  assert.equal(results.people.length, 0);
  assert.equal(results.posts.length, 0);
  assert.equal(results.groups.length, 0);
});

test('friend request validation prevents self-request, duplicates, and blocked requests', () => {
  const reqs: FriendRequest[] = [
    {
      id: 'fr-1',
      fromUserId: 'alice',
      toUserId: 'bob',
      status: 'pending',
      createdAt: '2026-01-01T00:00:00.000Z',
    },
  ];

  assert.equal(validateFriendRequestAction('alice', 'alice', [], reqs, []).ok, false);
  assert.equal(validateFriendRequestAction('bob', 'alice', [], reqs, []).ok, false);
  assert.equal(validateFriendRequestAction('alice', 'carol', [], reqs, []).ok, true);
});

test('feed ranking supports Latest chronological order and audience filtering', () => {
  const alice = makeUser({ id: 'alice' });
  const bob = makeUser({ id: 'bob' });
  const older: Post = {
    id: 'p1',
    authorId: 'alice',
    type: 'post',
    body: 'First',
    mediaUrls: [],
    topicTags: [],
    category: 'Law',
    audience: 'public',
    status: 'published',
    reactionsByUser: { bob: 'like' },
    repostUserIds: [],
    createdAt: '2026-01-01T10:00:00.000Z',
    updatedAt: '2026-01-01T10:00:00.000Z',
  };
  const newer: Post = {
    ...older,
    id: 'p2',
    body: 'Second',
    reactionsByUser: {},
    createdAt: '2026-01-02T10:00:00.000Z',
    updatedAt: '2026-01-02T10:00:00.000Z',
  };
  const friendsOnly: Post = {
    ...older,
    id: 'p3',
    authorId: 'alice',
    audience: 'friends',
    createdAt: '2026-01-03T10:00:00.000Z',
  };

  assert.equal(canViewPost('bob', friendsOnly, alice, [], [], [], []), false);

  const latest = rankFeedPosts(
    [older, newer, friendsOnly],
    'Latest',
    'bob',
    [alice, bob],
    [],
    [],
    [],
    [],
    []
  );
  assert.deepEqual(
    latest.map((p) => p.id),
    ['p2', 'p1']
  );
});

test('exam evaluation scores well-structured answers higher than empty or thin answers', () => {
  const questions: ExamQuestion[] = [
    {
      id: 'q1',
      prompt: 'Advise on postal acceptance after revocation.',
      marks: 25,
      sourceIds: ['src-1'],
      expectedConcepts: ['Adams v Lindsell', 'Byrne v Van Tienhoven', 'postal rule', 'revocation'],
      modelAnswer: 'Under Adams v Lindsell and Byrne v Van Tienhoven...',
    },
  ];

  const emptyResult = evaluateExamSubmission(questions, {});
  assert.equal(emptyResult.totalScore, 0);
  assert.equal(emptyResult.band, 'Needs Review');

  const strongResult = evaluateExamSubmission(questions, {
    q1: 'Under the postal rule established in Adams v Lindsell, an acceptance is effective upon posting. However, revocation of an offer is only effective when actually communicated to the offeree prior to acceptance, as held in Byrne v Van Tienhoven. Therefore, the contract is binding.',
  });
  assert.ok(strongResult.totalScore >= 18);
  assert.ok(strongResult.band === 'Distinction' || strongResult.band === 'Credit');
});
