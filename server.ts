import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { buildDefaultTexts } from './src/shared/defaultTexts.ts';
import {
  areFriends,
  canAccessConversation,
  canSendMessage,
  evaluateExamSubmission,
  filterPublicSearch,
  isBlockedBetween,
  validateFriendRequestAction,
} from './src/shared/logic.ts';
import { createSeedDatabase } from './src/shared/seedData.ts';
import type {
  AppDatabase,
  AuditLogEntry,
  Comment,
  Conversation,
  EventItem,
  ExamQuestion,
  ExamRecord,
  Group,
  Institution,
  Message,
  NotificationItem,
  Post,
  ReactionKind,
  ReportItem,
  StudySource,
  UserProfile,
} from './src/shared/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '.data');
const DB_FILE = path.join(DATA_DIR, 'fire-counsel-db.json');

function ensureDb(): AppDatabase {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as AppDatabase;
      // Ensure new text keys are merged cleanly without losing custom admin overrides
      const defaults = buildDefaultTexts();
      parsed.siteConfig.texts = {
        ...defaults,
        ...(parsed.siteConfig?.texts ?? {}),
      };
      return parsed;
    } catch {
      // Fallback to fresh seed if file corrupted
    }
  }
  const seed = createSeedDatabase();
  fs.writeFileSync(DB_FILE, JSON.stringify(seed, null, 2), 'utf8');
  return seed;
}

let db: AppDatabase = ensureDb();

function saveDb() {
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf8');
}

// SSE live sync clients across index.html and admin.html tabs
const sseClients = new Set<express.Response>();

function broadcastSync(event: string, payload: Record<string, unknown> = {}) {
  const data = JSON.stringify({ event, ...payload, ts: Date.now() });
  for (const res of sseClients) {
    try {
      res.write(`data: ${data}\n\n`);
    } catch {
      sseClients.delete(res);
    }
  }
}

function addAudit(actorId: string, action: string, target: string, detail: string) {
  const actor = db.users.find((u) => u.id === actorId);
  const entry: AuditLogEntry = {
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    actorId,
    actorName: actor?.displayName ?? 'System Admin',
    action,
    target,
    detail,
    createdAt: new Date().toISOString(),
  };
  db.auditLogs.unshift(entry);
  if (db.auditLogs.length > 200) db.auditLogs = db.auditLogs.slice(0, 200);
}

function pushNotification(
  userId: string,
  type: NotificationItem['type'],
  summary: string,
  actorId?: string,
  targetId?: string
) {
  if (!userId || userId === actorId) return;
  const item: NotificationItem = {
    id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    userId,
    type,
    actorId,
    targetId,
    summary,
    read: false,
    createdAt: new Date().toISOString(),
  };
  db.notifications.unshift(item);
}

function getRequestUser(req: express.Request): UserProfile | undefined {
  const uid =
    (req.headers['x-user-id'] as string | undefined) ||
    (req.query.userId as string | undefined) ||
    'u-chioma';
  return db.users.find((u) => u.id === uid) ?? db.users[0];
}

function requireAdminOrMod(req: express.Request, res: express.Response): UserProfile | null {
  const actor = getRequestUser(req);
  // Admin studio passes x-admin-studio: true or acts as an admin user
  const isAdminStudioHeader = req.headers['x-admin-studio'] === 'true';
  if (isAdminStudioHeader) {
    return db.users.find((u) => u.role === 'admin') ?? actor ?? null;
  }
  if (!actor || (actor.role !== 'admin' && actor.role !== 'moderator')) {
    res.status(403).json({ error: 'Forbidden: moderator or admin role required.' });
    return null;
  }
  return actor;
}

