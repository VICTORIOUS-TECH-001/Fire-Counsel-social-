import type {
  BlockEdge,
  Comment,
  Conversation,
  EventItem,
  ExamQuestion,
  ExamQuestionResult,
  ExamResult,
  FollowEdge,
  FriendRequest,
  Friendship,
  Group,
  Institution,
  Post,
  UserProfile,
} from './types';

export function isBlockedBetween(
  blocks: BlockEdge[],
  userAId: string,
  userBId: string
): boolean {
  if (!userAId || !userBId) return false;
  return blocks.some(
    (b) =>
      (b.blockerId === userAId && b.blockedId === userBId) ||
      (b.blockerId === userBId && b.blockedId === userAId)
  );
}

export function areFriends(
  friendships: Friendship[],
  userAId: string,
  userBId: string
): boolean {
  return friendships.some(
    (f) =>
      (f.userA === userAId && f.userB === userBId) ||
      (f.userA === userBId && f.userB === userAId)
  );
}

export function isFollowing(
  follows: FollowEdge[],
  followerId: string,
  followingId: string
): boolean {
  return follows.some(
    (f) => f.followerId === followerId && f.followingId === followingId
  );
}

export function canViewProfile(
  viewerId: string,
  target: UserProfile,
  friendships: Friendship[],
  follows: FollowEdge[],
  blocks: BlockEdge[]
): boolean {
  if (viewerId === target.id) return true;
  if (target.status === 'suspended') return false;
  if (isBlockedBetween(blocks, viewerId, target.id)) return false;

  if (target.privacy.profileVisibility === 'public') return true;
  if (target.privacy.profileVisibility === 'private') return false;

  // 'connections': visible to friends or followers
  return (
    areFriends(friendships, viewerId, target.id) ||
    isFollowing(follows, viewerId, target.id)
  );
}

export function canViewPost(
  viewerId: string,
  post: Post,
  author: UserProfile | undefined,
  friendships: Friendship[],
  follows: FollowEdge[],
  groups: Group[],
  blocks: BlockEdge[]
): boolean {
  if (post.status === 'removed') return false;
  if (post.authorId === viewerId) return true;
  if (post.status !== 'published') return false;
  if (!author || author.status === 'suspended') return false;
  if (isBlockedBetween(blocks, viewerId, post.authorId)) return false;

  if (post.audience === 'private') return false;
  if (post.audience === 'public') {
    return author.privacy.profileVisibility !== 'private';
  }
  if (post.audience === 'followers') {
    return (
      isFollowing(follows, viewerId, post.authorId) ||
      areFriends(friendships, viewerId, post.authorId)
    );
  }
  if (post.audience === 'friends') {
    return areFriends(friendships, viewerId, post.authorId);
  }
  if (post.audience === 'group' && post.groupId) {
    const grp = groups.find((g) => g.id === post.groupId);
    if (!grp) return false;
    if (grp.visibility === 'public') return true;
    return grp.memberIds.includes(viewerId);
  }
  return false;
}

export function canSendMessage(
  senderId: string,
  recipient: UserProfile,
  friendships: Friendship[],
  follows: FollowEdge[],
  blocks: BlockEdge[]
): { allowed: boolean; reason?: string } {
  if (senderId === recipient.id) {
    return { allowed: false, reason: 'Cannot message yourself.' };
  }
  if (recipient.status === 'suspended') {
    return { allowed: false, reason: 'Account unavailable.' };
  }
  if (isBlockedBetween(blocks, senderId, recipient.id)) {
    return { allowed: false, reason: 'Messaging blocked between these accounts.' };
  }
  if (recipient.privacy.allowMessagesFrom === 'everyone') {
    return { allowed: true };
  }
  if (recipient.privacy.allowMessagesFrom === 'followers') {
    const ok =
      isFollowing(follows, recipient.id, senderId) ||
      isFollowing(follows, senderId, recipient.id) ||
      areFriends(friendships, senderId, recipient.id);
    return ok
      ? { allowed: true }
      : { allowed: false, reason: 'Only followers or connections can message this user.' };
  }
  if (recipient.privacy.allowMessagesFrom === 'friends') {
    return areFriends(friendships, senderId, recipient.id)
      ? { allowed: true }
      : { allowed: false, reason: 'Only friends can message this user.' };
  }
  return { allowed: false, reason: 'Messaging restricted.' };
}

export function canAccessConversation(
  userId: string,
  conversation: Conversation,
  blocks: BlockEdge[]
): boolean {
  if (!conversation.participantIds.includes(userId)) return false;
  if (!conversation.isGroup && conversation.participantIds.length === 2) {
    const otherId = conversation.participantIds.find((id) => id !== userId);
    if (otherId && isBlockedBetween(blocks, userId, otherId)) {
      return false;
    }
  }
  return true;
}

