import { useState } from 'react';
import { Bell, Bookmark, CheckCheck, Download, Shield, Trash2 } from 'lucide-react';
import { useApp } from '../AppContext';
import { Avatar } from './Avatar';
import { PostCard } from './PostCard';

export function NotificationsView() {
  const { data, openProfile, setRoute, apiFetch, t, pushToast } = useApp();
  const [filter, setFilter] = useState<'all' | 'mentions' | 'requests'>('all');

  if (!data) return null;

  const userMap = new Map(data.users.map((u) => [u.id, u]));

  const filtered = data.notifications.filter((n) => {
    if (filter === 'mentions') return n.type === 'mention' || n.type === 'comment';
    if (filter === 'requests') return n.type === 'friend_request' || n.type === 'friend_accept';
    return true;
  });

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="font-display text-2xl font-bold text-white">{t('notifications.title')}</h1>
        <button
          onClick={async () => {
            await apiFetch('/api/notifications/read-all', { method: 'POST' });
            pushToast('All notifications marked as read.', 'info');
          }}
          className="px-3.5 py-2 rounded-xl border border-[#272730] bg-[#141418] text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <CheckCheck className="w-4 h-4" style={{ color: 'var(--fc-accent)' }} />
          <span>{t('notifications.markAllBtn')}</span>
        </button>
      </div>

      <div className="flex items-center gap-2">
        {(
          [
            { id: 'all', label: 'All' },
            { id: 'mentions', label: 'Mentions & Replies' },
            { id: 'requests', label: 'Requests' },
          ] as const
        ).map((tb) => (
          <button
            key={tb.id}
            onClick={() => setFilter(tb.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
              filter === tb.id
                ? 'bg-[var(--fc-accent-soft)] border-[var(--fc-accent)] text-white'
                : 'bg-[#141418] border-[#272730] text-zinc-400'
            }`}
          >
            {tb.label}
          </button>
        ))}
      </div>

      <div className="divide-y divide-[#272730] rounded-2xl bg-[#141418] border border-[#272730]">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-zinc-400">
            <Bell className="w-6 h-6 mx-auto mb-2 text-zinc-600" />
            You are all caught up.
          </div>
        ) : (
          filtered.map((n) => {
            const actor = n.actorId ? userMap.get(n.actorId) : undefined;
            const pendingReq =
              n.type === 'friend_request' && n.targetId
                ? data.friendRequests.find((r) => r.id === n.targetId && r.status === 'pending')
                : undefined;

            return (
              <div
                key={n.id}
                onClick={() => {
                  if (!n.read) {
                    apiFetch(`/api/notifications/${n.id}/read`, { method: 'POST' }).catch(() => {});
                  }
                }}
                className={`p-4 flex items-center justify-between gap-4 ${
                  !n.read ? 'bg-[#191921]' : ''
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    onClick={() => actor && openProfile(actor.id)}
                    className="shrink-0 cursor-pointer"
                  >
                    <Avatar user={actor} size="sm" />
                  </button>
                  <div className="min-w-0">
                    <p className="text-sm text-zinc-100">{n.summary}</p>
                    <p className="text-xs text-zinc-500 mt-0.5">
                      {new Date(n.createdAt).toLocaleString()}
                    </p>
                  </div>
                </div>

                {pendingReq ? (
                  <button
                    onClick={async (e) => {
                      e.stopPropagation();
                      await apiFetch('/api/social/friend-respond', {
                        method: 'POST',
                        body: JSON.stringify({ requestId: pendingReq.id, decision: 'accept' }),
                      });
                      pushToast('Friend request accepted!', 'success');
                    }}
                    className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white shrink-0 cursor-pointer"
                    style={{ backgroundColor: 'var(--fc-accent)' }}
                  >
                    Accept
                  </button>
                ) : n.type === 'message' ? (
                  <button
                    onClick={() => setRoute('messages')}
                    className="px-3 py-1.5 rounded-lg border border-[#272730] text-xs text-zinc-300 shrink-0 cursor-pointer"
                  >
                    Open Chat
                  </button>
                ) : null}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

export function SavedAndContentView() {
  const { data, currentUser, apiFetch, t, pushToast } = useApp();
  const [tab, setTab] = useState<'bookmarks' | 'drafts' | 'published'>('bookmarks');

  if (!data || !currentUser) return null;

  const bookmarkedPosts = data.bookmarks
    .map((b) => data.posts.find((p) => p.id === b.postId))
    .filter((p): p is NonNullable<typeof p> => Boolean(p));

  const myDrafts = data.posts.filter(
    (p) => p.authorId === currentUser.id && (p.status === 'draft' || p.status === 'archived')
  );
  const myPublished = data.posts.filter(
    (p) => p.authorId === currentUser.id && p.status === 'published'
  );

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <h1 className="font-display text-2xl font-bold text-white">{t('saved.title')}</h1>

      <div className="flex items-center gap-2">
        {(
          [
            { id: 'bookmarks', label: `Bookmarked (${bookmarkedPosts.length})` },
            { id: 'drafts', label: `Drafts & Archived (${myDrafts.length})` },
            { id: 'published', label: `My Published (${myPublished.length})` },
          ] as const
        ).map((tb) => (
          <button
            key={tb.id}
            onClick={() => setTab(tb.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
              tab === tb.id
                ? 'bg-[var(--fc-accent-soft)] border-[var(--fc-accent)] text-white'
                : 'bg-[#141418] border-[#272730] text-zinc-400'
            }`}
          >
            {tb.label}
          </button>
        ))}
      </div>

      {tab === 'bookmarks' && (
        <div className="space-y-4">
          {bookmarkedPosts.length === 0 ? (
            <div className="p-8 rounded-2xl bg-[#141418] border border-[#272730] text-center text-sm text-zinc-400">
              <Bookmark className="w-6 h-6 mx-auto mb-2 text-zinc-600" />
              Save posts or articles from the feed to revisit them here.
            </div>
          ) : (
            bookmarkedPosts.map((p) => <PostCard key={p.id} post={p} />)
          )}
        </div>
      )}

      {tab === 'drafts' && (
        <div className="space-y-3">
          {myDrafts.length === 0 ? (
            <div className="p-6 rounded-2xl bg-[#141418] border border-[#272730] text-sm text-zinc-400">
              No saved drafts or archived items.
            </div>
          ) : (
            myDrafts.map((d) => (
              <div
                key={d.id}
                className="p-4 rounded-2xl bg-[#141418] border border-[#272730] flex items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-white truncate">
                    {d.title || d.body.slice(0, 60)}
                  </div>
                  <div className="text-xs text-zinc-400 capitalize mt-0.5">
                    {d.status} · {d.type}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={async () => {
                      await apiFetch(`/api/posts/${d.id}`, {
                        method: 'PATCH',
                        body: JSON.stringify({ status: 'published' }),
                      });
                      pushToast('Draft published!', 'success');
                    }}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white cursor-pointer"
                    style={{ backgroundColor: 'var(--fc-accent)' }}
                  >
                    Publish
                  </button>
                  <button
                    onClick={() => apiFetch(`/api/posts/${d.id}`, { method: 'DELETE' })}
                    className="p-2 rounded-lg border border-[#272730] text-zinc-400 hover:text-red-400 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'published' && (
        <div className="space-y-4">
          {myPublished.map((p) => (
            <PostCard key={p.id} post={p} />
          ))}
        </div>
      )}
    </div>
  );
}

export function SettingsView() {
  const { data, currentUser, apiFetch, t, pushToast } = useApp();

  if (!data || !currentUser) return null;

  const userMap = new Map(data.users.map((u) => [u.id, u]));
  const blockedUsers = data.blocks
    .filter((b) => b.blockerId === currentUser.id)
    .map((b) => userMap.get(b.blockedId))
    .filter((u): u is NonNullable<typeof u> => Boolean(u));

  const updatePrivacy = async (patch: Partial<typeof currentUser.privacy>) => {
    await apiFetch(`/api/users/${currentUser.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        privacy: { ...currentUser.privacy, ...patch },
      }),
    });
    pushToast('Privacy settings updated.', 'success');
  };

  const handleExportData = async () => {
    const res = await fetch(`/api/export/${currentUser.id}`, {
      headers: { 'x-user-id': currentUser.id },
    });
    const bundle = await res.json();
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fire-counsel-${currentUser.username}-export.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast('Account data downloaded.', 'success');
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-white">{t('settings.title')}</h1>
        <p className="text-sm text-zinc-400 mt-1">{t('settings.subtitle')}</p>
      </div>

      {/* Privacy Controls */}
      <div className="rounded-2xl bg-[#141418] border border-[#272730] p-6 space-y-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <Shield className="w-4 h-4" style={{ color: 'var(--fc-accent)' }} />
          <span>Profile & Messaging Privacy</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-zinc-400 mb-1.5">Profile Visibility</label>
            <select
              value={currentUser.privacy.profileVisibility}
              onChange={(e) =>
                updatePrivacy({
                  profileVisibility: e.target.value as typeof currentUser.privacy.profileVisibility,
                })
              }
              className="w-full px-3 py-2.5 rounded-xl bg-[#1B1B22] border border-[#272730] text-sm text-white"
            >
              <option value="public">Public (Cross-institution discovery)</option>
              <option value="connections">Connections & Followers only</option>
              <option value="private">Private (Hidden from public search)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs text-zinc-400 mb-1.5">Who can message you</label>
            <select
              value={currentUser.privacy.allowMessagesFrom}
              onChange={(e) =>
                updatePrivacy({
                  allowMessagesFrom: e.target.value as typeof currentUser.privacy.allowMessagesFrom,
                })
              }
              className="w-full px-3 py-2.5 rounded-xl bg-[#1B1B22] border border-[#272730] text-sm text-white"
            >
              <option value="everyone">Everyone</option>
              <option value="followers">Followers & Friends</option>
              <option value="friends">Friends only</option>
            </select>
          </div>
        </div>

        <div className="space-y-3 pt-2 border-t border-[#272730]">
          <label className="flex items-center justify-between text-sm text-zinc-200 cursor-pointer">
            <span>Display my institution on public profile</span>
            <input
              type="checkbox"
              checked={currentUser.privacy.showInstitution}
              onChange={(e) => updatePrivacy({ showInstitution: e.target.checked })}
              className="w-4 h-4 accent-orange-500"
            />
          </label>
          <label className="flex items-center justify-between text-sm text-zinc-200 cursor-pointer">
            <span>Show active online indicator</span>
            <input
              type="checkbox"
              checked={currentUser.privacy.showOnlineStatus}
              onChange={(e) => updatePrivacy({ showOnlineStatus: e.target.checked })}
              className="w-4 h-4 accent-orange-500"
            />
          </label>
        </div>
      </div>

      {/* Blocked Users */}
      <div className="rounded-2xl bg-[#141418] border border-[#272730] p-6 space-y-4">
        <h2 className="font-display text-sm font-semibold text-white">Blocked Accounts</h2>
        {blockedUsers.length === 0 ? (
          <p className="text-xs text-zinc-500">You have not blocked any accounts.</p>
        ) : (
          <div className="space-y-2">
            {blockedUsers.map((u) => (
              <div
                key={u.id}
                className="flex items-center justify-between p-3 rounded-xl bg-[#191920] border border-[#272730]"
              >
                <span className="text-sm text-white">
                  {u.displayName} (@{u.username})
                </span>
                <button
                  onClick={() =>
                    apiFetch('/api/social/block', {
                      method: 'POST',
                      body: JSON.stringify({ targetUserId: u.id }),
                    })
                  }
                  className="px-3 py-1.5 rounded-lg border border-[#272730] text-xs text-zinc-200 cursor-pointer"
                >
                  Unblock
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Data Export & Admin Studio Shortcut */}
      <div className="rounded-2xl bg-[#141418] border border-[#272730] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="font-display text-sm font-semibold text-white">
            Export Personal Data & Content
          </div>
          <div className="text-xs text-zinc-400 mt-0.5">
            Download a portable JSON archive of your profile, posts, bookmarks, and exam records.
          </div>
        </div>
        <button
          onClick={handleExportData}
          className="px-4 py-2.5 rounded-xl border border-[#272730] bg-[#1B1B22] hover:border-[var(--fc-accent)] text-xs font-semibold text-white inline-flex items-center gap-2 shrink-0 cursor-pointer"
        >
          <Download className="w-4 h-4" />
          <span>Export JSON</span>
        </button>
      </div>
    </div>
  );
}
