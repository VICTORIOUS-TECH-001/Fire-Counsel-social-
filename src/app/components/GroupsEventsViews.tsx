import React, { useState } from 'react';
import { ArrowLeft, Calendar, Check, Lock, MapPin, Plus, Shield, Users, X } from 'lucide-react';
import { useApp } from '../AppContext';
import { PostCard } from './PostCard';

export function GroupsView() {
  const { data, currentUser, selectedGroupId, openGroup, apiFetch, t, pushToast } = useApp();
  const [filter, setFilter] = useState<'all' | 'mine' | 'academic'>('all');
  const [createOpen, setCreateOpen] = useState(false);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Academic Research');
  const [visibility, setVisibility] = useState<'public' | 'private'>('public');

  if (!data || !currentUser) return null;

  const activeGroup = selectedGroupId
    ? data.groups.find((g) => g.id === selectedGroupId) ?? null
    : null;

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const res = await apiFetch<{ group: { id: string } }>('/api/groups', {
      method: 'POST',
      body: JSON.stringify({ name, description, category, visibility }),
    });
    setCreateOpen(false);
    setName('');
    setDescription('');
    openGroup(res.group.id);
    pushToast('Community group created.', 'success');
  };

  if (activeGroup) {
    const isMember = activeGroup.memberIds.includes(currentUser.id);
    const isPending = activeGroup.pendingIds.includes(currentUser.id);
    const groupPosts = data.posts.filter(
      (p) => p.groupId === activeGroup.id && p.status === 'published'
    );

    return (
      <div className="max-w-4xl mx-auto space-y-6">
        <button
          onClick={() => openGroup('')}
          className="px-3.5 py-2 rounded-lg border border-[#272730] bg-[#141418] text-xs font-semibold text-zinc-200 inline-flex items-center gap-2 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>All Communities</span>
        </button>

        <div className="rounded-2xl bg-[#141418] border border-[#272730] p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div className="text-xs font-medium" style={{ color: 'var(--fc-accent)' }}>
                {activeGroup.category} · {activeGroup.visibility === 'private' ? 'Private' : 'Public'} ·{' '}
                {activeGroup.institutionSpan}
              </div>
              <h1 className="font-display text-2xl font-bold text-white">{activeGroup.name}</h1>
              <p className="text-sm text-zinc-300">{activeGroup.description}</p>
              <div className="text-xs text-zinc-400 tabular-nums">
                {activeGroup.memberIds.length} active members
              </div>
            </div>

            {isMember ? (
              <button
                onClick={() => apiFetch(`/api/groups/${activeGroup.id}/leave`, { method: 'POST' })}
                className="px-4 py-2 rounded-xl border border-[#272730] text-xs font-semibold text-zinc-300 hover:text-white shrink-0 cursor-pointer"
              >
                Joined · Leave
              </button>
            ) : isPending ? (
              <span className="px-4 py-2 rounded-xl border border-[#272730] text-xs text-amber-400 shrink-0">
                Request Pending
              </span>
            ) : (
              <button
                onClick={() => apiFetch(`/api/groups/${activeGroup.id}/join`, { method: 'POST' })}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-white shrink-0 cursor-pointer"
                style={{ backgroundColor: 'var(--fc-accent)' }}
              >
                {activeGroup.visibility === 'private' ? 'Request to Join' : 'Join Community'}
              </button>
            )}
          </div>

          <div className="pt-4 border-t border-[#272730] space-y-1.5">
            <div className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5" style={{ color: 'var(--fc-accent)' }} />
              <span>Community Guidelines</span>
            </div>
            <ul className="text-xs text-zinc-400 space-y-1">
              {activeGroup.rules.map((r, i) => (
                <li key={i}>• {r}</li>
              ))}
            </ul>
          </div>
        </div>

        <div className="space-y-4">
          <h2 className="font-display text-base font-semibold text-white">Group Discussions</h2>
          {groupPosts.length === 0 ? (
            <div className="p-6 rounded-2xl bg-[#141418] border border-[#272730] text-sm text-zinc-400">
              No discussions posted in this group yet. Use "Create post" and choose Audience → Specific Group.
            </div>
          ) : (
            groupPosts.map((p) => <PostCard key={p.id} post={p} />)
          )}
        </div>
      </div>
    );
  }

  const filteredGroups = data.groups.filter((g) => {
    if (filter === 'mine') return g.memberIds.includes(currentUser.id);
    if (filter === 'academic') return g.category.toLowerCase().includes('research') || g.category.toLowerCase().includes('university');
    return true;
  });

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
            {t('groups.title')}
          </h1>
          <p className="text-sm text-zinc-400 mt-1">{t('groups.subtitle')}</p>
        </div>
        <button
          onClick={() => setCreateOpen(true)}
          className="self-start sm:self-auto px-4 py-2.5 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
          style={{ backgroundColor: 'var(--fc-accent)' }}
        >
          <Plus className="w-4 h-4" />
          <span>{t('groups.createBtn')}</span>
        </button>
      </div>

      <div className="flex items-center gap-2">
        {(
          [
            { id: 'all', label: 'All Groups' },
            { id: 'mine', label: 'My Groups' },
            { id: 'academic', label: 'Academic & Research' },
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

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredGroups.map((g) => {
          const isMember = g.memberIds.includes(currentUser.id);
          return (
            <div
              key={g.id}
              className="rounded-2xl bg-[#141418] border border-[#272730] p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center text-white"
                    style={{ backgroundColor: `${g.accentTone}26`, border: `1px solid ${g.accentTone}55` }}
                  >
                    <Users className="w-5 h-5" style={{ color: g.accentTone }} />
                  </div>
                  {g.visibility === 'private' && <Lock className="w-4 h-4 text-zinc-500" />}
                </div>
                <button
                  onClick={() => openGroup(g.id)}
                  className="font-display text-base font-bold text-white hover:underline text-left block cursor-pointer"
                >
                  {g.name}
                </button>
                <div className="text-xs text-zinc-400">
                  {g.category} · {g.memberIds.length} members
                </div>
                <p className="text-xs text-zinc-300 line-clamp-2">{g.description}</p>
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-[#272730]">
                <button
                  onClick={() => openGroup(g.id)}
                  className="flex-1 py-2 rounded-lg border border-[#272730] text-xs font-medium text-zinc-200 hover:border-zinc-500 cursor-pointer"
                >
                  Open
                </button>
                <button
                  onClick={() =>
                    apiFetch(
                      isMember ? `/api/groups/${g.id}/leave` : `/api/groups/${g.id}/join`,
                      { method: 'POST' }
                    )
                  }
                  className={`flex-1 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                    isMember ? 'bg-[#1D1D25] text-zinc-300' : 'text-white'
                  }`}
                  style={!isMember ? { backgroundColor: 'var(--fc-accent)' } : undefined}
                >
                  {isMember ? 'Joined' : 'Join'}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {createOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateGroup}
            className="w-full max-w-md rounded-2xl bg-[#141418] border border-[#272730] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-white">Create Community Group</h2>
              <button type="button" onClick={() => setCreateOpen(false)} className="text-zinc-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Group Name</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                placeholder="e.g. African Contract Law Seminar"
                className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Description</label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-sm text-white"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Category</label>
                <input
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Visibility</label>
                <select
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value as 'public' | 'private')}
                  className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-sm text-white"
                >
                  <option value="public">Public</option>
                  <option value="private">Private (approval)</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="px-4 py-2 rounded-lg border border-[#272730] text-xs text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg text-xs font-semibold text-white"
                style={{ backgroundColor: 'var(--fc-accent)' }}
              >
                Create Group
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function EventsView() {
  const { data, currentUser, apiFetch, t, pushToast } = useApp();
  const [createOpen, setCreateOpen] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dateTime, setDateTime] = useState('2026-12-28T14:00');
  const [format, setFormat] = useState<'Online' | 'Physical' | 'Hybrid'>('Online');
  const [venueOrLink, setVenueOrLink] = useState('');

  if (!data || !currentUser) return null;

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await apiFetch('/api/events', {
      method: 'POST',
      body: JSON.stringify({ title, description, dateTime, format, venueOrLink }),
    });
    setCreateOpen(false);
    setTitle('');
    setDescription('');
    setVenueOrLink('');
    pushToast('Event published to directory.', 'success');
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
            {t('events.title')}
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Workshops, moot court competitions, academic colloquia & study sprints
          </p>
        </div>
        <button
          onClick={() => setCreateOpen(true)}
          className="self-start sm:self-auto px-4 py-2.5 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
          style={{ backgroundColor: 'var(--fc-accent)' }}
        >
          <Plus className="w-4 h-4" />
          <span>{t('events.createBtn')}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {data.events.map((ev) => {
          const attending = ev.attendingIds.includes(currentUser.id);
          const interested = ev.interestedIds.includes(currentUser.id);
          return (
            <div
              key={ev.id}
              className="rounded-2xl bg-[#141418] border border-[#272730] p-5 space-y-3 flex flex-col justify-between"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold" style={{ color: 'var(--fc-accent)' }}>
                    {ev.format}
                  </span>
                  <span className="text-zinc-400 tabular-nums">
                    {new Date(ev.dateTime).toLocaleString([], {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </span>
                </div>
                <h2 className="font-display text-lg font-bold text-white">{ev.title}</h2>
                <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">{ev.description}</p>
                <div className="text-xs text-zinc-400 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{ev.venueOrLink}</span>
                </div>
              </div>

              <div className="pt-3 border-t border-[#272730] flex items-center justify-between gap-2">
                <span className="text-xs text-zinc-400 tabular-nums">
                  {ev.attendingIds.length} attending · {ev.interestedIds.length} interested
                </span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() =>
                      apiFetch(`/api/events/${ev.id}/rsvp`, {
                        method: 'POST',
                        body: JSON.stringify({ mode: interested ? 'none' : 'interested' }),
                      })
                    }
                    className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                      interested
                        ? 'border-[var(--fc-accent)] text-white bg-[var(--fc-accent-soft)]'
                        : 'border-[#272730] text-zinc-300'
                    }`}
                  >
                    Interested
                  </button>
                  <button
                    onClick={() =>
                      apiFetch(`/api/events/${ev.id}/rsvp`, {
                        method: 'POST',
                        body: JSON.stringify({ mode: attending ? 'none' : 'attending' }),
                      })
                    }
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                      attending ? 'bg-emerald-600 text-white' : 'text-white'
                    }`}
                    style={!attending ? { backgroundColor: 'var(--fc-accent)' } : undefined}
                  >
                    {attending && <Check className="w-3.5 h-3.5" />}
                    <span>{attending ? 'Attending' : 'Attend'}</span>
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {createOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateEvent}
            className="w-full max-w-md rounded-2xl bg-[#141418] border border-[#272730] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <Calendar className="w-5 h-5" style={{ color: 'var(--fc-accent)' }} />
                <span>Host Academic Event</span>
              </h2>
              <button type="button" onClick={() => setCreateOpen(false)} className="text-zinc-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Event Title</label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Description</label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-sm text-white"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Date & Time</label>
                <input
                  type="datetime-local"
                  value={dateTime}
                  onChange={(e) => setDateTime(e.target.value)}
                  required
                  className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Format</label>
                <select
                  value={format}
                  onChange={(e) => setFormat(e.target.value as typeof format)}
                  className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-xs text-white"
                >
                  <option value="Online">Online</option>
                  <option value="Physical">Physical</option>
                  <option value="Hybrid">Hybrid</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Venue or Meeting Link</label>
              <input
                value={venueOrLink}
                onChange={(e) => setVenueOrLink(e.target.value)}
                placeholder="e.g. Law Faculty Auditorium or https://..."
                className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-sm text-white"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="px-4 py-2 rounded-lg border border-[#272730] text-xs text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg text-xs font-semibold text-white"
                style={{ backgroundColor: 'var(--fc-accent)' }}
              >
                Publish Event
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