export function validateFriendRequestAction(
  fromUserId: string,
  toUserId: string,
  friendships: Friendship[],
  requests: FriendRequest[],
  blocks: BlockEdge[]
): { ok: boolean; error?: string } {
  if (!fromUserId || !toUserId) {
    return { ok: false, error: 'Missing user ID.' };
  }
  if (fromUserId === toUserId) {
    return { ok: false, error: 'You cannot send a friend request to yourself.' };
  }
  if (isBlockedBetween(blocks, fromUserId, toUserId)) {
    return { ok: false, error: 'Action unavailable due to block settings.' };
  }
  if (areFriends(friendships, fromUserId, toUserId)) {
    return { ok: false, error: 'Already friends.' };
  }
  const existingPending = requests.some(
    (r) =>
      r.status === 'pending' &&
      ((r.fromUserId === fromUserId && r.toUserId === toUserId) ||
        (r.fromUserId === toUserId && r.toUserId === fromUserId))
  );
  if (existingPending) {
    return { ok: false, error: 'A pending friend request already exists.' };
  }
  return { ok: true };
}

export type FeedTab =
  | 'For You'
  | 'Following'
  | 'Friends'
  | 'Latest'
  | 'Academic'
  | 'Articles'
  | 'Questions';

export function rankFeedPosts(
  posts: Post[],
  tab: FeedTab,
  viewerId: string,
  users: UserProfile[],
  friendships: Friendship[],
  follows: FollowEdge[],
  groups: Group[],
  blocks: BlockEdge[],
  comments: Comment[]
): Post[] {
  const userMap = new Map(users.map((u) => [u.id, u]));
  const visible = posts.filter((post) =>
    canViewPost(viewerId, post, userMap.get(post.authorId), friendships, follows, groups, blocks)
  );

  let filtered = visible;
  if (tab === 'Following') {
    filtered = visible.filter(
      (p) => p.authorId === viewerId || isFollowing(follows, viewerId, p.authorId)
    );
  } else if (tab === 'Friends') {
    filtered = visible.filter(
      (p) => p.authorId === viewerId || areFriends(friendships, viewerId, p.authorId)
    );
  } else if (tab === 'Academic') {
    filtered = visible.filter(
      (p) => p.type === 'article' || p.type === 'question' || p.category.toLowerCase().includes('law') || p.category.toLowerCase().includes('research')
    );
  } else if (tab === 'Articles') {
    filtered = visible.filter((p) => p.type === 'article');
  } else if (tab === 'Questions') {
    filtered = visible.filter((p) => p.type === 'question' || p.type === 'discussion');
  }

  const commentCountByPost = new Map<string, number>();
  for (const c of comments) {
    if (!c.deleted) {
      commentCountByPost.set(c.postId, (commentCountByPost.get(c.postId) ?? 0) + 1);
    }
  }

  if (tab === 'Latest') {
    return [...filtered].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  // Transparent engagement + recency + connection relevance score
  const scorePost = (post: Post) => {
    const ageHours = Math.max(
      1,
      (Date.now() - new Date(post.createdAt).getTime()) / (1000 * 60 * 60)
    );
    const reactions = Object.keys(post.reactionsByUser).length;
    const postComments = commentCountByPost.get(post.id) ?? 0;
    const reposts = post.repostUserIds.length;
    const connectionBoost =
      areFriends(friendships, viewerId, post.authorId)
        ? 6
        : isFollowing(follows, viewerId, post.authorId)
          ? 4
          : 0;
    const articleBonus = post.type === 'article' ? 3 : 0;
    return (reactions * 1.5 + postComments * 2.5 + reposts * 2 + connectionBoost + articleBonus) / Math.pow(ageHours + 2, 0.5);
  };

  return [...filtered].sort((a, b) => scorePost(b) - scorePost(a));
}

export function filterPublicSearch(
  query: string,
  viewerId: string,
  data: {
    users: UserProfile[];
    posts: Post[];
    groups: Group[];
    institutions: Institution[];
    events: EventItem[];
    friendships: Friendship[];
    follows: FollowEdge[];
    blocks: BlockEdge[];
  }
) {
  const q = query.trim().toLowerCase();
  const userMap = new Map(data.users.map((u) => [u.id, u]));

  const people = data.users.filter((u) => {
    if (u.status === 'suspended') return false;
    if (u.privacy.profileVisibility === 'private' && u.id !== viewerId) return false;
    if (!canViewProfile(viewerId, u, data.friendships, data.follows, data.blocks)) return false;
    if (!q) return true;
    return (
      u.displayName.toLowerCase().includes(q) ||
      u.username.toLowerCase().includes(q) ||
      u.institutionName.toLowerCase().includes(q) ||
      u.faculty.toLowerCase().includes(q) ||
      u.skills.some((s) => s.toLowerCase().includes(q)) ||
      u.researchInterests.some((r) => r.toLowerCase().includes(q))
    );
  });

  const posts = data.posts.filter((p) => {
    // Public search strictly returns public, published posts only (never private/friends-only/group-private)
    if (p.status !== 'published' || p.audience !== 'public') return false;
    const author = userMap.get(p.authorId);
    if (!author || author.status === 'suspended' || author.privacy.profileVisibility === 'private') {
      return false;
    }
    if (isBlockedBetween(data.blocks, viewerId, p.authorId)) return false;
    if (!q) return true;
    return (
      (p.title ?? '').toLowerCase().includes(q) ||
      p.body.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q) ||
      p.topicTags.some((t) => t.toLowerCase().includes(q))
    );
  });

  const groups = data.groups.filter((g) => {
    if (g.visibility === 'private' && !g.discoverable) return false;
    if (g.visibility === 'private' && !g.memberIds.includes(viewerId)) return false;
    if (!q) return true;
    return (
      g.name.toLowerCase().includes(q) ||
      g.description.toLowerCase().includes(q) ||
      g.category.toLowerCase().includes(q)
    );
  });

  const institutions = data.institutions.filter((inst) => {
    if (inst.status !== 'approved') return false;
    if (!q) return true;
    return (
      inst.name.toLowerCase().includes(q) ||
      inst.shortName.toLowerCase().includes(q) ||
      inst.country.toLowerCase().includes(q) ||
      inst.type.toLowerCase().includes(q)
    );
  });

  const events = data.events.filter((ev) => {
    if (ev.visibility !== 'public') return false;
    if (!q) return true;
    return (
      ev.title.toLowerCase().includes(q) ||
      ev.description.toLowerCase().includes(q) ||
      ev.venueOrLink.toLowerCase().includes(q)
    );
  });

  return { people, posts, groups, institutions, events };
}

