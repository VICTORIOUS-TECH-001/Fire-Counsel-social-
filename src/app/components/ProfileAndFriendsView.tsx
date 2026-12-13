import React, { useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  Check,
  Globe,
  MapPin,
  MessageSquare,
  Pencil,
  ShieldAlert,
  UserCheck,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import { useApp } from '../AppContext';
import { areFriends, canViewProfile, isFollowing } from '../../shared/logic';
import { Avatar, VerifiedIcon } from './Avatar';
import { PostCard } from './PostCard';

export function ProfileView() {
  const {
    data,
    currentUser,
    viewedProfileId,
    openProfile,
    openConversation,
    openGroup,
    apiFetch,
    t,
    pushToast,
  } = useApp();

  const [tab, setTab] = useState<'posts' | 'articles' | 'media' | 'about' | 'communities'>('posts');
  const [editOpen, setEditOpen] = useState(false);

  const target = useMemo(() => {
    if (!data) return null;
    return data.users.find((u) => u.id === (viewedProfileId || currentUser?.id)) ?? currentUser;
  }, [data, viewedProfileId, currentUser]);

  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [faculty, setFaculty] = useState('');
  const [academicLevel, setAcademicLevel] = useState('');
  const [professionalRole, setProfessionalRole] = useState('');
  const [skillsText, setSkillsText] = useState('');
  const [interestsText, setInterestsText] = useState('');
  const [website, setWebsite] = useState('');

  if (!data || !currentUser || !target) return null;

  const isSelf = target.id === currentUser.id;
  const visible = canViewProfile(
    currentUser.id,
    target,
    data.friendships,
    data.follows,
    data.blocks
  );

  const following = isFollowing(data.follows, currentUser.id, target.id);
  const friends = areFriends(data.friendships, currentUser.id, target.id);
  const sentPending = data.friendRequests.find(
    (r) => r.fromUserId === currentUser.id && r.toUserId === target.id && r.status === 'pending'
  );
  const receivedPending = data.friendRequests.find(
    (r) => r.fromUserId === target.id && r.toUserId === currentUser.id && r.status === 'pending'
  );

  const followerCount = data.follows.filter((f) => f.followingId === target.id).length;
  const followingCount = data.follows.filter((f) => f.followerId === target.id).length;
  const friendCount = data.friendships.filter(
    (f) => f.userA === target.id || f.userB === target.id
  ).length;

  const userPosts = data.posts.filter(
    (p) => p.authorId === target.id && p.status === 'published'
  );
  const userArticles = userPosts.filter((p) => p.type === 'article');
  const userMedia = userPosts.flatMap((p) => p.mediaUrls);
  const userGroups = data.groups.filter((g) => g.memberIds.includes(target.id));

  const openEdit = () => {
    setDisplayName(target.displayName);
    setBio(target.bio);
    setFaculty(target.faculty);
    setAcademicLevel(target.academicLevel);
    setProfessionalRole(target.professionalRole);
    setSkillsText(target.skills.join(', '));
    setInterestsText(target.researchInterests.join(', '));
    setWebsite(target.website);
    setEditOpen(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch(`/api/users/${target.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        displayName,
        bio,
        faculty,
        academicLevel,
        professionalRole,
        skills: skillsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        researchInterests: interestsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        website,
      }),
    });
    setEditOpen(false);
    pushToast('Profile updated.', 'success');
  };

  const handleMessageClick = async () => {
    const res = await apiFetch<{ conversation: { id: string } }>('/api/conversations', {
      method: 'POST',
      body: JSON.stringify({ recipientId: target.id }),
    });
    openConversation(res.conversation.id);
  };

  if (!visible) {
    return (
      <div className="max-w-2xl mx-auto p-8 rounded-2xl bg-[#141418] border border-[#272730] text-center space-y-3">
        <h1 className="font-display text-xl font-bold text-white">Private Profile</h1>
        <p className="text-sm text-zinc-400">
          This scholar’s profile is restricted by their privacy settings or block controls.
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Cover & Identity Header */}
      <div className="rounded-2xl bg-[#141418] border border-[#272730] overflow-hidden">
        <div className="h-36 sm:h-48 bg-gradient-to-r from-[#1A1A22] to-[#121216] relative">
          {target.coverUrl && (
            <img
              src={target.coverUrl}
              alt={`${target.displayName} cover`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover opacity-80"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#141418] via-transparent to-transparent" />
        </div>

        <div className="px-5 pb-6 -mt-10 relative space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <Avatar user={target} size="xl" showOnline />

            <div className="flex flex-wrap items-center gap-2">
              {isSelf ? (
                <button
                  onClick={openEdit}
                  className="px-4 py-2 rounded-xl border border-[#272730] bg-[#1B1B22] hover:border-[var(--fc-accent)] text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>{t('profile.editBtn')}</span>
                </button>
              ) : (
                <>
                  <button
                    onClick={() =>
                      apiFetch('/api/social/follow', {
                        method: 'POST',
                        body: JSON.stringify({ targetUserId: target.id }),
                      })
                    }
                    className={`px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                      following
                        ? 'border border-[#272730] bg-[#1B1B22] text-zinc-200'
                        : 'text-white'
                    }`}
                    style={!following ? { backgroundColor: 'var(--fc-accent)' } : undefined}
                  >
                    {following ? t('profile.followingBtn') : t('profile.followBtn')}
                  </button>

                  {friends ? (
                    <button
                      onClick={() =>
                        apiFetch('/api/social/unfriend', {
                          method: 'POST',
                          body: JSON.stringify({ targetUserId: target.id }),
                        })
                      }
                      className="px-3.5 py-2 rounded-xl border border-[#272730] bg-[#1B1B22] text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <UserCheck className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Friends</span>
                    </button>
                  ) : receivedPending ? (
                    <button
                      onClick={() =>
                        apiFetch('/api/social/friend-respond', {
                          method: 'POST',
                          body: JSON.stringify({ requestId: receivedPending.id, decision: 'accept' }),
                        })
                      }
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Accept Friend</span>
                    </button>
                  ) : sentPending ? (
                    <button
                      onClick={() =>
                        apiFetch('/api/social/friend-request', {
                          method: 'POST',
                          body: JSON.stringify({ targetUserId: target.id, action: 'cancel' }),
                        })
                      }
                      className="px-3.5 py-2 rounded-xl border border-[#272730] bg-[#1B1B22] text-xs font-semibold text-zinc-300 cursor-pointer"
                    >
                      Cancel Request
                    </button>
                  ) : (
                    <button
                      onClick={() =>
                        apiFetch('/api/social/friend-request', {
                          method: 'POST',
                          body: JSON.stringify({ targetUserId: target.id }),
                        })
                      }
                      className="px-3.5 py-2 rounded-xl border border-[#272730] bg-[#1B1B22] text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>{t('profile.addFriendBtn')}</span>
                    </button>
                  )}

                  <button
                    onClick={handleMessageClick}
                    className="px-3.5 py-2 rounded-xl border border-[#272730] bg-[#1B1B22] text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>{t('profile.messageBtn')}</span>
                  </button>

                  <button
                    onClick={async () => {
                      await apiFetch('/api/social/block', {
                        method: 'POST',
                        body: JSON.stringify({ targetUserId: target.id }),
                      });
                      pushToast(`Blocked ${target.displayName}`, 'info');
                    }}
                    title="Block user"
                    aria-label="Block user"
                    className="p-2 rounded-xl border border-[#272730] text-zinc-400 hover:text-red-400 cursor-pointer"
                  >
                    <ShieldAlert className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <h1 className="font-display text-xl sm:text-2xl font-bold text-white">
                {target.displayName}
              </h1>
              <VerifiedIcon verified={target.verified} />
            </div>
            <div className="text-xs sm:text-sm text-zinc-400">
              @{target.username} · {target.professionalRole}
            </div>
            <p className="text-sm text-zinc-200 max-w-2xl leading-relaxed pt-1">{target.bio}</p>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-400 pt-1">
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5" />
                {target.institutionName} · {target.country}
              </span>
              {target.faculty && (
                <span>
                  {target.faculty} ({target.academicLevel})
                </span>
              )}
              {target.website && (
                <a
                  href={target.website}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 hover:underline"
                  style={{ color: 'var(--fc-accent)' }}
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>Website</span>
                </a>
              )}
            </div>
          </div>

          {/* Stats Strip */}
          <div className="flex items-center gap-6 pt-3 border-t border-[#272730] text-xs sm:text-sm">
            <div className="tabular-nums">
              <span className="font-bold text-white">{followerCount}</span>{' '}
              <span className="text-zinc-400">Followers</span>
            </div>
            <div className="tabular-nums">
              <span className="font-bold text-white">{followingCount}</span>{' '}
              <span className="text-zinc-400">Following</span>
            </div>
            <div className="tabular-nums">
              <span className="font-bold text-white">{friendCount}</span>{' '}
              <span className="text-zinc-400">Friends</span>
            </div>
            <div className="tabular-nums">
              <span className="font-bold text-white">{userPosts.length}</span>{' '}
              <span className="text-zinc-400">Posts</span>
            </div>
          </div>
        </div>
      </div>

      {/* Profile Tabs */}
      <div className="flex items-center gap-1 border-b border-[#272730]">
        {(
          [
            { id: 'posts', label: 'Posts' },
            { id: 'articles', label: 'Articles' },
            { id: 'media', label: 'Media' },
            { id: 'about', label: 'About' },
            { id: 'communities', label: 'Communities' },
          ] as const
        ).map((tb) => (
          <button
            key={tb.id}
            onClick={() => setTab(tb.id)}
            className={`px-4 py-3 text-xs sm:text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
              tab === tb.id
                ? 'text-white border-[var(--fc-accent)]'
                : 'text-zinc-400 border-transparent hover:text-zinc-200'
            }`}
          >
            {tb.label}
          </button>
        ))}
      </div>

      {tab === 'posts' && (
        <div className="space-y-4">
          {userPosts.length === 0 ? (
            <div className="p-6 rounded-2xl bg-[#141418] border border-[#272730] text-sm text-zinc-400">
              No published posts yet.
            </div>
          ) : (
            userPosts.map((p) => <PostCard key={p.id} post={p} />)
          )}
        </div>
      )}

      {tab === 'articles' && (
        <div className="space-y-4">
          {userArticles.length === 0 ? (
            <div className="p-6 rounded-2xl bg-[#141418] border border-[#272730] text-sm text-zinc-400">
              No published articles yet.
            </div>
          ) : (
            userArticles.map((p) => <PostCard key={p.id} post={p} />)
          )}
        </div>
      )}

      {tab === 'media' && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {userMedia.length === 0 ? (
            <div className="col-span-full p-6 rounded-2xl bg-[#141418] border border-[#272730] text-sm text-zinc-400">
              No media shared yet.
            </div>
          ) : (
            userMedia.map((url, idx) => (
              <img
                key={idx}
                src={url}
                alt="Media item"
                className="w-full h-44 object-cover rounded-xl border border-[#272730]"
              />
            ))
          )}
        </div>
      )}

      {tab === 'about' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-5 rounded-2xl bg-[#141418] border border-[#272730] space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <BookOpen className="w-4 h-4" style={{ color: 'var(--fc-accent)' }} />
              <span>Skills & Research Interests</span>
            </div>
            <div className="text-xs text-zinc-400">
              <strong className="text-zinc-200 block mb-1">Skills:</strong>
              {target.skills.join(' · ') || 'Not listed'}
            </div>
            <div className="text-xs text-zinc-400">
              <strong className="text-zinc-200 block mb-1">Research Interests:</strong>
              {target.researchInterests.join(' · ') || 'Not listed'}
            </div>
            <div className="text-xs text-zinc-400">
              <strong className="text-zinc-200 block mb-1">Career Interests:</strong>
              {target.careerInterests.join(' · ') || 'Not listed'}
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-[#141418] border border-[#272730] space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Award className="w-4 h-4" style={{ color: 'var(--fc-accent)' }} />
              <span>Achievements & Verification</span>
            </div>
            <ul className="text-xs text-zinc-300 space-y-1.5">
              {target.achievements.length > 0 ? (
                target.achievements.map((a, i) => <li key={i}>• {a}</li>)
              ) : (
                <li className="text-zinc-500">No achievements added yet.</li>
              )}
            </ul>
            <div className="pt-2 border-t border-[#272730] text-xs text-zinc-400">
              Affiliation status:{' '}
              <span className={target.verified ? 'text-emerald-400 font-medium' : 'text-zinc-300'}>
                {target.verified ? 'Verified Scholar' : 'Self-declared institution (unverified)'}
              </span>
            </div>
          </div>
        </div>
      )}

      {tab === 'communities' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {userGroups.map((g) => (
            <button
              key={g.id}
              onClick={() => openGroup(g.id)}
              className="p-4 rounded-2xl bg-[#141418] border border-[#272730] text-left hover:border-[var(--fc-accent)] cursor-pointer"
            >
              <div className="font-display text-sm font-semibold text-white">{g.name}</div>
              <div className="text-xs text-zinc-400 mt-1">
                {g.category} · {g.memberIds.length} members
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Edit Profile Modal */}
      {editOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveProfile}
            className="w-full max-w-lg rounded-2xl bg-[#141418] border border-[#272730] p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-white">Edit Profile</h2>
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                className="text-zinc-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs text-zinc-400 mb-1">Display Name</label>
              <input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                required
                className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-sm text-white"
              />
            </div>

            <div>
              <label className="block text-xs text-zinc-400 mb-1">Bio</label>
              <textarea
                rows={3}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-sm text-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Faculty / Dept</label>
                <input
                  value={faculty}
                  onChange={(e) => setFaculty(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Academic Level</label>
                <input
                  value={academicLevel}
                  onChange={(e) => setAcademicLevel(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-sm text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Professional Role</label>
                <input
                  value={professionalRole}
                  onChange={(e) => setProfessionalRole(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Portfolio / Website</label>
                <input
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-sm text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-zinc-400 mb-1">Skills (comma separated)</label>
              <input
                value={skillsText}
                onChange={(e) => setSkillsText(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-sm text-white"
              />
            </div>

            <div>
              <label className="block text-xs text-zinc-400 mb-1">
                Research Interests (comma separated)
              </label>
              <input
                value={interestsText}
                onChange={(e) => setInterestsText(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-sm text-white"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                className="px-4 py-2 rounded-lg border border-[#272730] text-xs text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg text-xs font-semibold text-white"
                style={{ backgroundColor: 'var(--fc-accent)' }}
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function FriendsView() {
  const { data, currentUser, openProfile, apiFetch, t, pushToast } = useApp();
  const [subTab, setSubTab] = useState<'friends' | 'requests' | 'followers' | 'following'>('friends');

  if (!data || !currentUser) return null;

  const userMap = new Map(data.users.map((u) => [u.id, u]));

  const receivedRequests = data.friendRequests.filter(
    (r) => r.toUserId === currentUser.id && r.status === 'pending'
  );
  const sentRequests = data.friendRequests.filter(
    (r) => r.fromUserId === currentUser.id && r.status === 'pending'
  );
  const friendUsers = data.friendships
    .filter((f) => f.userA === currentUser.id || f.userB === currentUser.id)
    .map((f) => userMap.get(f.userA === currentUser.id ? f.userB : f.userA))
    .filter((u): u is NonNullable<typeof u> => Boolean(u));

  const followers = data.follows
    .filter((f) => f.followingId === currentUser.id)
    .map((f) => userMap.get(f.followerId))
    .filter((u): u is NonNullable<typeof u> => Boolean(u));

  const following = data.follows
    .filter((f) => f.followerId === currentUser.id)
    .map((f) => userMap.get(f.followingId))
    .filter((u): u is NonNullable<typeof u> => Boolean(u));

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
          {t('friends.title')}
        </h1>
        <p className="text-sm text-zinc-400 mt-1">{t('friends.subtitle')}</p>
      </div>

      <div className="flex items-center gap-2 overflow-x-auto">
        {(
          [
            { id: 'friends', label: `Friends (${friendUsers.length})` },
            { id: 'requests', label: `Requests (${receivedRequests.length})` },
            { id: 'followers', label: `Followers (${followers.length})` },
            { id: 'following', label: `Following (${following.length})` },
          ] as const
        ).map((tb) => (
          <button
            key={tb.id}
            onClick={() => setSubTab(tb.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold border whitespace-nowrap cursor-pointer ${
              subTab === tb.id
                ? 'bg-[var(--fc-accent-soft)] border-[var(--fc-accent)] text-white'
                : 'bg-[#141418] border-[#272730] text-zinc-400'
            }`}
          >
            {tb.label}
          </button>
        ))}
      </div>

      {subTab === 'requests' && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-[#141418] border border-[#272730] p-5 space-y-3">
            <h2 className="font-display text-sm font-semibold text-white">Received Requests</h2>
            {receivedRequests.length === 0 ? (
              <p className="text-xs text-zinc-500">No pending friend requests.</p>
            ) : (
              receivedRequests.map((req) => {
                const sender = userMap.get(req.fromUserId);
                return (
                  <div
                    key={req.id}
                    className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#191920] border border-[#272730]"
                  >
                    <button
                      onClick={() => sender && openProfile(sender.id)}
                      className="flex items-center gap-3 text-left cursor-pointer"
                    >
                      <Avatar user={sender} size="sm" />
                      <div>
                        <div className="text-sm font-semibold text-white">{sender?.displayName}</div>
                        <div className="text-xs text-zinc-400">{sender?.institutionName}</div>
                      </div>
                    </button>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={async () => {
                          await apiFetch('/api/social/friend-respond', {
                            method: 'POST',
                            body: JSON.stringify({ requestId: req.id, decision: 'accept' }),
                          });
                          pushToast(`You and ${sender?.displayName} are now friends`, 'success');
                        }}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white cursor-pointer"
                        style={{ backgroundColor: 'var(--fc-accent)' }}
                      >
                        Accept
                      </button>
                      <button
                        onClick={() =>
                          apiFetch('/api/social/friend-respond', {
                            method: 'POST',
                            body: JSON.stringify({ requestId: req.id, decision: 'reject' }),
                          })
                        }
                        className="px-3 py-1.5 rounded-lg border border-[#272730] text-xs text-zinc-300 cursor-pointer"
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="rounded-2xl bg-[#141418] border border-[#272730] p-5 space-y-3">
            <h2 className="font-display text-sm font-semibold text-white">Sent Requests</h2>
            {sentRequests.length === 0 ? (
              <p className="text-xs text-zinc-500">No outgoing pending requests.</p>
            ) : (
              sentRequests.map((req) => {
                const recipient = userMap.get(req.toUserId);
                return (
                  <div
                    key={req.id}
                    className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#191920] border border-[#272730]"
                  >
                    <div className="flex items-center gap-3">
                      <Avatar user={recipient} size="sm" />
                      <div>
                        <div className="text-sm font-semibold text-white">
                          {recipient?.displayName}
                        </div>
                        <div className="text-xs text-zinc-400">{recipient?.institutionName}</div>
                      </div>
                    </div>
                    <button
                      onClick={() =>
                        apiFetch('/api/social/friend-request', {
                          method: 'POST',
                          body: JSON.stringify({ targetUserId: req.toUserId, action: 'cancel' }),
                        })
                      }
                      className="px-3 py-1.5 rounded-lg border border-[#272730] text-xs text-zinc-300 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {subTab !== 'requests' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {(subTab === 'friends' ? friendUsers : subTab === 'followers' ? followers : following)
            .map((person) => (
              <div
                key={person.id}
                className="p-4 rounded-2xl bg-[#141418] border border-[#272730] flex items-center justify-between gap-3"
              >
                <button
                  onClick={() => openProfile(person.id)}
                  className="flex items-center gap-3 min-w-0 text-left cursor-pointer"
                >
                  <Avatar user={person} size="md" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-sm font-semibold text-white">
                      <span className="truncate">{person.displayName}</span>
                      <VerifiedIcon verified={person.verified} />
                    </div>
                    <div className="text-xs text-zinc-400 truncate">{person.institutionName}</div>
                  </div>
                </button>
                {subTab === 'friends' && (
                  <button
                    onClick={() =>
                      apiFetch('/api/social/unfriend', {
                        method: 'POST',
                        body: JSON.stringify({ targetUserId: person.id }),
                      })
                    }
                    title="Remove friend"
                    className="p-2 rounded-lg border border-[#272730] text-zinc-400 hover:text-red-400 cursor-pointer"
                  >
                    <UserMinus className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
        </div>
      )}
    </div>
  );
}
