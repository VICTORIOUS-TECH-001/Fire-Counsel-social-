import { useMemo, useState } from 'react';
import { Calendar, FileText, HelpCircle, Image as ImageIcon, ListChecks, TrendingUp } from 'lucide-react';
import { useApp } from '../AppContext';
import { isFollowing, rankFeedPosts, type FeedTab } from '../../shared/logic';
import { Avatar, VerifiedIcon } from './Avatar';
import { PostCard } from './PostCard';

export function CommunityFeedView() {
  const {
    data,
    currentUser,
    setComposerOpen,
    setEditingPost,
    openProfile,
    setRoute,
    apiFetch,
    t,
  } = useApp();

  const [activeTab, setActiveTab] = useState<FeedTab>('For You');
  const [hiddenPostIds, setHiddenPostIds] = useState<string[]>([]);
  const [visibleCount, setVisibleCount] = useState(6);

  const feedPosts = useMemo(() => {
    if (!data || !currentUser) return [];
    const ranked = rankFeedPosts(
      data.posts,
      activeTab,
      currentUser.id,
      data.users,
      data.friendships,
      data.follows,
      data.groups,
      data.blocks,
      data.comments
    );
    return ranked.filter((p) => !hiddenPostIds.includes(p.id));
  }, [data, currentUser, activeTab, hiddenPostIds]);

  const trendingTopics = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of data?.posts ?? []) {
      if (p.status !== 'published' || p.audience !== 'public') continue;
      for (const tag of p.topicTags) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);
  }, [data]);

  const suggestedPeople = useMemo(() => {
    if (!data || !currentUser) return [];
    return data.users
      .filter((u) => u.id !== currentUser.id && u.status === 'active')
      .slice(0, 4);
  }, [data, currentUser]);

  if (!data || !currentUser) return null;

  const tabs: { id: FeedTab; label: string }[] = [
    { id: 'For You', label: t('feed.tabForYou') },
    { id: 'Following', label: t('feed.tabFollowing') },
    { id: 'Friends', label: t('feed.tabFriends') },
    { id: 'Latest', label: t('feed.tabLatest') },
    { id: 'Academic', label: t('feed.tabAcademic') },
    { id: 'Articles', label: t('feed.tabArticles') },
    { id: 'Questions', label: t('feed.tabQuestions') },
  ];

  const handleToggleFollow = async (targetUserId: string) => {
    await apiFetch('/api/social/follow', {
      method: 'POST',
      body: JSON.stringify({ targetUserId }),
    });
  };

  return (
    <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Main Feed Column */}
      <div className="lg:col-span-8 space-y-5">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">{t('feed.title')}</h1>
          <p className="text-sm text-zinc-400 mt-0.5">{t('feed.subtitle')}</p>
        </div>

        {/* Quick Composer Bar */}
        <div className="rounded-2xl bg-[#141418] border border-[#272730] p-4 space-y-3">
          <div className="flex items-center gap-3">
            <Avatar user={currentUser} size="md" />
            <button
              onClick={() => {
                setEditingPost(null);
                setComposerOpen(true);
              }}
              className="flex-1 text-left px-4 py-2.5 rounded-xl bg-[#1B1B22] border border-[#272730] hover:border-zinc-600 text-sm text-zinc-400 transition-colors cursor-pointer"
            >
              {t('feed.composerPrompt')}
            </button>
          </div>
          <div className="flex items-center justify-between pt-2 border-t border-[#272730] text-xs text-zinc-400">
            <div className="flex items-center gap-2 sm:gap-4">
              <button
                onClick={() => {
                  setEditingPost(null);
                  setComposerOpen(true);
                }}
                className="inline-flex items-center gap-1.5 hover:text-white py-1 cursor-pointer"
              >
                <ImageIcon className="w-4 h-4 text-emerald-400" />
                <span>Photo</span>
              </button>
              <button
                onClick={() => {
                  setEditingPost(null);
                  setComposerOpen(true);
                }}
                className="inline-flex items-center gap-1.5 hover:text-white py-1 cursor-pointer"
              >
                <FileText className="w-4 h-4" style={{ color: 'var(--fc-accent)' }} />
                <span>Article</span>
              </button>
              <button
                onClick={() => {
                  setEditingPost(null);
                  setComposerOpen(true);
                }}
                className="inline-flex items-center gap-1.5 hover:text-white py-1 cursor-pointer"
              >
                <HelpCircle className="w-4 h-4 text-sky-400" />
                <span>Question</span>
              </button>
              <button
                onClick={() => {
                  setEditingPost(null);
                  setComposerOpen(true);
                }}
                className="inline-flex items-center gap-1.5 hover:text-white py-1 cursor-pointer"
              >
                <ListChecks className="w-4 h-4 text-amber-400" />
                <span>Poll</span>
              </button>
            </div>
          </div>
        </div>

        {/* Active Scholars Strip */}
        <div className="rounded-2xl bg-[#141418] border border-[#272730] p-4 space-y-3">
          <div className="text-xs font-semibold text-zinc-400">{t('feed.storiesTitle')}</div>
          <div className="flex items-center gap-4 overflow-x-auto pb-1">
            {data.users.map((u) => (
              <button
                key={u.id}
                onClick={() => openProfile(u.id)}
                className="flex flex-col items-center gap-1.5 shrink-0 w-16 cursor-pointer group"
              >
                <div className="p-0.5 rounded-full border-2 border-[var(--fc-accent)]">
                  <Avatar user={u} size="md" />
                </div>
                <span className="text-[11px] text-zinc-300 group-hover:text-white truncate w-full text-center">
                  {u.displayName.replace(/^(Dr\.|Prof\.|Mr\.|Ms\.)\s+/i, '').split(' ')[0]}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Segmented Feed Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {tabs.map((tb) => {
            const active = activeTab === tb.id;
            return (
              <button
                key={tb.id}
                onClick={() => setActiveTab(tb.id)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                  active
                    ? 'text-white border-[var(--fc-accent)] bg-[var(--fc-accent-soft)]'
                    : 'text-zinc-400 border-[#272730] bg-[#141418] hover:text-zinc-200'
                }`}
              >
                {tb.label}
              </button>
            );
          })}
        </div>

        {/* Feed Stream */}
        {feedPosts.length === 0 ? (
          <div className="p-8 rounded-2xl bg-[#141418] border border-[#272730] text-center space-y-2">
            <div className="font-display text-base font-semibold text-white">
              {t('feed.emptyTitle')}
            </div>
            <p className="text-xs text-zinc-400">{t('feed.emptyDesc')}</p>
            <button
              onClick={() => setRoute('explore')}
              className="mt-2 px-4 py-2 rounded-lg text-xs font-semibold text-white cursor-pointer"
              style={{ backgroundColor: 'var(--fc-accent)' }}
            >
              Discover scholars
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {feedPosts.slice(0, visibleCount).map((post) => (
              <PostCard
                key={post.id}
                post={post}
                onHide={(id) => setHiddenPostIds((prev) => [...prev, id])}
              />
            ))}

            {visibleCount < feedPosts.length && (
              <button
                onClick={() => setVisibleCount((c) => c + 5)}
                className="w-full py-3 rounded-xl border border-[#272730] bg-[#141418] text-xs font-semibold text-zinc-300 hover:text-white cursor-pointer"
              >
                Load more posts
              </button>
            )}
          </div>
        )}
      </div>

      {/* Desktop Right Discovery Rail */}
      <aside className="hidden lg:block lg:col-span-4 space-y-5">
        {/* Trending Topics */}
        <div className="rounded-2xl bg-[#141418] border border-[#272730] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-white">
              {t('explore.trendingTitle')}
            </h2>
            <button
              onClick={() => setRoute('explore')}
              className="text-xs hover:underline cursor-pointer"
              style={{ color: 'var(--fc-accent)' }}
            >
              See all
            </button>
          </div>
          <div className="space-y-3">
            {trendingTopics.map(([tag, count]) => (
              <button
                key={tag}
                onClick={() => setRoute('explore')}
                className="w-full flex items-center justify-between text-left hover:bg-[#1A1A21] p-2 -mx-2 rounded-lg transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2.5">
                  <TrendingUp className="w-4 h-4" style={{ color: 'var(--fc-accent)' }} />
                  <span className="text-sm font-medium text-zinc-200">#{tag}</span>
                </div>
                <span className="text-xs text-zinc-500 tabular-nums">
                  {count} {count === 1 ? 'post' : 'posts'}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Suggested People Across Institutions */}
        <div className="rounded-2xl bg-[#141418] border border-[#272730] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-white">Suggested Scholars</h2>
            <button
              onClick={() => setRoute('explore')}
              className="text-xs hover:underline cursor-pointer"
              style={{ color: 'var(--fc-accent)' }}
            >
              Explore
            </button>
          </div>
          <div className="space-y-3">
            {suggestedPeople.map((person) => {
              const following = isFollowing(data.follows, currentUser.id, person.id);
              return (
                <div key={person.id} className="flex items-center justify-between gap-2">
                  <button
                    onClick={() => openProfile(person.id)}
                    className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                  >
                    <Avatar user={person} size="sm" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1 text-xs font-semibold text-white">
                        <span className="truncate">{person.displayName}</span>
                        <VerifiedIcon verified={person.verified} />
                      </div>
                      <div className="text-[11px] text-zinc-400 truncate">
                        {person.institutionName}
                      </div>
                    </div>
                  </button>
                  <button
                    onClick={() => handleToggleFollow(person.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 cursor-pointer ${
                      following
                        ? 'bg-[#1D1D25] border border-[#2D2D38] text-zinc-300'
                        : 'text-white'
                    }`}
                    style={!following ? { backgroundColor: 'var(--fc-accent)' } : undefined}
                  >
                    {following ? t('profile.followingBtn') : t('profile.followBtn')}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Upcoming Events */}
        <div className="rounded-2xl bg-[#141418] border border-[#272730] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-white">{t('events.title')}</h2>
            <button
              onClick={() => setRoute('events')}
              className="text-xs hover:underline cursor-pointer"
              style={{ color: 'var(--fc-accent)' }}
            >
              See all
            </button>
          </div>
          <div className="space-y-3">
            {data.events.slice(0, 3).map((ev) => (
              <button
                key={ev.id}
                onClick={() => setRoute('events')}
                className="w-full flex items-start gap-3 text-left hover:bg-[#1A1A21] p-2 -mx-2 rounded-lg transition-colors cursor-pointer"
              >
                <Calendar className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--fc-accent)' }} />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-white truncate">{ev.title}</div>
                  <div className="text-[11px] text-zinc-400 mt-0.5">
                    {new Date(ev.dateTime).toLocaleDateString()} · {ev.format}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      </aside>
    </div>
  );
}
