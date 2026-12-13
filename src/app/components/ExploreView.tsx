import React, { useMemo, useState } from 'react';
import { Building2, Calendar, Compass, Plus, Search, TrendingUp, Users } from 'lucide-react';
import { useApp } from '../AppContext';
import { filterPublicSearch, isFollowing } from '../../shared/logic';
import type { InstitutionType } from '../../shared/types';
import { Avatar, VerifiedIcon } from './Avatar';
import { PostCard } from './PostCard';

type ExploreTab = 'trending' | 'people' | 'communities' | 'institutions' | 'events';

export function ExploreView() {
  const {
    data,
    currentUser,
    searchQuery,
    setSearchQuery,
    openProfile,
    openGroup,
    setRoute,
    apiFetch,
    t,
    pushToast,
  } = useApp();

  const [tab, setTab] = useState<ExploreTab>('people');
  const [countryFilter, setCountryFilter] = useState('All');
  const [instTypeFilter, setInstTypeFilter] = useState<string>('All');
  const [suggestOpen, setSuggestOpen] = useState(false);

  const [instName, setInstName] = useState('');
  const [instCountry, setInstCountry] = useState('Nigeria');
  const [instType, setInstType] = useState<InstitutionType>('University');
  const [instWebsite, setInstWebsite] = useState('');

  const results = useMemo(() => {
    if (!data || !currentUser) {
      return { people: [], posts: [], groups: [], institutions: [], events: [] };
    }
    return filterPublicSearch(searchQuery, currentUser.id, {
      users: data.users,
      posts: data.posts,
      groups: data.groups,
      institutions: data.institutions,
      events: data.events,
      friendships: data.friendships,
      follows: data.follows,
      blocks: data.blocks,
    });
  }, [data, currentUser, searchQuery]);

  const countries = useMemo(() => {
    const set = new Set((data?.users ?? []).map((u) => u.country).filter(Boolean));
    return ['All', ...Array.from(set)];
  }, [data]);

  const filteredPeople = useMemo(() => {
    return results.people.filter((u) => {
      if (countryFilter !== 'All' && u.country !== countryFilter) return false;
      if (instTypeFilter !== 'All' && u.institutionType !== instTypeFilter) return false;
      return true;
    });
  }, [results.people, countryFilter, instTypeFilter]);

  if (!data || !currentUser) return null;

  const handleSuggestInstitution = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!instName.trim()) return;
    await apiFetch('/api/institutions', {
      method: 'POST',
      body: JSON.stringify({
        name: instName,
        country: instCountry,
        type: instType,
        website: instWebsite,
      }),
    });
    setSuggestOpen(false);
    setInstName('');
    setInstWebsite('');
    pushToast('Institution suggested for admin review.', 'success');
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
            {t('explore.title')}
          </h1>
          <p className="text-sm text-zinc-400 mt-1">{t('explore.subtitle')}</p>
        </div>
        <button
          onClick={() => setSuggestOpen(true)}
          className="self-start sm:self-auto px-4 py-2 rounded-xl border border-[#272730] bg-[#141418] hover:border-[var(--fc-accent)] text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-4 h-4" style={{ color: 'var(--fc-accent)' }} />
          <span>{t('explore.suggestInstBtn')}</span>
        </button>
      </div>

      {/* Search Bar */}
      <div className="relative">
        <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search people, universities, polytechnics, topics, posts, or groups..."
          className="w-full pl-10 pr-4 py-3 rounded-xl bg-[#141418] border border-[#272730] text-sm text-white focus:border-[var(--fc-accent)] outline-none"
        />
      </div>

      {/* Category Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {(
          [
            { id: 'people', label: 'People', icon: <Users className="w-4 h-4" /> },
            { id: 'trending', label: 'Trending & Posts', icon: <TrendingUp className="w-4 h-4" /> },
            { id: 'institutions', label: 'Institutions', icon: <Building2 className="w-4 h-4" /> },
            { id: 'communities', label: 'Communities', icon: <Compass className="w-4 h-4" /> },
            { id: 'events', label: 'Events', icon: <Calendar className="w-4 h-4" /> },
          ] as { id: ExploreTab; label: string; icon: React.ReactNode }[]
        ).map((item) => (
          <button
            key={item.id}
            onClick={() => setTab(item.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 border cursor-pointer ${
              tab === item.id
                ? 'bg-[var(--fc-accent-soft)] border-[var(--fc-accent)] text-white'
                : 'bg-[#141418] border-[#272730] text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </div>

      {/* PEOPLE DISCOVERY (CROSS-INSTITUTION) */}
      {tab === 'people' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-3">
            <select
              value={countryFilter}
              onChange={(e) => setCountryFilter(e.target.value)}
              aria-label="Filter by country"
              className="px-3 py-2 rounded-xl bg-[#141418] border border-[#272730] text-xs text-white"
            >
              {countries.map((c) => (
                <option key={c} value={c}>
                  Country: {c}
                </option>
              ))}
            </select>

            <select
              value={instTypeFilter}
              onChange={(e) => setInstTypeFilter(e.target.value)}
              aria-label="Filter by institution type"
              className="px-3 py-2 rounded-xl bg-[#141418] border border-[#272730] text-xs text-white"
            >
              <option value="All">All Institution Types</option>
              <option value="University">University</option>
              <option value="Polytechnic">Polytechnic</option>
              <option value="College">College</option>
              <option value="Research Institute">Research Institute</option>
              <option value="Independent">Independent</option>
            </select>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredPeople.length === 0 ? (
              <div className="col-span-2 p-6 rounded-2xl bg-[#141418] border border-[#272730] text-sm text-zinc-400">
                No public scholars match those filters.
              </div>
            ) : (
              filteredPeople.map((person) => {
                const following = isFollowing(data.follows, currentUser.id, person.id);
                const isSelf = person.id === currentUser.id;
                return (
                  <div
                    key={person.id}
                    className="p-4 rounded-2xl bg-[#141418] border border-[#272730] flex items-start justify-between gap-3"
                  >
                    <button
                      onClick={() => openProfile(person.id)}
                      className="flex items-start gap-3 min-w-0 text-left cursor-pointer"
                    >
                      <Avatar user={person} size="md" showOnline />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-sm font-semibold text-white">
                          <span className="truncate">{person.displayName}</span>
                          <VerifiedIcon verified={person.verified} />
                        </div>
                        <div className="text-xs text-zinc-400 truncate">
                          @{person.username} · {person.institutionName}
                        </div>
                        <div className="text-xs text-zinc-500 mt-1 truncate">
                          {person.faculty} · {person.country}
                        </div>
                        <p className="text-xs text-zinc-300 mt-2 line-clamp-2">{person.bio}</p>
                      </div>
                    </button>

                    {!isSelf && (
                      <button
                        onClick={() =>
                          apiFetch('/api/social/follow', {
                            method: 'POST',
                            body: JSON.stringify({ targetUserId: person.id }),
                          })
                        }
                        className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold shrink-0 cursor-pointer ${
                          following
                            ? 'bg-[#1D1D25] border border-[#2D2D38] text-zinc-300'
                            : 'text-white'
                        }`}
                        style={!following ? { backgroundColor: 'var(--fc-accent)' } : undefined}
                      >
                        {following ? t('profile.followingBtn') : t('profile.followBtn')}
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TRENDING & PUBLIC POSTS */}
      {tab === 'trending' && (
        <div className="space-y-4">
          {results.posts.length === 0 ? (
            <div className="p-6 rounded-2xl bg-[#141418] border border-[#272730] text-sm text-zinc-400">
              No public posts match "{searchQuery}".
            </div>
          ) : (
            results.posts.map((post) => <PostCard key={post.id} post={post} />)
          )}
        </div>
      )}

      {/* INSTITUTIONS DIRECTORY */}
      {tab === 'institutions' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {results.institutions.map((inst) => (
              <div
                key={inst.id}
                className="p-4 rounded-2xl bg-[#141418] border border-[#272730] flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-white">
                    <span className="truncate">{inst.name}</span>
                    <VerifiedIcon verified={inst.verified} />
                  </div>
                  <div className="text-xs text-zinc-400 mt-1">
                    {inst.shortName} · {inst.type} · {inst.country}
                  </div>
                </div>
                <button
                  onClick={() => {
                    setSearchQuery(inst.name);
                    setTab('people');
                  }}
                  className="px-3 py-1.5 rounded-lg border border-[#272730] text-xs font-medium text-zinc-200 hover:border-[var(--fc-accent)] shrink-0 cursor-pointer"
                >
                  View scholars
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* COMMUNITIES */}
      {tab === 'communities' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {results.groups.map((grp) => (
            <div
              key={grp.id}
              className="p-4 rounded-2xl bg-[#141418] border border-[#272730] flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="font-display text-sm font-semibold text-white truncate">
                  {grp.name}
                </div>
                <div className="text-xs text-zinc-400 mt-1">
                  {grp.category} · {grp.memberIds.length} members · {grp.institutionSpan}
                </div>
              </div>
              <button
                onClick={() => openGroup(grp.id)}
                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white shrink-0 cursor-pointer"
                style={{ backgroundColor: 'var(--fc-accent)' }}
              >
                Open
              </button>
            </div>
          ))}
        </div>
      )}

      {/* EVENTS */}
      {tab === 'events' && (
        <div className="space-y-3">
          {results.events.map((ev) => (
            <div
              key={ev.id}
              className="p-4 rounded-2xl bg-[#141418] border border-[#272730] flex items-center justify-between gap-3"
            >
              <div>
                <div className="font-display text-sm font-semibold text-white">{ev.title}</div>
                <div className="text-xs text-zinc-400 mt-1">
                  {new Date(ev.dateTime).toLocaleString()} · {ev.format} · {ev.venueOrLink}
                </div>
              </div>
              <button
                onClick={() => setRoute('events')}
                className="px-3.5 py-1.5 rounded-lg border border-[#272730] text-xs font-semibold text-white cursor-pointer"
              >
                Details
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Suggest Institution Modal */}
      {suggestOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={handleSuggestInstitution}
            className="w-full max-w-md rounded-2xl bg-[#141418] border border-[#272730] p-5 space-y-4"
          >
            <h2 className="font-display text-lg font-bold text-white">Suggest an Institution</h2>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Institution Name</label>
              <input
                value={instName}
                onChange={(e) => setInstName(e.target.value)}
                required
                placeholder="e.g. Lagos State University"
                className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-sm text-white"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Country</label>
                <input
                  value={instCountry}
                  onChange={(e) => setInstCountry(e.target.value)}
                  required
                  className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Type</label>
                <select
                  value={instType}
                  onChange={(e) => setInstType(e.target.value as InstitutionType)}
                  className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-sm text-white"
                >
                  <option value="University">University</option>
                  <option value="Polytechnic">Polytechnic</option>
                  <option value="College">College</option>
                  <option value="Research Institute">Research Institute</option>
                  <option value="Independent">Independent</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Website (optional)</label>
              <input
                value={instWebsite}
                onChange={(e) => setInstWebsite(e.target.value)}
                placeholder="https://..."
                className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-sm text-white"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSuggestOpen(false)}
                className="px-4 py-2 rounded-lg border border-[#272730] text-xs text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg text-xs font-semibold text-white"
                style={{ backgroundColor: 'var(--fc-accent)' }}
              >
                Submit for Review
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