// Simple rate limiter per user/action to satisfy abuse/spam controls
const rateBuckets = new Map<string, number[]>();
function checkRateLimit(key: string, maxPerMinute = 45): boolean {
  const now = Date.now();
  const list = (rateBuckets.get(key) ?? []).filter((t) => now - t < 60_000);
  if (list.length >= maxPerMinute) return false;
  list.push(now);
  rateBuckets.set(key, list);
  return true;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  // SSE stream for real-time updates between Admin Studio and Main App
  app.get('/api/events/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();
    res.write(`data: ${JSON.stringify({ event: 'connected', ts: Date.now() })}\n\n`);
    sseClients.add(res);
    req.on('close', () => {
      sseClients.delete(res);
    });
  });

  // Bootstrap endpoint scoped safely to the requesting user
  app.get('/api/bootstrap', (req, res) => {
    const requestedId = (req.query.userId as string) || 'u-chioma';
    const currentUser = db.users.find((u) => u.id === requestedId) ?? db.users[0];
    const uid = currentUser?.id ?? 'u-chioma';

    // Only return conversations the user participates in & not blocked
    const userConversations = db.conversations.filter((c) =>
      canAccessConversation(uid, c, db.blocks)
    );
    const allowedConvIds = new Set(userConversations.map((c) => c.id));
    const userMessages = db.messages.filter((m) => allowedConvIds.has(m.conversationId));

    // Only return notifications belonging to current user
    const userNotifications = db.notifications.filter((n) => n.userId === uid);
    const userBookmarks = db.bookmarks.filter((b) => b.userId === uid);
    const userExams = db.exams.filter((e) => e.userId === uid);

    res.json({
      currentUserId: uid,
      siteConfig: db.siteConfig,
      users: db.users.map((u) => {
        if (u.id === uid) return u;
        return {
          ...u,
          isOnline: u.privacy.showOnlineStatus ? u.isOnline : false,
          institutionName: u.privacy.showInstitution ? u.institutionName : 'Hidden by privacy settings',
        };
      }),
      institutions: db.institutions,
      courses: db.courses,
      sources: db.sources,
      exams: userExams,
      posts: db.posts.filter((p) => {
        if (p.status === 'removed') return false;
        if (p.authorId === uid) return true;
        if (p.status !== 'published') return false;
        if (p.audience === 'private') return false;
        if (isBlockedBetween(db.blocks, uid, p.authorId)) return false;
        return true;
      }),
      comments: db.comments,
      follows: db.follows,
      friendRequests: db.friendRequests.filter(
        (r) => r.fromUserId === uid || r.toUserId === uid
      ),
      friendships: db.friendships,
      blocks: db.blocks.filter((b) => b.blockerId === uid || b.blockedId === uid),
      bookmarks: userBookmarks,
      groups: db.groups.filter(
        (g) => g.visibility === 'public' || g.discoverable || g.memberIds.includes(uid)
      ),
      events: db.events,
      conversations: userConversations,
      messages: userMessages,
      notifications: userNotifications,
    });
  });

  // Search endpoint enforcing privacy & blocking
  app.get('/api/search', (req, res) => {
    const q = String(req.query.q ?? '');
    const user = getRequestUser(req);
    const uid = user?.id ?? 'u-chioma';
    const results = filterPublicSearch(q, uid, {
      users: db.users,
      posts: db.posts,
      groups: db.groups,
      institutions: db.institutions,
      events: db.events,
      friendships: db.friendships,
      follows: db.follows,
      blocks: db.blocks,
    });
    res.json(results);
  });

  // --- USERS & PROFILES ---
  app.post('/api/users/register', (req, res) => {
    if (!db.siteConfig.features.enableRegistration) {
      return res.status(403).json({ error: 'New account registration is currently paused by administrator.' });
    }
    const {
      displayName,
      username,
      institutionId,
      customInstitutionName,
      institutionType,
      country,
      faculty,
      academicLevel,
      professionalRole,
      bio,
    } = req.body ?? {};

    if (!displayName?.trim() || !username?.trim()) {
      return res.status(400).json({ error: 'Display name and username are required.' });
    }
    const cleanUsername = String(username).trim().toLowerCase().replace(/[^a-z0-9_.-]/g, '');
    if (cleanUsername.length < 3) {
      return res.status(400).json({ error: 'Username must be at least 3 valid characters.' });
    }
    if (db.users.some((u) => u.username.toLowerCase() === cleanUsername)) {
      return res.status(409).json({ error: 'That username is already taken.' });
    }

    let inst = db.institutions.find((i) => i.id === institutionId);
    if (!inst && customInstitutionName?.trim()) {
      inst = {
        id: `inst-${Date.now()}`,
        name: String(customInstitutionName).trim(),
        shortName: String(customInstitutionName).trim().slice(0, 12),
        country: country || 'Global',
        type: institutionType || 'University',
        website: '',
        verified: false,
        status: 'pending',
      };
      db.institutions.push(inst);
    }

    const newUser: UserProfile = {
      id: `u-${Date.now()}`,
      username: cleanUsername,
      displayName: String(displayName).trim(),
      avatarUrl: '',
      coverUrl: '',
      bio: String(bio ?? '').trim() || 'Academic scholar and lifelong learner on Fire Counsel.',
      country: country || inst?.country || 'Nigeria',
      institutionId: inst?.id ?? 'inst-ind',
      institutionName: inst?.name ?? 'Independent Scholars & Practitioners',
      institutionType: inst?.type ?? institutionType ?? 'Independent',
      faculty: String(faculty ?? '').trim() || 'General Studies',
      academicLevel: String(academicLevel ?? '').trim() || 'Scholar',
      professionalRole: String(professionalRole ?? '').trim() || 'Student',
      skills: ['Research', 'Critical Writing'],
      careerInterests: ['Academia', 'Policy'],
      researchInterests: ['Interdisciplinary Studies'],
      achievements: [],
      website: '',
      verified: false, // Self-declared institution never auto-receives verified badge
      role: 'member',
      status: 'active',
      isOnline: true,
      privacy: {
        profileVisibility: 'public',
        showInstitution: true,
        showOnlineStatus: true,
        allowMessagesFrom: 'everyone',
      },
      studyHoursThisWeek: 0,
      studyStreakDays: 1,
      createdAt: new Date().toISOString(),
    };

    db.users.push(newUser);
    saveDb();
    broadcastSync('user_registered', { userId: newUser.id });
    res.status(201).json({ user: newUser });
  });

  app.patch('/api/users/:id', (req, res) => {
    const actor = getRequestUser(req);
    const target = db.users.find((u) => u.id === req.params.id);
    if (!target) return res.status(404).json({ error: 'User not found.' });
    if (!actor || (actor.id !== target.id && actor.role !== 'admin')) {
      return res.status(403).json({ error: 'Not authorized to edit this profile.' });
    }

    const body = req.body ?? {};
    // Prevent non-admins from escalating role, verified status, or account status
    const allowedFields: (keyof UserProfile)[] = [
      'displayName',
      'bio',
      'country',
      'institutionId',
      'institutionName',
      'institutionType',
      'faculty',
      'academicLevel',
      'professionalRole',
      'skills',
      'careerInterests',
      'researchInterests',
      'achievements',
      'website',
      'avatarUrl',
      'coverUrl',
      'privacy',
    ];
    for (const key of allowedFields) {
      if (body[key] !== undefined) {
        (target as unknown as Record<string, unknown>)[key] = body[key];
      }
    }
    if (body.username && typeof body.username === 'string') {
      const clean = body.username.trim().toLowerCase().replace(/[^a-z0-9_.-]/g, '');
      if (
        clean.length >= 3 &&
        !db.users.some((u) => u.id !== target.id && u.username.toLowerCase() === clean)
      ) {
        target.username = clean;
      }
    }

    saveDb();
    broadcastSync('state_updated', { scope: 'users' });
    res.json({ user: target });
  });

  // --- INSTITUTIONS ---
  app.post('/api/institutions', (req, res) => {
    const actor = getRequestUser(req);
    const { name, shortName, country, type, website } = req.body ?? {};
    if (!name?.trim() || !country?.trim()) {
      return res.status(400).json({ error: 'Institution name and country are required.' });
    }
    const inst: Institution = {
      id: `inst-${Date.now()}`,
      name: String(name).trim(),
      shortName: String(shortName || name).trim().slice(0, 14),
      country: String(country).trim(),
      type: type || 'University',
      website: String(website ?? '').trim(),
      verified: false,
      status: 'pending',
      suggestedBy: actor?.id,
    };
    db.institutions.push(inst);
    saveDb();
    broadcastSync('state_updated', { scope: 'institutions' });
    res.status(201).json({ institution: inst });
  });

  // --- POSTS, ARTICLES, REACTIONS, COMMENTS, BOOKMARKS ---
  app.post('/api/posts', (req, res) => {
    const actor = getRequestUser(req);
    if (!actor || actor.status === 'suspended') {
      return res.status(403).json({ error: 'Account cannot publish content.' });
    }
    if (!checkRateLimit(`post:${actor.id}`, 25)) {
      return res.status(429).json({ error: 'Posting too quickly. Please wait a moment.' });
    }

    const {
      type = 'post',
      title,
      subtitle,
      body,
      coverImage,
      mediaUrls = [],
      documentAttachment,
      linkPreview,
      references,
      topicTags = [],
      category = 'Academic Discussion',
      groupId,
      audience = 'public',
      pollOptions,
      status = 'published',
    } = req.body ?? {};

    if (!body?.trim() && !title?.trim()) {
      return res.status(400).json({ error: 'Post content cannot be empty.' });
    }

    if (groupId) {
      const grp = db.groups.find((g) => g.id === groupId);
      if (!grp || !grp.memberIds.includes(actor.id)) {
        return res.status(403).json({ error: 'Join this group before posting to it.' });
      }
    }

    const post: Post = {
      id: `post-${Date.now()}`,
      authorId: actor.id,
      type,
      title: title?.trim() || undefined,
      subtitle: subtitle?.trim() || undefined,
      body: String(body ?? '').trim(),
      coverImage: coverImage || undefined,
      mediaUrls: Array.isArray(mediaUrls) ? mediaUrls.slice(0, 6) : [],
      documentAttachment: documentAttachment || undefined,
      linkPreview: linkPreview || undefined,
      references: references?.trim() || undefined,
      topicTags: Array.isArray(topicTags) ? topicTags : [],
      category: String(category),
      groupId: groupId || undefined,
      audience: groupId ? 'group' : audience,
      pollOptions: Array.isArray(pollOptions)
        ? pollOptions
            .filter((o: string) => String(o).trim())
            .map((o: string, idx: number) => ({
              id: `opt-${Date.now()}-${idx}`,
              text: String(o).trim(),
              voterIds: [],
            }))
        : undefined,
      status: status === 'draft' ? 'draft' : 'published',
      reactionsByUser: {},
      repostUserIds: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    db.posts.unshift(post);
    saveDb();
    broadcastSync('state_updated', { scope: 'posts' });
    res.status(201).json({ post });
  });

  app.patch('/api/posts/:id', (req, res) => {
    const actor = getRequestUser(req);
    const post = db.posts.find((p) => p.id === req.params.id);
    if (!post) return res.status(404).json({ error: 'Post not found.' });
    if (!actor || (post.authorId !== actor.id && actor.role !== 'admin' && actor.role !== 'moderator')) {
      return res.status(403).json({ error: 'Cannot edit another user’s post.' });
    }
    const { title, subtitle, body, audience, status, category, references, topicTags } = req.body ?? {};
    if (title !== undefined) post.title = title;
    if (subtitle !== undefined) post.subtitle = subtitle;
    if (body !== undefined) post.body = body;
    if (audience !== undefined) post.audience = audience;
    if (status !== undefined) post.status = status;
    if (category !== undefined) post.category = category;
    if (references !== undefined) post.references = references;
    if (Array.isArray(topicTags)) post.topicTags = topicTags;
    post.updatedAt = new Date().toISOString();

    saveDb();
    broadcastSync('state_updated', { scope: 'posts' });
    res.json({ post });
  });

  app.delete('/api/posts/:id', (req, res) => {
    const actor = getRequestUser(req);
    const post = db.posts.find((p) => p.id === req.params.id);
    if (!post) return res.status(404).json({ error: 'Post not found.' });
    if (!actor || (post.authorId !== actor.id && actor.role !== 'admin' && actor.role !== 'moderator')) {
      return res.status(403).json({ error: 'Cannot delete this post.' });
    }
    post.status = 'removed';
    saveDb();
    broadcastSync('state_updated', { scope: 'posts' });
    res.json({ ok: true });
  });

  app.post('/api/posts/:id/react', (req, res) => {
    const actor = getRequestUser(req);
    const post = db.posts.find((p) => p.id === req.params.id);
    if (!actor || !post) return res.status(404).json({ error: 'Not found.' });
    const kind: ReactionKind = req.body?.kind || 'like';
    if (post.reactionsByUser[actor.id] === kind) {
      delete post.reactionsByUser[actor.id];
    } else {
      post.reactionsByUser[actor.id] = kind;
      pushNotification(
        post.authorId,
        'reaction',
        `${actor.displayName} reacted (${kind}) to your post.`,
        actor.id,
        post.id
      );
    }
    saveDb();
    broadcastSync('state_updated', { scope: 'posts' });
    res.json({ post });
  });

  app.post('/api/posts/:id/repost', (req, res) => {
    const actor = getRequestUser(req);
    const post = db.posts.find((p) => p.id === req.params.id);
    if (!actor || !post) return res.status(404).json({ error: 'Not found.' });
    if (post.repostUserIds.includes(actor.id)) {
      post.repostUserIds = post.repostUserIds.filter((id) => id !== actor.id);
    } else {
      post.repostUserIds.push(actor.id);
      pushNotification(
        post.authorId,
        'repost',
        `${actor.displayName} reposted your publication.`,
        actor.id,
        post.id
      );
    }
    saveDb();
    broadcastSync('state_updated', { scope: 'posts' });
    res.json({ post });
  });

  app.post('/api/posts/:id/bookmark', (req, res) => {
    const actor = getRequestUser(req);
    const post = db.posts.find((p) => p.id === req.params.id);
    if (!actor || !post) return res.status(404).json({ error: 'Not found.' });
    const exists = db.bookmarks.findIndex((b) => b.userId === actor.id && b.postId === post.id);
    if (exists >= 0) {
      db.bookmarks.splice(exists, 1);
    } else {
      db.bookmarks.unshift({
        userId: actor.id,
        postId: post.id,
        createdAt: new Date().toISOString(),
      });
    }
    saveDb();
    broadcastSync('state_updated', { scope: 'bookmarks' });
    res.json({ bookmarked: exists < 0 });
  });

  app.post('/api/posts/:id/vote', (req, res) => {
    const actor = getRequestUser(req);
    const post = db.posts.find((p) => p.id === req.params.id);
    if (!actor || !post || !post.pollOptions) return res.status(404).json({ error: 'Poll not found.' });
    const { optionId } = req.body ?? {};
    for (const opt of post.pollOptions) {
      opt.voterIds = opt.voterIds.filter((id) => id !== actor.id);
      if (opt.id === optionId) {
        opt.voterIds.push(actor.id);
      }
    }
    saveDb();
    broadcastSync('state_updated', { scope: 'posts' });
    res.json({ post });
  });

  app.post('/api/posts/:id/comments', (req, res) => {
    const actor = getRequestUser(req);
    const post = db.posts.find((p) => p.id === req.params.id);
    if (!actor || !post) return res.status(404).json({ error: 'Post not found.' });
    const { body, parentId } = req.body ?? {};
    if (!body?.trim()) return res.status(400).json({ error: 'Comment cannot be empty.' });

    const comment: Comment = {
      id: `com-${Date.now()}`,
      postId: post.id,
      parentId: parentId || undefined,
      authorId: actor.id,
      body: String(body).trim(),
      reactionsByUser: {},
      createdAt: new Date().toISOString(),
    };
    db.comments.push(comment);
    pushNotification(
      post.authorId,
      'comment',
      `${actor.displayName} commented on your post.`,
      actor.id,
      post.id
    );
    // Notify @mentioned usernames
    const mentions = String(body).match(/@([a-z0-9_.-]+)/gi) ?? [];
    for (const m of mentions) {
      const uname = m.slice(1).toLowerCase();
      const target = db.users.find((u) => u.username.toLowerCase() === uname);
      if (target) {
        pushNotification(
          target.id,
          'mention',
          `${actor.displayName} mentioned you in a discussion.`,
          actor.id,
          post.id
        );
      }
    }
    saveDb();
    broadcastSync('state_updated', { scope: 'comments' });
    res.status(201).json({ comment });
  });

  app.delete('/api/comments/:id', (req, res) => {
    const actor = getRequestUser(req);
    const com = db.comments.find((c) => c.id === req.params.id);
    if (!com) return res.status(404).json({ error: 'Comment not found.' });
    if (!actor || (com.authorId !== actor.id && actor.role !== 'admin' && actor.role !== 'moderator')) {
      return res.status(403).json({ error: 'Cannot delete this comment.' });
    }
    com.deleted = true;
    com.body = '[Comment removed]';
    saveDb();
    broadcastSync('state_updated', { scope: 'comments' });
    res.json({ ok: true });
  });

  // --- SOCIAL GRAPH (FOLLOW, FRIEND, BLOCK) ---
  app.post('/api/social/follow', (req, res) => {
    const actor = getRequestUser(req);
    const { targetUserId } = req.body ?? {};
    if (!actor || !targetUserId || actor.id === targetUserId) {
      return res.status(400).json({ error: 'Invalid follow target.' });
    }
    if (isBlockedBetween(db.blocks, actor.id, targetUserId)) {
      return res.status(403).json({ error: 'Blocked users cannot follow each other.' });
    }
    const idx = db.follows.findIndex(
      (f) => f.followerId === actor.id && f.followingId === targetUserId
    );
    if (idx >= 0) {
      db.follows.splice(idx, 1);
    } else {
      db.follows.push({
        followerId: actor.id,
        followingId: targetUserId,
        createdAt: new Date().toISOString(),
      });
      pushNotification(
        targetUserId,
        'follow',
        `${actor.displayName} started following you.`,
        actor.id,
        actor.id
      );
    }
    saveDb();
    broadcastSync('state_updated', { scope: 'social' });
    res.json({ following: idx < 0 });
  });

  app.post('/api/social/friend-request', (req, res) => {
    const actor = getRequestUser(req);
    const { targetUserId, action = 'send' } = req.body ?? {};
    if (!actor) return res.status(401).json({ error: 'User required.' });

    if (action === 'cancel') {
      db.friendRequests = db.friendRequests.filter(
        (r) => !(r.fromUserId === actor.id && r.toUserId === targetUserId && r.status === 'pending')
      );
      saveDb();
      broadcastSync('state_updated', { scope: 'social' });
      return res.json({ ok: true });
    }

    const check = validateFriendRequestAction(
      actor.id,
      targetUserId,
      db.friendships,
      db.friendRequests,
      db.blocks
    );
    if (!check.ok) {
      return res.status(400).json({ error: check.error });
    }

    const reqItem = {
      id: `fr-${Date.now()}`,
      fromUserId: actor.id,
      toUserId: targetUserId,
      status: 'pending' as const,
      createdAt: new Date().toISOString(),
    };
    db.friendRequests.unshift(reqItem);
    pushNotification(
      targetUserId,
      'friend_request',
      `${actor.displayName} sent you a friend request.`,
      actor.id,
      reqItem.id
    );
    saveDb();
    broadcastSync('state_updated', { scope: 'social' });
    res.status(201).json({ request: reqItem });
  });

  app.post('/api/social/friend-respond', (req, res) => {
    const actor = getRequestUser(req);
    const { requestId, decision } = req.body ?? {};
    const fr = db.friendRequests.find((r) => r.id === requestId);
    if (!actor || !fr || fr.toUserId !== actor.id || fr.status !== 'pending') {
      return res.status(404).json({ error: 'Pending friend request not found.' });
    }
    if (decision === 'accept') {
      fr.status = 'accepted';
      if (!areFriends(db.friendships, fr.fromUserId, fr.toUserId)) {
        db.friendships.push({
          id: `fs-${Date.now()}`,
          userA: fr.fromUserId,
          userB: fr.toUserId,
          createdAt: new Date().toISOString(),
        });
      }
      pushNotification(
        fr.fromUserId,
        'friend_accept',
        `${actor.displayName} accepted your friend request.`,
        actor.id,
        actor.id
      );
    } else {
      fr.status = 'rejected';
    }
    saveDb();
    broadcastSync('state_updated', { scope: 'social' });
    res.json({ request: fr });
  });

  app.post('/api/social/unfriend', (req, res) => {
    const actor = getRequestUser(req);
    const { targetUserId } = req.body ?? {};
    if (!actor) return res.status(401).json({ error: 'Unauthorized.' });
    db.friendships = db.friendships.filter(
      (f) =>
        !(
          (f.userA === actor.id && f.userB === targetUserId) ||
          (f.userA === targetUserId && f.userB === actor.id)
        )
    );
    saveDb();
    broadcastSync('state_updated', { scope: 'social' });
    res.json({ ok: true });
  });

  app.post('/api/social/block', (req, res) => {
    const actor = getRequestUser(req);
    const { targetUserId } = req.body ?? {};
    if (!actor || !targetUserId || actor.id === targetUserId) {
      return res.status(400).json({ error: 'Invalid block target.' });
    }
    const idx = db.blocks.findIndex(
      (b) => b.blockerId === actor.id && b.blockedId === targetUserId
    );
    if (idx >= 0) {
      db.blocks.splice(idx, 1);
    } else {
      db.blocks.push({
        blockerId: actor.id,
        blockedId: targetUserId,
        createdAt: new Date().toISOString(),
      });
      // Sever follows & friendships on block
      db.follows = db.follows.filter(
        (f) =>
          !(
            (f.followerId === actor.id && f.followingId === targetUserId) ||
            (f.followerId === targetUserId && f.followingId === actor.id)
          )
      );
      db.friendships = db.friendships.filter(
        (f) =>
          !(
            (f.userA === actor.id && f.userB === targetUserId) ||
            (f.userA === targetUserId && f.userB === actor.id)
          )
      );
      db.friendRequests = db.friendRequests.filter(
        (r) =>
          !(
            (r.fromUserId === actor.id && r.toUserId === targetUserId) ||
            (r.fromUserId === targetUserId && r.toUserId === actor.id)
          )
      );
    }
    saveDb();
    broadcastSync('state_updated', { scope: 'social' });
    res.json({ blocked: idx < 0 });
  });

  // --- MESSAGING (STRICT SERVER MEMBERSHIP CHECK) ---
  app.get('/api/conversations/:id', (req, res) => {
    const actor = getRequestUser(req);
    const conv = db.conversations.find((c) => c.id === req.params.id);
    if (!conv) return res.status(404).json({ error: 'Conversation not found.' });
    if (!actor || !canAccessConversation(actor.id, conv, db.blocks)) {
      return res.status(403).json({ error: 'Forbidden: you are not a participant of this conversation.' });
    }
    const messages = db.messages.filter((m) => m.conversationId === conv.id);
    res.json({ conversation: conv, messages });
  });

  app.post('/api/conversations', (req, res) => {
    const actor = getRequestUser(req);
    const { recipientId, participantIds, title, isGroup } = req.body ?? {};
    if (!actor) return res.status(401).json({ error: 'Unauthorized.' });

    if (!isGroup && recipientId) {
      const target = db.users.find((u) => u.id === recipientId);
      if (!target) return res.status(404).json({ error: 'Recipient not found.' });
      const check = canSendMessage(actor.id, target, db.friendships, db.follows, db.blocks);
      if (!check.allowed) {
        return res.status(403).json({ error: check.reason });
      }
      const existing = db.conversations.find(
        (c) =>
          !c.isGroup &&
          c.participantIds.length === 2 &&
          c.participantIds.includes(actor.id) &&
          c.participantIds.includes(recipientId)
      );
      if (existing) return res.json({ conversation: existing });
      const conv: Conversation = {
        id: `conv-${Date.now()}`,
        isGroup: false,
        participantIds: [actor.id, recipientId],
        mutedBy: [],
        updatedAt: new Date().toISOString(),
      };
      db.conversations.unshift(conv);
      saveDb();
      broadcastSync('state_updated', { scope: 'messages' });
      return res.status(201).json({ conversation: conv });
    }

    const members = Array.from(new Set([actor.id, ...(Array.isArray(participantIds) ? participantIds : [])]));
    const conv: Conversation = {
      id: `conv-${Date.now()}`,
      isGroup: true,
      title: String(title || 'Study Group Chat').trim(),
      participantIds: members,
      mutedBy: [],
      updatedAt: new Date().toISOString(),
    };
    db.conversations.unshift(conv);
    saveDb();
    broadcastSync('state_updated', { scope: 'messages' });
    res.status(201).json({ conversation: conv });
  });

  app.post('/api/conversations/:id/messages', (req, res) => {
    const actor = getRequestUser(req);
    const conv = db.conversations.find((c) => c.id === req.params.id);
    if (!conv) return res.status(404).json({ error: 'Conversation not found.' });
    if (!actor || !canAccessConversation(actor.id, conv, db.blocks)) {
      return res.status(403).json({ error: 'Forbidden: non-members cannot send messages here.' });
    }
    const { body, replyToId, attachment } = req.body ?? {};
    if (!body?.trim() && !attachment) {
      return res.status(400).json({ error: 'Message cannot be empty.' });
    }
    const msg: Message = {
      id: `msg-${Date.now()}`,
      conversationId: conv.id,
      senderId: actor.id,
      body: String(body ?? '').trim(),
      replyToId: replyToId || undefined,
      attachment: attachment || undefined,
      reactionsByUser: {},
      readBy: [actor.id],
      createdAt: new Date().toISOString(),
    };
    db.messages.push(msg);
    conv.updatedAt = msg.createdAt;
    for (const pid of conv.participantIds) {
      if (pid !== actor.id && !conv.mutedBy.includes(pid)) {
        pushNotification(
          pid,
          'message',
          `${actor.displayName} sent a message${conv.isGroup ? ` in ${conv.title}` : ''}.`,
          actor.id,
          conv.id
        );
      }
    }
    saveDb();
    broadcastSync('state_updated', { scope: 'messages' });
    res.status(201).json({ message: msg });
  });

  app.patch('/api/messages/:id', (req, res) => {
    const actor = getRequestUser(req);
    const msg = db.messages.find((m) => m.id === req.params.id);
    if (!actor || !msg) return res.status(404).json({ error: 'Message not found.' });
    const { body, deleted, reaction } = req.body ?? {};
    if (reaction !== undefined) {
      if (msg.reactionsByUser[actor.id] === reaction) delete msg.reactionsByUser[actor.id];
      else msg.reactionsByUser[actor.id] = reaction;
      saveDb();
      broadcastSync('state_updated', { scope: 'messages' });
      return res.json({ message: msg });
    }
    if (msg.senderId !== actor.id) {
      return res.status(403).json({ error: 'Only the sender can edit or delete their message.' });
    }
    if (deleted) {
      msg.deleted = true;
      msg.body = '[Message deleted]';
    } else if (body !== undefined) {
      msg.body = String(body).trim();
      msg.editedAt = new Date().toISOString();
    }
    saveDb();
    broadcastSync('state_updated', { scope: 'messages' });
    res.json({ message: msg });
  });

  app.post('/api/conversations/:id/read', (req, res) => {
    const actor = getRequestUser(req);
    const conv = db.conversations.find((c) => c.id === req.params.id);
    if (!actor || !conv || !canAccessConversation(actor.id, conv, db.blocks)) {
      return res.status(403).json({ error: 'Forbidden.' });
    }
    for (const m of db.messages) {
      if (m.conversationId === conv.id && !m.readBy.includes(actor.id)) {
        m.readBy.push(actor.id);
      }
    }
    saveDb();
    res.json({ ok: true });
  });

  app.post('/api/conversations/:id/mute', (req, res) => {
    const actor = getRequestUser(req);
    const conv = db.conversations.find((c) => c.id === req.params.id);
    if (!actor || !conv || !canAccessConversation(actor.id, conv, db.blocks)) {
      return res.status(403).json({ error: 'Forbidden.' });
    }
    if (conv.mutedBy.includes(actor.id)) {
      conv.mutedBy = conv.mutedBy.filter((id) => id !== actor.id);
    } else {
      conv.mutedBy.push(actor.id);
    }
    saveDb();
    broadcastSync('state_updated', { scope: 'messages' });
    res.json({ muted: conv.mutedBy.includes(actor.id) });
  });

  // --- GROUPS & EVENTS ---
  app.post('/api/groups', (req, res) => {
    const actor = getRequestUser(req);
    const { name, description, category, visibility = 'public', institutionSpan, rules } = req.body ?? {};
    if (!actor || !name?.trim()) return res.status(400).json({ error: 'Group name required.' });
    const grp: Group = {
      id: `grp-${Date.now()}`,
      name: String(name).trim(),
      description: String(description ?? '').trim() || 'Academic study and research community.',
      category: String(category || 'Study Group'),
      visibility: visibility === 'private' ? 'private' : 'public',
      discoverable: true,
      rules: Array.isArray(rules) && rules.length ? rules : ['Cite sources and engage constructively.'],
      institutionSpan: String(institutionSpan || actor.institutionName || 'Cross-University'),
      memberIds: [actor.id],
      pendingIds: [],
      adminIds: [actor.id],
      accentTone: '#F97316',
      createdAt: new Date().toISOString(),
    };
    db.groups.unshift(grp);
    saveDb();
    broadcastSync('state_updated', { scope: 'groups' });
    res.status(201).json({ group: grp });
  });

  app.post('/api/groups/:id/join', (req, res) => {
    const actor = getRequestUser(req);
    const grp = db.groups.find((g) => g.id === req.params.id);
    if (!actor || !grp) return res.status(404).json({ error: 'Group not found.' });
    if (grp.memberIds.includes(actor.id)) {
      return res.json({ group: grp, status: 'member' });
    }
    if (grp.visibility === 'private') {
      if (!grp.pendingIds.includes(actor.id)) grp.pendingIds.push(actor.id);
      saveDb();
      broadcastSync('state_updated', { scope: 'groups' });
      return res.json({ group: grp, status: 'pending' });
    }
    grp.memberIds.push(actor.id);
    saveDb();
    broadcastSync('state_updated', { scope: 'groups' });
    res.json({ group: grp, status: 'member' });
  });

  app.post('/api/groups/:id/leave', (req, res) => {
    const actor = getRequestUser(req);
    const grp = db.groups.find((g) => g.id === req.params.id);
    if (!actor || !grp) return res.status(404).json({ error: 'Group not found.' });
    grp.memberIds = grp.memberIds.filter((id) => id !== actor.id);
    grp.pendingIds = grp.pendingIds.filter((id) => id !== actor.id);
    saveDb();
    broadcastSync('state_updated', { scope: 'groups' });
    res.json({ group: grp });
  });

  app.post('/api/events', (req, res) => {
    const actor = getRequestUser(req);
    const { title, description, dateTime, timezone, format, venueOrLink, groupId } = req.body ?? {};
    if (!actor || !title?.trim() || !dateTime) {
      return res.status(400).json({ error: 'Title and date/time are required.' });
    }
    const ev: EventItem = {
      id: `ev-${Date.now()}`,
      title: String(title).trim(),
      description: String(description ?? '').trim(),
      dateTime,
      timezone: timezone || 'WAT (UTC+1)',
      format: format || 'Online',
      venueOrLink: String(venueOrLink ?? '').trim() || 'TBA',
      organizerId: actor.id,
      groupId: groupId || undefined,
      visibility: 'public',
      attendingIds: [actor.id],
      interestedIds: [],
      cancelled: false,
      createdAt: new Date().toISOString(),
    };
    db.events.unshift(ev);
    saveDb();
    broadcastSync('state_updated', { scope: 'events' });
    res.status(201).json({ event: ev });
  });

  app.post('/api/events/:id/rsvp', (req, res) => {
    const actor = getRequestUser(req);
    const ev = db.events.find((e) => e.id === req.params.id);
    if (!actor || !ev) return res.status(404).json({ error: 'Event not found.' });
    const mode = req.body?.mode || 'attending';
    ev.attendingIds = ev.attendingIds.filter((id) => id !== actor.id);
    ev.interestedIds = ev.interestedIds.filter((id) => id !== actor.id);
    if (mode === 'attending') ev.attendingIds.push(actor.id);
    else if (mode === 'interested') ev.interestedIds.push(actor.id);
    saveDb();
    broadcastSync('state_updated', { scope: 'events' });
    res.json({ event: ev });
  });

  // --- NOTIFICATIONS ---
  app.post('/api/notifications/read-all', (req, res) => {
    const actor = getRequestUser(req);
    if (!actor) return res.status(401).json({ error: 'Unauthorized.' });
    for (const n of db.notifications) {
      if (n.userId === actor.id) n.read = true;
    }
    saveDb();
    broadcastSync('state_updated', { scope: 'notifications' });
    res.json({ ok: true });
  });

  app.post('/api/notifications/:id/read', (req, res) => {
    const actor = getRequestUser(req);
    const n = db.notifications.find((item) => item.id === req.params.id);
    if (!actor || !n || n.userId !== actor.id) return res.status(404).json({ error: 'Not found.' });
    n.read = true;
    saveDb();
    res.json({ notification: n });
  });

  // --- EXAMS ---
  app.post('/api/exams', (req, res) => {
    const actor = getRequestUser(req);
    if (!actor) return res.status(401).json({ error: 'Unauthorized.' });
    const {
      title,
      courseId,
      sourceIds = [],
      format = 'Problem question',
      durationMinutes = 120,
      questionCount = 3,
      difficulty = 'Moderate',
      markingOption = 'Fire Counsel marking guide',
    } = req.body ?? {};
    const course = db.courses.find((c) => c.id === courseId) ?? db.courses[0];
    const selectedSources = db.sources.filter((s) =>
      sourceIds.length ? sourceIds.includes(s.id) : s.courseId === course.id
    );
    const count = Math.max(1, Math.min(5, Number(questionCount) || 3));
    const baseMarks = Math.floor(100 / count);

    const questions: ExamQuestion[] = Array.from({ length: count }).map((_, idx) => {
      const src = selectedSources[idx % Math.max(1, selectedSources.length)];
      const marks = idx === count - 1 ? 100 - baseMarks * (count - 1) : baseMarks;
      const prompt = src
        ? format === 'Essay'
          ? `Critically evaluate the core doctrines in ${src.title} (${src.citation}), assessing their contemporary application in ${course.title}.`
          : `Problem Question ${idx + 1}: Applying ${src.title} (${src.citation}) and related principles in ${course.title}, advise the parties on their rights, liabilities, and remedies.`
        : `Analyze the foundational doctrines of ${course.title} with reference to leading authorities.`;

      return {
        id: `eq-${Date.now()}-${idx + 1}`,
        prompt,
        marks,
        sourceIds: src ? [src.id] : [],
        expectedConcepts: src?.keywords ?? ['authority', 'principle', 'application'],
        modelAnswer: src
          ? `${src.summary} Key principles: ${src.content}`
          : 'Identify legal issues, state the governing rule and authorities, apply rigorously to facts, and conclude.',
      };
    });

    const exam: ExamRecord = {
      id: `exam-${Date.now()}`,
      userId: actor.id,
      title: String(title || `${course.title} — Practice Exam`).trim(),
      courseId: course.id,
      courseName: course.title,
      sourceIds: selectedSources.map((s) => s.id),
      format,
      durationMinutes: Number(durationMinutes) || 120,
      questionCount: count,
      difficulty,
      markingOption,
      status: 'in_progress',
      scheduledDate: new Date().toISOString(),
      questions,
      answers: {},
      createdAt: new Date().toISOString(),
    };
    db.exams.unshift(exam);
    saveDb();
    broadcastSync('state_updated', { scope: 'exams' });
    res.status(201).json({ exam });
  });

  app.post('/api/exams/:id/submit', (req, res) => {
    const actor = getRequestUser(req);
    const exam = db.exams.find((e) => e.id === req.params.id);
    if (!actor || !exam || exam.userId !== actor.id) {
      return res.status(404).json({ error: 'Exam not found.' });
    }
    const { answers = {} } = req.body ?? {};
    exam.answers = answers;
    exam.result = evaluateExamSubmission(exam.questions, answers);
    exam.status = 'completed';
    actor.studyHoursThisWeek = Math.min(80, actor.studyHoursThisWeek + 1);
    saveDb();
    broadcastSync('state_updated', { scope: 'exams' });
    res.json({ exam });
  });

  // --- REPORTS & EXPORT ---
  app.post('/api/reports', (req, res) => {
    const actor = getRequestUser(req);
    const { targetType, targetId, reason, details } = req.body ?? {};
    if (!actor || !targetType || !targetId || !reason) {
      return res.status(400).json({ error: 'Report target and reason are required.' });
    }
    const rep: ReportItem = {
      id: `rep-${Date.now()}`,
      reporterId: actor.id,
      targetType,
      targetId,
      reason: String(reason),
      details: String(details ?? '').trim(),
      status: 'open',
      createdAt: new Date().toISOString(),
    };
    db.reports.unshift(rep);
    saveDb();
    broadcastSync('state_updated', { scope: 'reports' });
    res.status(201).json({ report: rep });
  });

  app.get('/api/export/:userId', (req, res) => {
    const actor = getRequestUser(req);
    if (!actor || actor.id !== req.params.userId) {
      return res.status(403).json({ error: 'You may only export your own account data.' });
    }
    const bundle = {
      exportedAt: new Date().toISOString(),
      profile: actor,
      posts: db.posts.filter((p) => p.authorId === actor.id),
      comments: db.comments.filter((c) => c.authorId === actor.id),
      bookmarks: db.bookmarks.filter((b) => b.userId === actor.id),
      exams: db.exams.filter((e) => e.userId === actor.id),
    };
    res.json(bundle);
  });

  // ==========================================================
  // ADMIN STUDIO ENDPOINTS (Accessible for admin.html)
  // ==========================================================
  app.get('/api/admin/state', (req, res) => {
    const admin = requireAdminOrMod(req, res);
    if (!admin) return;
    res.json(db);
  });

  app.put('/api/admin/config', (req, res) => {
    const admin = requireAdminOrMod(req, res);
    if (!admin) return;
    const { theme, features, texts } = req.body ?? {};
    if (theme) {
      db.siteConfig.theme = { ...db.siteConfig.theme, ...theme };
    }
    if (features) {
      db.siteConfig.features = { ...db.siteConfig.features, ...features };
    }
    if (texts && typeof texts === 'object') {
      db.siteConfig.texts = { ...db.siteConfig.texts, ...texts };
      if (texts['brand.name']) {
        db.siteConfig.theme.brandName = texts['brand.name'];
      }
    }
    db.siteConfig.updatedAt = new Date().toISOString();
    addAudit(admin.id, 'Updated Site Copy & Configuration', 'SiteConfig', 'Published live changes from Admin Studio.');
    saveDb();
    broadcastSync('config_updated', { siteConfig: db.siteConfig });
    res.json({ siteConfig: db.siteConfig });
  });

  app.post('/api/admin/texts/reset', (req, res) => {
    const admin = requireAdminOrMod(req, res);
    if (!admin) return;
    const { key } = req.body ?? {};
    const defaults = buildDefaultTexts();
    if (key && defaults[key] !== undefined) {
      db.siteConfig.texts[key] = defaults[key];
      addAudit(admin.id, 'Reset Text Key', key, `Restored default copy: "${defaults[key]}"`);
    } else {
      db.siteConfig.texts = defaults;
      db.siteConfig.theme.brandName = defaults['brand.name'];
      addAudit(admin.id, 'Reset All Texts', 'All Copy Keys', 'Restored all text keys to default values.');
    }
    db.siteConfig.updatedAt = new Date().toISOString();
    saveDb();
    broadcastSync('config_updated', { siteConfig: db.siteConfig });
    res.json({ siteConfig: db.siteConfig });
  });

  app.patch('/api/admin/users/:id', (req, res) => {
    const admin = requireAdminOrMod(req, res);
    if (!admin) return;
    const target = db.users.find((u) => u.id === req.params.id);
    if (!target) return res.status(404).json({ error: 'User not found.' });
    const { verified, role, status, displayName, institutionName, faculty, bio } = req.body ?? {};
    if (typeof verified === 'boolean') target.verified = verified;
    if (role) target.role = role;
    if (status) target.status = status;
    if (displayName !== undefined) target.displayName = displayName;
    if (institutionName !== undefined) target.institutionName = institutionName;
    if (faculty !== undefined) target.faculty = faculty;
    if (bio !== undefined) target.bio = bio;
    addAudit(admin.id, 'Updated User Account', `${target.displayName} (@${target.username})`, `Verified=${target.verified}, Role=${target.role}, Status=${target.status}`);
    saveDb();
    broadcastSync('state_updated', { scope: 'admin' });
    res.json({ user: target });
  });

  app.patch('/api/admin/institutions/:id', (req, res) => {
    const admin = requireAdminOrMod(req, res);
    if (!admin) return;
    const inst = db.institutions.find((i) => i.id === req.params.id);
    if (!inst) return res.status(404).json({ error: 'Institution not found.' });
    Object.assign(inst, req.body ?? {});
    addAudit(admin.id, 'Updated Institution', inst.name, `Status=${inst.status}, Verified=${inst.verified}`);
    saveDb();
    broadcastSync('state_updated', { scope: 'institutions' });
    res.json({ institution: inst });
  });

  app.post('/api/admin/institutions', (req, res) => {
    const admin = requireAdminOrMod(req, res);
    if (!admin) return;
    const { name, shortName, country, type, website } = req.body ?? {};
    if (!name?.trim()) return res.status(400).json({ error: 'Name required.' });
    const inst: Institution = {
      id: `inst-${Date.now()}`,
      name: String(name).trim(),
      shortName: String(shortName || name).trim().slice(0, 14),
      country: String(country || 'Nigeria'),
      type: type || 'University',
      website: String(website || ''),
      verified: true,
      status: 'approved',
    };
    db.institutions.push(inst);
    addAudit(admin.id, 'Added Institution', inst.name, `${inst.country} · ${inst.type}`);
    saveDb();
    broadcastSync('state_updated', { scope: 'institutions' });
    res.status(201).json({ institution: inst });
  });

  app.delete('/api/admin/institutions/:id', (req, res) => {
    const admin = requireAdminOrMod(req, res);
    if (!admin) return;
    const inst = db.institutions.find((i) => i.id === req.params.id);
    db.institutions = db.institutions.filter((i) => i.id !== req.params.id);
    if (inst) addAudit(admin.id, 'Removed Institution', inst.name, 'Deleted from directory.');
    saveDb();
    broadcastSync('state_updated', { scope: 'institutions' });
    res.json({ ok: true });
  });

  app.post('/api/admin/courses', (req, res) => {
    const admin = requireAdminOrMod(req, res);
    if (!admin) return;
    const { id, title, code, department, description, currentTopic } = req.body ?? {};
    if (!title?.trim()) return res.status(400).json({ error: 'Course title required.' });
    if (id) {
      const existing = db.courses.find((c) => c.id === id);
      if (existing) {
        Object.assign(existing, { title, code, department, description, currentTopic });
        addAudit(admin.id, 'Updated Course', existing.title, existing.code);
        saveDb();
        broadcastSync('state_updated', { scope: 'courses' });
        return res.json({ course: existing });
      }
    }
    const course = {
      id: `course-${Date.now()}`,
      title: String(title).trim(),
      code: String(code || 'LAW 101').trim(),
      department: String(department || 'Academic Law').trim(),
      description: String(description || '').trim(),
      progressPercent: 0,
      currentTopic: String(currentTopic || 'Introduction').trim(),
    };
    db.courses.push(course);
    addAudit(admin.id, 'Created Course', course.title, course.code);
    saveDb();
    broadcastSync('state_updated', { scope: 'courses' });
    res.status(201).json({ course });
  });

  app.post('/api/admin/sources', (req, res) => {
    const admin = requireAdminOrMod(req, res);
    if (!admin) return;
    const { id, courseId, type, title, citation, summary, content, keywords } = req.body ?? {};
    if (!title?.trim() || !courseId) return res.status(400).json({ error: 'Course and title required.' });
    if (id) {
      const existing = db.sources.find((s) => s.id === id);
      if (existing) {
        Object.assign(existing, { courseId, type, title, citation, summary, content, keywords });
        addAudit(admin.id, 'Updated Study Source', existing.title, existing.type);
        saveDb();
        broadcastSync('state_updated', { scope: 'sources' });
        return res.json({ source: existing });
      }
    }
    const source: StudySource = {
      id: `src-${Date.now()}`,
      courseId,
      type: type || 'topic',
      title: String(title).trim(),
      citation: String(citation || 'Study Material').trim(),
      summary: String(summary || '').trim(),
      content: String(content || '').trim(),
      keywords: Array.isArray(keywords)
        ? keywords
        : String(keywords || '')
            .split(',')
            .map((k) => k.trim())
            .filter(Boolean),
    };
    db.sources.push(source);
    addAudit(admin.id, 'Created Study Source', source.title, `${source.type} · ${source.citation}`);
    saveDb();
    broadcastSync('state_updated', { scope: 'sources' });
    res.status(201).json({ source });
  });

  app.delete('/api/admin/sources/:id', (req, res) => {
    const admin = requireAdminOrMod(req, res);
    if (!admin) return;
    const src = db.sources.find((s) => s.id === req.params.id);
    db.sources = db.sources.filter((s) => s.id !== req.params.id);
    if (src) addAudit(admin.id, 'Deleted Study Source', src.title, src.id);
    saveDb();
    broadcastSync('state_updated', { scope: 'sources' });
    res.json({ ok: true });
  });

  app.patch('/api/admin/groups/:id', (req, res) => {
    const admin = requireAdminOrMod(req, res);
    if (!admin) return;
    const grp = db.groups.find((g) => g.id === req.params.id);
    if (!grp) return res.status(404).json({ error: 'Group not found.' });
    Object.assign(grp, req.body ?? {});
    addAudit(admin.id, 'Updated Group', grp.name, grp.visibility);
    saveDb();
    broadcastSync('state_updated', { scope: 'groups' });
    res.json({ group: grp });
  });

  app.patch('/api/admin/events/:id', (req, res) => {
    const admin = requireAdminOrMod(req, res);
    if (!admin) return;
    const ev = db.events.find((e) => e.id === req.params.id);
    if (!ev) return res.status(404).json({ error: 'Event not found.' });
    Object.assign(ev, req.body ?? {});
    addAudit(admin.id, 'Updated Event', ev.title, ev.cancelled ? 'Cancelled' : 'Active');
    saveDb();
    broadcastSync('state_updated', { scope: 'events' });
    res.json({ event: ev });
  });

  app.post('/api/admin/reports/:id/resolve', (req, res) => {
    const admin = requireAdminOrMod(req, res);
    if (!admin) return;
    const rep = db.reports.find((r) => r.id === req.params.id);
    if (!rep) return res.status(404).json({ error: 'Report not found.' });
    const { status = 'resolved', action = 'none', resolutionNote = '' } = req.body ?? {};
    rep.status = status;
    rep.resolutionNote = resolutionNote;
    rep.resolvedBy = admin.id;
    rep.resolvedAt = new Date().toISOString();

    if (action === 'remove_content' && rep.targetType === 'post') {
      const p = db.posts.find((item) => item.id === rep.targetId);
      if (p) p.status = 'removed';
    } else if (action === 'restore_content' && rep.targetType === 'post') {
      const p = db.posts.find((item) => item.id === rep.targetId);
      if (p) p.status = 'published';
    } else if (action === 'suspend_user') {
      const targetUser = db.users.find((u) => u.id === rep.targetId);
      if (targetUser) targetUser.status = 'suspended';
    }

    addAudit(admin.id, 'Resolved Moderation Report', `${rep.targetType}:${rep.targetId}`, `Status=${status}, Action=${action}`);
    saveDb();
    broadcastSync('state_updated', { scope: 'moderation' });
    res.json({ report: rep });
  });

  // --- VITE / STATIC ENTRY POINTS (index.html & admin.html) ---
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'custom',
    });
    app.use(vite.middlewares);

    app.get(['/admin', '/admin.html', '/admin/*'], async (req, res, next) => {
      try {
        const htmlPath = path.resolve(__dirname, 'admin.html');
        let html = fs.readFileSync(htmlPath, 'utf-8');
        html = await vite.transformIndexHtml(req.originalUrl, html);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (e) {
        next(e);
      }
    });

    app.get('*', async (req, res, next) => {
      if (req.originalUrl.startsWith('/api/')) return next();
      try {
        const htmlPath = path.resolve(__dirname, 'index.html');
        let html = fs.readFileSync(htmlPath, 'utf-8');
        html = await vite.transformIndexHtml(req.originalUrl, html);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (e) {
        next(e);
      }
    });
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get(['/admin', '/admin.html', '/admin/*'], (_req, res) => {
      res.sendFile(path.join(distDir, 'admin.html'));
    });
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Fire Counsel running on http://0.0.0.0:${PORT} (Admin Studio at /admin.html)`);
  });
}

startServer();