export function evaluateExamSubmission(
  questions: ExamQuestion[],
  answers: Record<string, string>
): ExamResult {
  const breakdown: ExamQuestionResult[] = questions.map((q) => {
    const raw = (answers[q.id] ?? '').trim();
    const normalized = raw.toLowerCase();
    const wordCount = raw ? raw.split(/\s+/).length : 0;

    if (!raw) {
      return {
        questionId: q.id,
        awardedMarks: 0,
        maxMarks: q.marks,
        feedback: 'No response submitted for this question. Review the model answer and cite governing principles.',
        matchedConcepts: [],
        missingConcepts: q.expectedConcepts,
      };
    }

    const matchedConcepts = q.expectedConcepts.filter((c) =>
      normalized.includes(c.toLowerCase())
    );
    const missingConcepts = q.expectedConcepts.filter(
      (c) => !normalized.includes(c.toLowerCase())
    );

    const conceptRatio =
      q.expectedConcepts.length > 0
        ? matchedConcepts.length / q.expectedConcepts.length
        : 0.6;
    const depthRatio = Math.min(1, wordCount / 45);
    const structureBonus =
      /\b(held|authority|principle|therefore|however|rule|statute|section|case|court)\b/i.test(
        raw
      )
        ? 0.12
        : 0;

    const combinedRatio = Math.min(
      0.98,
      Math.max(0.18, conceptRatio * 0.62 + depthRatio * 0.28 + structureBonus)
    );
    const awardedMarks = Math.round(q.marks * combinedRatio);

    let feedback = '';
    if (combinedRatio >= 0.75) {
      feedback = `Strong legal reasoning covering ${matchedConcepts.length} key authorities/concepts with clear structure.`;
    } else if (combinedRatio >= 0.5) {
      feedback = `Good analysis. Strengthen your application by explicitly addressing: ${missingConcepts.slice(0, 2).join(', ') || 'supporting authorities'}.`;
    } else {
      feedback = `Brief response. Expand your IRAC analysis and address: ${missingConcepts.slice(0, 3).join(', ')}.`;
    }

    return {
      questionId: q.id,
      awardedMarks,
      maxMarks: q.marks,
      feedback,
      matchedConcepts,
      missingConcepts,
    };
  });

  const totalScore = breakdown.reduce((acc, b) => acc + b.awardedMarks, 0);
  const maxScore = breakdown.reduce((acc, b) => acc + b.maxMarks, 0);
  const percentage = maxScore > 0 ? Math.round((totalScore / maxScore) * 100) : 0;

  let band: ExamResult['band'] = 'Needs Review';
  if (percentage >= 75) band = 'Distinction';
  else if (percentage >= 60) band = 'Credit';
  else if (percentage >= 45) band = 'Pass';

  const summaryFeedback =
    band === 'Distinction'
      ? 'Excellent command of authorities, issue identification, and structured application.'
      : band === 'Credit'
        ? 'Good analysis. Strengthen your application of statutory and case authorities.'
        : band === 'Pass'
          ? 'Foundational grasp demonstrated; add deeper counter-arguments and case citations.'
          : 'Review the selected study sources and practice structured issue-rule-application responses.';

  return {
    totalScore,
    maxScore,
    percentage,
    band,
    summaryFeedback,
    breakdown,
    completedAt: new Date().toISOString(),
  };
}
