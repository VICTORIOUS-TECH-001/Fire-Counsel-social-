import React, { useMemo, useState } from 'react';
import {
  Bell,
  Bookmark,
  BookOpen,
  Calendar,
  Compass,
  FileCheck2,
  Flame,
  Home,
  LayoutGrid,
  Menu,
  MessageSquare,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  User,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { ActiveRoute, useApp } from '../AppContext';
import { Avatar, VerifiedIcon } from './Avatar';

const EMBLEM_URL = '/src/assets/images/fire_counsel_emblem_1797191201405.jpg';

export function LayoutShell({ children }: { children: React.ReactNode }) {
  const {
    data,
    currentUser,
    route,
    setRoute,
    openProfile,
    setComposerOpen,
    setEditingPost,
    searchQuery,
    setSearchQuery,
    switchUser,
    apiFetch,
    t,
    toasts,
    pushToast,
  } = useApp();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [registerOpen, setRegisterOpen] = useState(false);

  // Registration form state
  const [regName, setRegName] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regInstId, setRegInstId] = useState('inst-unilag');
  const [regCustomInst, setRegCustomInst] = useState('');
  const [regCountry, setRegCountry] = useState('Nigeria');
  const [regType, setRegType] = useState<'University' | 'Polytechnic' | 'College' | 'Research Institute' | 'Independent'>('University');
  const [regFaculty, setRegFaculty] = useState('');
  const [regLevel, setRegLevel] = useState('');
  const [regRole, setRegRole] = useState('');
  const [regSubmitting, setRegSubmitting] = useState(false);

  const unreadNotifications = useMemo(
    () => (data?.notifications ?? []).filter((n) => !n.read).length,
    [data]
  );

  const unreadMessages = useMemo(() => {
    if (!data || !currentUser) return 0;
    return data.messages.filter(
      (m) => m.senderId !== currentUser.id && !m.readBy.includes(currentUser.id)
    ).length;
  }, [data, currentUser]);

  const features = data?.siteConfig.features;
  const brandName = t('brand.name', data?.siteConfig.theme.brandName || 'Fire Counsel');

  const navItems: { id: ActiveRoute; label: string; icon: React.ReactNode; badge?: number; visible?: boolean }[] = [
    { id: 'workspace', label: t('nav.workspace'), icon: <LayoutGrid className="w-[18px] h-[18px]" />, visible: true },
    { id: 'community', label: t('nav.community'), icon: <Home className="w-[18px] h-[18px]" />, visible: features?.enableCommunity !== false },
    { id: 'exams', label: t('nav.exams'), icon: <FileCheck2 className="w-[18px] h-[18px]" />, visible: features?.enableExams !== false },
    { id: 'library', label: t('nav.library'), icon: <BookOpen className="w-[18px] h-[18px]" />, visible: true },
    { id: 'explore', label: t('nav.explore'), icon: <Compass className="w-[18px] h-[18px]" />, visible: features?.enableCommunity !== false },
    { id: 'friends', label: t('nav.friends'), icon: <UserPlus className="w-[18px] h-[18px]" />, visible: features?.enableCommunity !== false },
    { id: 'messages', label: t('nav.messages'), icon: <MessageSquare className="w-[18px] h-[18px]" />, badge: unreadMessages, visible: features?.enableMessaging !== false },
    { id: 'notifications', label: t('nav.notifications'), icon: <Bell className="w-[18px] h-[18px]" />, badge: unreadNotifications, visible: true },
    { id: 'groups', label: t('nav.groups'), icon: <Users className="w-[18px] h-[18px]" />, visible: features?.enableCommunity !== false },
    { id: 'events', label: t('nav.events'), icon: <Calendar className="w-[18px] h-[18px]" />, visible: features?.enableCommunity !== false },
    { id: 'saved', label: t('nav.saved'), icon: <Bookmark className="w-[18px] h-[18px]" />, visible: true },
    { id: 'settings', label: t('nav.settings'), icon: <Settings className="w-[18px] h-[18px]" />, visible: true },
  ];

  const handleNavClick = (id: ActiveRoute) => {
    if (id === 'profile' && currentUser) {
      openProfile(currentUser.id);
    } else {
      setRoute(id);
    }
    setMobileMenuOpen(false);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setRoute('explore');
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!regName.trim() || !regUsername.trim()) {
      pushToast('Please enter your display name and username.', 'error');
      return;
    }
    setRegSubmitting(true);
    try {
      const res = await apiFetch<{ user: { id: string } }>('/api/users/register', {
        method: 'POST',
        body: JSON.stringify({
          displayName: regName,
          username: regUsername,
          institutionId: regInstId === 'custom' ? '' : regInstId,
          customInstitutionName: regInstId === 'custom' ? regCustomInst : '',
          institutionType: regType,
          country: regCountry,
          faculty: regFaculty,
          academicLevel: regLevel,
          professionalRole: regRole,
        }),
      });
      switchUser(res.user.id);
      setRegisterOpen(false);
      setAccountModalOpen(false);
      pushToast('Welcome to Fire Counsel!', 'success');
      setRegName('');
      setRegUsername('');
    } finally {
      setRegSubmitting(false);
    }
  };

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{ backgroundColor: 'var(--fc-bg)', color: 'var(--fc-text)' }}
    >
      {/* Optional Admin-Controlled Announcement Banner */}
      {features?.showAnnouncementBanner && data?.siteConfig.theme.announcementText && (
        <div className="border-b border-[#272730] bg-[#141418] px-4 py-2 text-xs text-zinc-200 flex items-center justify-center gap-4">
          <span className="truncate">{data.siteConfig.theme.announcementText}</span>
          {data.siteConfig.theme.announcementCtaLabel && (
            <button
              onClick={() => setRoute('events')}
              className="font-semibold whitespace-nowrap shrink-0 hover:underline"
              style={{ color: 'var(--fc-accent)' }}
            >
              {data.siteConfig.theme.announcementCtaLabel}
            </button>
          )}
        </div>
      )}

      {/* Desktop Top Bar (Strictly 3 zones: Brand wordmark — Concise nav links — Primary Action) */}
      <header className="hidden md:flex items-center justify-between gap-8 px-6 h-16 border-b border-[#272730] bg-[#0E0E12]/95 backdrop-blur-md sticky top-0 z-30">
        {/* Zone 1: Single-line Brand Title */}
        <button
          onClick={() => setRoute('workspace')}
          className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 cursor-pointer"
        >
          <img
            src={EMBLEM_URL}
            alt="Fire Counsel mark"
            className="w-8 h-8 rounded-lg object-cover border border-[#2A2A35]"
          />
          <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0">
            {brandName}
          </span>
        </button>

        {/* Zone 2: Concise single-line navigation links */}
        <nav aria-label="Primary navigation" className="flex items-center gap-6 text-sm font-medium">
          {(
            [
              { id: 'workspace', label: t('nav.workspace') },
              { id: 'community', label: t('nav.community') },
              { id: 'exams', label: t('nav.exams') },
              { id: 'library', label: t('nav.library') },
              { id: 'explore', label: t('nav.explore') },
            ] as { id: ActiveRoute; label: string }[]
          ).map((item) => {
            const active = route === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setRoute(item.id)}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                  active
                    ? 'text-white border-[var(--fc-accent)]'
                    : 'text-zinc-400 border-transparent hover:text-zinc-100'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 Primary Action CTA */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            onClick={() => {
              setEditingPost(null);
              setComposerOpen(true);
            }}
            className="px-4 py-2 rounded-lg text-sm font-semibold text-white flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            style={{ backgroundColor: 'var(--fc-accent)' }}
          >
            <Plus className="w-4 h-4" />
            <span>{t('header.createCta')}</span>
          </button>
        </div>
      </header>

      {/* Mobile Compact Sticky Top Bar (52px) */}
      <header className="md:hidden sticky top-0 z-30 h-[52px] px-4 flex items-center justify-between border-b border-[#272730] bg-[#0E0E12]/95 backdrop-blur-md">
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open menu"
            className="min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center text-zinc-300"
          >
            <Menu className="w-5 h-5" />
          </button>
          <button
            onClick={() => setRoute('workspace')}
            className="flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <img src={EMBLEM_URL} alt="Fire Counsel" className="w-6 h-6 rounded-md object-cover" />
            <span className="font-display font-bold text-base text-white">{brandName}</span>
          </button>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => setRoute('explore')}
            aria-label="Search"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-zinc-300"
          >
            <Search className="w-5 h-5" />
          </button>
          <button
            onClick={() => setRoute('notifications')}
            aria-label="Notifications"
            className="relative min-h-[44px] min-w-[44px] flex items-center justify-center text-zinc-300"
          >
            <Bell className="w-5 h-5" />
            {unreadNotifications > 0 && (
              <span
                className="absolute top-2 right-2 min-w-[16px] h-4 px-1 rounded-full text-[10px] font-bold text-white flex items-center justify-center tabular-nums"
                style={{ backgroundColor: 'var(--fc-accent)' }}
              >
                {unreadNotifications}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* Main Responsive Workspace Grid */}
      <div className="flex-1 w-full max-w-[1440px] mx-auto flex">
        {/* Desktop Left Navigation Rail (240px) */}
        <aside className="hidden md:flex flex-col w-[240px] shrink-0 border-r border-[#272730] px-3 py-5 gap-5 sticky top-16 h-[calc(100vh-4rem)] overflow-y-auto">
          <form onSubmit={handleSearchSubmit} className="relative">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('header.searchPlaceholder')}
              aria-label="Search Fire Counsel"
              className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#16161C] border border-[#272730] text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-[var(--fc-accent)] outline-none"
            />
          </form>

          <nav className="flex flex-col gap-1" aria-label="Workspace sections">
            {navItems
              .filter((n) => n.visible !== false)
              .map((item) => {
                const active = route === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => handleNavClick(item.id)}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-[var(--fc-accent-soft)] text-white'
                        : 'text-zinc-400 hover:text-zinc-100 hover:bg-[#191920]'
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <span style={active ? { color: 'var(--fc-accent)' } : undefined}>
                        {item.icon}
                      </span>
                      <span className="truncate">{item.label}</span>
                    </span>
                    {typeof item.badge === 'number' && item.badge > 0 && (
                      <span
                        className="px-1.5 py-0.5 rounded-md text-[11px] font-semibold text-white tabular-nums"
                        style={{ backgroundColor: 'var(--fc-accent)' }}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
          </nav>

          {/* Active User Profile & Switcher at Bottom of Left Rail */}
          <div className="mt-auto pt-4 border-t border-[#272730] space-y-2">
            {currentUser && (
              <div className="flex items-center gap-2.5 p-2 rounded-xl bg-[#141418] border border-[#272730]">
                <button
                  onClick={() => openProfile(currentUser.id)}
                  className="flex items-center gap-2.5 flex-1 min-w-0 text-left cursor-pointer"
                >
                  <Avatar user={currentUser} size="sm" showOnline />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1 text-xs font-semibold text-white truncate">
                      <span className="truncate">{currentUser.displayName}</span>
                      <VerifiedIcon verified={currentUser.verified} />
                    </div>
                    <p className="text-[11px] text-zinc-400 truncate">
                      {currentUser.institutionName}
                    </p>
                  </div>
                </button>
                <button
                  onClick={() => setAccountModalOpen(true)}
                  title="Switch or register account"
                  aria-label="Switch or register account"
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-[#23232C] cursor-pointer"
                >
                  <Users className="w-4 h-4" />
                </button>
              </div>
            )}

            <div className="flex items-center justify-between px-2 pt-1 text-xs text-zinc-500">
              <span>{t('brand.tagline')}</span>
              <a
                href="/admin.html"
                className="inline-flex items-center gap-1 font-medium text-zinc-400 hover:text-white transition-colors whitespace-nowrap"
              >
                <ShieldCheck className="w-3.5 h-3.5" style={{ color: 'var(--fc-accent)' }} />
                <span>{t('footer.adminLink')}</span>
              </a>
            </div>
          </div>
        </aside>

        {/* Main Viewport */}
        <main className="flex-1 min-w-0 px-4 py-5 md:px-8 md:py-7 pb-24 md:pb-10">
          {(route === 'workspace' || route === 'community') && (
            <div className="md:hidden mb-4 grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#141418] border border-[#272730]">
              <button
                onClick={() => setRoute('workspace')}
                className={`py-2 rounded-lg text-xs font-semibold transition-colors ${
                  route === 'workspace' ? 'bg-[#252530] text-white' : 'text-zinc-400'
                }`}
              >
                {t('nav.workspace')}
              </button>
              <button
                onClick={() => setRoute('community')}
                className={`py-2 rounded-lg text-xs font-semibold transition-colors ${
                  route === 'community' ? 'bg-[#252530] text-white' : 'text-zinc-400'
                }`}
              >
                {t('nav.community')}
              </button>
            </div>
          )}
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar (64px height — 5 primary destinations per spec) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-[#0E0E12]/95 backdrop-blur-md border-t border-[#272730] grid grid-cols-5 items-center px-1"
      >
        <button
          onClick={() => setRoute('community')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 ${
            route === 'community' || route === 'workspace' ? 'text-white' : 'text-zinc-500'
          }`}
        >
          <Home
            className="w-5 h-5"
            style={route === 'community' || route === 'workspace' ? { color: 'var(--fc-accent)' } : undefined}
          />
          <span className="text-[10px] font-medium">Home</span>
        </button>

        <button
          onClick={() => setRoute('explore')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 ${
            route === 'explore' ? 'text-white' : 'text-zinc-500'
          }`}
        >
          <Compass
            className="w-5 h-5"
            style={route === 'explore' ? { color: 'var(--fc-accent)' } : undefined}
          />
          <span className="text-[10px] font-medium">{t('nav.explore')}</span>
        </button>

        <button
          onClick={() => {
            setEditingPost(null);
            setComposerOpen(true);
          }}
          aria-label="Create post"
          className="min-h-[44px] flex items-center justify-center"
        >
          <span
            className="w-11 h-11 rounded-full flex items-center justify-center text-white shadow-lg"
            style={{ backgroundColor: 'var(--fc-accent)' }}
          >
            <Plus className="w-5 h-5" />
          </span>
        </button>

        <button
          onClick={() => setRoute('messages')}
          className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 ${
            route === 'messages' ? 'text-white' : 'text-zinc-500'
          }`}
        >
          <MessageSquare
            className="w-5 h-5"
            style={route === 'messages' ? { color: 'var(--fc-accent)' } : undefined}
          />
          <span className="text-[10px] font-medium">{t('nav.messages')}</span>
          {unreadMessages > 0 && (
            <span
              className="absolute top-1.5 right-4 w-2 h-2 rounded-full"
              style={{ backgroundColor: 'var(--fc-accent)' }}
            />
          )}
        </button>

        <button
          onClick={() => currentUser && openProfile(currentUser.id)}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 ${
            route === 'profile' ? 'text-white' : 'text-zinc-500'
          }`}
        >
          <User
            className="w-5 h-5"
            style={route === 'profile' ? { color: 'var(--fc-accent)' } : undefined}
          />
          <span className="text-[10px] font-medium">{t('nav.profile')}</span>
        </button>
      </nav>

      {/* Mobile Slide-Over Drawer for Workspace, Exams, Library, Groups, Events, Settings & Admin Studio */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] bg-[#121216] border-r border-[#272730] h-full flex flex-col p-4 overflow-y-auto z-10">
            <div className="flex items-center justify-between pb-4 border-b border-[#272730]">
              <div className="flex items-center gap-2.5">
                <Flame className="w-5 h-5" style={{ color: 'var(--fc-accent)' }} />
                <span className="font-display font-bold text-white">{brandName}</span>
              </div>
              <button
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close menu"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-zinc-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="py-3 flex flex-col gap-1">
              {navItems
                .filter((n) => n.visible !== false)
                .map((item) => (
                  <button
                    key={item.id}
                    onClick={() => handleNavClick(item.id)}
                    className={`w-full flex items-center justify-between px-3 py-3 rounded-lg text-sm font-medium ${
                      route === item.id
                        ? 'bg-[var(--fc-accent-soft)] text-white'
                        : 'text-zinc-300'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      {item.icon}
                      <span>{item.label}</span>
                    </span>
                    {typeof item.badge === 'number' && item.badge > 0 && (
                      <span
                        className="px-2 py-0.5 rounded text-xs font-bold text-white tabular-nums"
                        style={{ backgroundColor: 'var(--fc-accent)' }}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                ))}
            </div>

            <div className="mt-auto pt-4 border-t border-[#272730] space-y-2">
              {import.meta.env.DEV && (
                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setAccountModalOpen(true);
                  }}
                  className="w-full px-3 py-2.5 rounded-lg bg-[#1B1B22] border border-[#272730] text-sm font-medium text-zinc-200 flex items-center gap-2"
                >
                  <Users className="w-4 h-4" />
                  <span>Switch / Register Account</span>
                </button>
              )}
              <a
                href="/admin.html"
                className="w-full px-3 py-2.5 rounded-lg border border-[#272730] text-sm font-medium text-zinc-300 flex items-center gap-2"
              >
                <ShieldCheck className="w-4 h-4" style={{ color: 'var(--fc-accent)' }} />
                <span>{t('footer.adminLink')}</span>
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Account Switcher & Cross-Institution Registration Modal */}
      {import.meta.env.DEV && accountModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-label="Account Switcher and Registration"
            className="w-full max-w-lg rounded-2xl bg-[#141418] border border-[#272730] p-6 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-4 border-b border-[#272730]">
              <div>
                <h2 className="font-display text-lg font-bold text-white">
                  {registerOpen ? 'Register Scholar Account' : 'Switch Active Account'}
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Test cross-institution discovery, messaging & privacy across universities
                </p>
              </div>
              <button
                onClick={() => {
                  setAccountModalOpen(false);
                  setRegisterOpen(false);
                }}
                aria-label="Close account modal"
                className="p-2 rounded-lg text-zinc-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {!registerOpen ? (
              <div className="pt-4 space-y-3">
                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {(data?.users ?? []).map((u) => {
                    const isCurrent = u.id === currentUser?.id;
                    return (
                      <button
                        key={u.id}
                        onClick={() => {
                          switchUser(u.id);
                          setAccountModalOpen(false);
                          pushToast(`Signed in as ${u.displayName}`, 'success');
                        }}
                        className={`w-full flex items-center justify-between p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                          isCurrent
                            ? 'bg-[var(--fc-accent-soft)] border-[var(--fc-accent)]'
                            : 'bg-[#191920] border-[#272730] hover:border-zinc-600'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Avatar user={u} size="sm" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 text-sm font-semibold text-white">
                              <span className="truncate">{u.displayName}</span>
                              <VerifiedIcon verified={u.verified} />
                            </div>
                            <div className="text-xs text-zinc-400 truncate">
                              @{u.username} · {u.institutionName}
                            </div>
                          </div>
                        </div>
                        <span className="text-xs font-medium text-zinc-400 shrink-0">
                          {isCurrent ? 'Active' : 'Switch'}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {features?.enableRegistration !== false && (
                  <button
                    onClick={() => setRegisterOpen(true)}
                    className="w-full py-2.5 rounded-xl text-sm font-semibold text-white cursor-pointer"
                    style={{ backgroundColor: 'var(--fc-accent)' }}
                  >
                    + Register new cross-institution account
                  </button>
                )}
              </div>
            ) : (
              <form onSubmit={handleRegister} className="pt-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Full / Display Name</label>
                    <input
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      placeholder="e.g. Tunde Bakare"
                      className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-sm text-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Username</label>
                    <input
                      value={regUsername}
                      onChange={(e) => setRegUsername(e.target.value)}
                      placeholder="e.g. tundebakare"
                      className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-sm text-white"
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Institution</label>
                    <select
                      value={regInstId}
                      onChange={(e) => setRegInstId(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-sm text-white"
                    >
                      {(data?.institutions ?? []).map((inst) => (
                        <option key={inst.id} value={inst.id}>
                          {inst.name} ({inst.country})
                        </option>
                      ))}
                      <option value="custom">Other — suggest institution</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Institution Type</label>
                    <select
                      value={regType}
                      onChange={(e) => setRegType(e.target.value as typeof regType)}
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

                {regInstId === 'custom' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-zinc-400 mb-1">Institution Name</label>
                      <input
                        value={regCustomInst}
                        onChange={(e) => setRegCustomInst(e.target.value)}
                        placeholder="Enter institution name"
                        className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-sm text-white"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-400 mb-1">Country</label>
                      <input
                        value={regCountry}
                        onChange={(e) => setRegCountry(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-sm text-white"
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Faculty / Dept</label>
                    <input
                      value={regFaculty}
                      onChange={(e) => setRegFaculty(e.target.value)}
                      placeholder="e.g. Law / Computing"
                      className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Level</label>
                    <input
                      value={regLevel}
                      onChange={(e) => setRegLevel(e.target.value)}
                      placeholder="e.g. 200 Level"
                      className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Role</label>
                    <input
                      value={regRole}
                      onChange={(e) => setRegRole(e.target.value)}
                      placeholder="Student / Researcher"
                      className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-sm text-white"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setRegisterOpen(false)}
                    className="px-4 py-2 rounded-lg border border-[#272730] text-sm text-zinc-300"
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    disabled={regSubmitting}
                    className="px-4 py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-50"
                    style={{ backgroundColor: 'var(--fc-accent)' }}
                  >
                    {regSubmitting ? 'Creating...' : 'Create Account'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Toast Stack */}
      <div className="fixed bottom-20 md:bottom-6 right-4 z-50 flex flex-col gap-2 max-w-sm pointer-events-none">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role="status"
            className={`px-4 py-3 rounded-xl border text-sm font-medium shadow-xl pointer-events-auto ${
              toast.tone === 'error'
                ? 'bg-[#221316] border-red-800/60 text-red-100'
                : toast.tone === 'success'
                  ? 'bg-[#121F18] border-emerald-800/60 text-emerald-100'
                  : 'bg-[#1B1B22] border-[#2D2D38] text-zinc-100'
            }`}
          >
            {toast.text}
          </div>
        ))}
      </div>
    </div>
  );
}
