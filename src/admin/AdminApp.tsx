import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  BadgeCheck,
  BookOpen,
  Building2,
  Calendar,
  Check,
  FileText,
  Flag,
  LayoutDashboard,
  Palette,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  Type,
  Users,
} from 'lucide-react';
import { TEXT_DEFINITIONS, type TextKeyMeta } from '../shared/defaultTexts';
import type {
  AppDatabase,
  InstitutionType,
  Post,
  StudySourceType,
  UserProfile,
} from '../shared/types';

type AdminSection =
  | 'overview'
  | 'texts'
  | 'theme'
  | 'users'
  | 'institutions'
  | 'posts'
  | 'courses'
  | 'groups'
  | 'moderation';

const EMBLEM_URL = '/src/assets/images/fire_counsel_emblem_1797191201405.jpg';

const ACCENT_PRESETS = [
  { label: 'Fire Orange', hex: '#F97316', hover: '#EA580C' },
  { label: 'Amber Gold', hex: '#D97706', hover: '#B45309' },
  { label: 'Crimson Signal', hex: '#DC2626', hover: '#B91C1C' },
  { label: 'Emerald Law', hex: '#10B981', hover: '#059669' },
  { label: 'Cobalt Slate', hex: '#3B82F6', hover: '#2563EB' },
];

export default function AdminApp() {
  const [db, setDb] = useState<AppDatabase | null>(null);
  const [loading, setLoading] = useState(true);
  const [section, setSection] = useState<AdminSection>('texts');
  const [toast, setToast] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Editable draft of SiteConfig (Texts, Theme, Features)
  const [draftTexts, setDraftTexts] = useState<Record<string, string>>({});
  const [textSearch, setTextSearch] = useState('');
  const [textCategory, setTextCategory] = useState<string>('All');
  const [brandName, setBrandName] = useState('Fire Counsel');
  const [accentColor, setAccentColor] = useState('#F97316');
  const [accentHover, setAccentHover] = useState('#EA580C');
  const [surfaceTint, setSurfaceTint] = useState<'obsidian' | 'graphite' | 'midnight'>('obsidian');
  const [announcementText, setAnnouncementText] = useState('');
  const [announcementCta, setAnnouncementCta] = useState('');
  const [features, setFeatures] = useState({
    enableExams: true,
    enableCommunity: true,
    enableMessaging: true,
    enableRegistration: true,
    showAnnouncementBanner: false,
  });

  // Sub-editor states
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [editingPost, setEditingPost] = useState<Post | null>(null);
  const [newInst, setNewInst] = useState({
    name: '',
    shortName: '',
    country: 'Nigeria',
    type: 'University' as InstitutionType,
    website: '',
  });
  const [newCourse, setNewCourse] = useState({
    title: '',
    code: '',
    department: '',
    currentTopic: '',
    description: '',
  });
  const [newSource, setNewSource] = useState({
    courseId: 'course-contract',
    type: 'topic' as StudySourceType,
    title: '',
    citation: '',
    summary: '',
    content: '',
    keywords: '',
  });

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  };

  const broadcastToApp = () => {
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel('fire-counsel-sync');
      bc.postMessage({ updatedAt: Date.now() });
      bc.close();
    }
  };

  const loadState = useCallback(async () => {
    const res = await fetch('/api/admin/state', {
      headers: { 'x-admin-studio': 'true' },
    });
    if (!res.ok) throw new Error('Failed to load Admin Studio data');
    const data = (await res.json()) as AppDatabase;
    setDb(data);
    setDraftTexts(data.siteConfig.texts);
    setBrandName(data.siteConfig.theme.brandName);
    setAccentColor(data.siteConfig.theme.accentColor);
    setAccentHover(data.siteConfig.theme.accentHoverColor);
    setSurfaceTint(data.siteConfig.theme.surfaceTint);
    setAnnouncementText(data.siteConfig.theme.announcementText);
    setAnnouncementCta(data.siteConfig.theme.announcementCtaLabel);
    setFeatures(data.siteConfig.features);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadState().catch(() => setLoading(false));
  }, [loadState]);

  const adminFetch = async (url: string, options: RequestInit = {}) => {
    const res = await fetch(url, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        'x-admin-studio': 'true',
        ...(options.headers || {}),
      },
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      notify((err as { error?: string }).error || 'Action failed');
      throw new Error('Request failed');
    }
    await loadState();
    broadcastToApp();
    return res.json();
  };

  const handlePublishConfig = async () => {
    setSaving(true);
    try {
      await adminFetch('/api/admin/config', {
        method: 'PUT',
        body: JSON.stringify({
          texts: draftTexts,
          theme: {
            brandName,
            accentColor,
            accentHoverColor: accentHover,
            surfaceTint,
            announcementText,
            announcementCtaLabel: announcementCta,
          },
          features,
        }),
      });
      notify('Published live to Fire Counsel app.');
    } finally {
      setSaving(false);
    }
  };

  const categories = useMemo(() => {
    const set = new Set(TEXT_DEFINITIONS.map((d) => d.category));
    return ['All', ...Array.from(set)];
  }, []);

  const filteredTexts = useMemo(() => {
    const q = textSearch.trim().toLowerCase();
    return TEXT_DEFINITIONS.filter((def: TextKeyMeta) => {
      if (textCategory !== 'All' && def.category !== textCategory) return false;
      if (!q) return true;
      const val = (draftTexts[def.key] ?? def.defaultValue).toLowerCase();
      return (
        def.label.toLowerCase().includes(q) ||
        def.key.toLowerCase().includes(q) ||
        val.includes(q)
      );
    });
  }, [textSearch, textCategory, draftTexts]);

  const openReportsCount = (db?.reports ?? []).filter((r) => r.status === 'open').length;

  const navLinks: { id: AdminSection; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'overview', label: 'Overview', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'texts', label: 'All Texts & Copy', icon: <Type className="w-4 h-4" /> },
    { id: 'theme', label: 'Theme & Features', icon: <Palette className="w-4 h-4" /> },
    { id: 'users', label: 'Users & Verification', icon: <Users className="w-4 h-4" /> },
    { id: 'institutions', label: 'Institutions', icon: <Building2 className="w-4 h-4" /> },
    { id: 'posts', label: 'Posts & Articles', icon: <FileText className="w-4 h-4" /> },
    { id: 'courses', label: 'Courses & Library', icon: <BookOpen className="w-4 h-4" /> },
    { id: 'groups', label: 'Groups & Events', icon: <Calendar className="w-4 h-4" /> },
    {
      id: 'moderation',
      label: 'Moderation & Logs',
      icon: <Flag className="w-4 h-4" />,
      badge: openReportsCount,
    },
  ];

  if (loading || !db) {
    return (
      <div className="min-h-screen bg-[#0B0B0D] text-white flex items-center justify-center">
        <div className="text-sm text-zinc-400">Loading Admin Studio...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0B0B0D] text-[#F8FAFC] flex flex-col md:flex-row">
      {/* Left Admin Sidebar */}
      <aside className="w-full md:w-[250px] shrink-0 border-b md:border-b-0 md:border-r border-[#272730] bg-[#101014] p-4 flex flex-col gap-4">
        <div className="flex items-center justify-between md:justify-start gap-2.5 px-1">
          <div className="flex items-center gap-2.5">
            <img
              src={EMBLEM_URL}
              alt="Fire Counsel"
              className="w-8 h-8 rounded-lg object-cover border border-[#2A2A35]"
            />
            <div>
              <div className="font-display text-sm font-bold text-white leading-tight">
                {brandName}
              </div>
              <div className="text-[11px] text-orange-400 font-medium">Admin Studio</div>
            </div>
          </div>
          <a
            href="/"
            className="md:hidden px-3 py-1.5 rounded-lg border border-[#272730] text-xs text-zinc-200 inline-flex items-center gap-1"
          >
            <span>App</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </a>
        </div>

        <nav className="flex md:flex-col gap-1 overflow-x-auto pb-1 md:pb-0">
          {navLinks.map((item) => {
            const active = section === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setSection(item.id)}
                className={`px-3 py-2.5 rounded-lg text-xs sm:text-sm font-medium flex items-center justify-between gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-orange-500/15 text-white border border-orange-500/40'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-[#191920] border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <span className={active ? 'text-orange-400' : ''}>{item.icon}</span>
                  <span>{item.label}</span>
                </span>
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-orange-500 text-[10px] font-bold text-white tabular-nums">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="hidden md:block mt-auto pt-4 border-t border-[#272730] space-y-2">
          <a
            href="/"
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#18181F] border border-[#272730] hover:border-orange-500 text-xs font-semibold text-white flex items-center justify-between"
          >
            <span>Open Main App</span>
            <ArrowUpRight className="w-4 h-4 text-orange-400" />
          </a>
        </div>
      </aside>

      {/* Main Console Viewport */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="h-16 px-6 border-b border-[#272730] bg-[#0E0E12] flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-2 text-xs sm:text-sm text-zinc-400 truncate">
            <ShieldCheck className="w-4 h-4 text-orange-500 shrink-0" />
            <span>Admin Studio</span>
            <span>/</span>
            <span className="text-white font-semibold truncate">
              {navLinks.find((n) => n.id === section)?.label}
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <a
              href="/"
              target="_blank"
              rel="noreferrer"
              className="hidden sm:inline-flex px-3.5 py-2 rounded-lg border border-[#272730] text-xs font-medium text-zinc-200 hover:text-white items-center gap-1.5 whitespace-nowrap"
            >
              <span>Preview Live App</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </a>
            <button
              onClick={handlePublishConfig}
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-orange-500 hover:bg-orange-600 text-xs font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Publishing...' : 'Save & Publish Live'}</span>
            </button>
          </div>
        </header>

        <main className="p-5 sm:p-8 max-w-6xl w-full mx-auto space-y-6">
          {/* 1. OVERVIEW */}
          {section === 'overview' && (
            <div className="space-y-6">
              <div>
                <h1 className="font-display text-2xl font-bold text-white">
                  Platform Control Overview
                </h1>
                <p className="text-sm text-zinc-400 mt-1">
                  Manage every text string, visual token, user verification, study source, and report in one place.
                </p>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  { label: 'Registered Scholars', value: db.users.length },
                  { label: 'Verified Scholars', value: db.users.filter((u) => u.verified).length },
                  { label: 'Published Posts', value: db.posts.filter((p) => p.status === 'published').length },
                  { label: 'Open Reports', value: openReportsCount },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="p-5 rounded-2xl bg-[#141418] border border-[#272730]"
                  >
                    <div className="text-xs text-zinc-400">{stat.label}</div>
                    <div className="font-display text-3xl font-bold text-white tabular-nums mt-1">
                      {stat.value}
                    </div>
                  </div>
                ))}
              </div>

              <div className="rounded-2xl bg-[#141418] border border-[#272730] p-5 space-y-3">
                <h2 className="font-display text-sm font-semibold text-white">
                  Recent Admin Audit Trail
                </h2>
                <div className="divide-y divide-[#272730]">
                  {db.auditLogs.slice(0, 6).map((log) => (
                    <div key={log.id} className="py-3 flex items-center justify-between gap-4 text-xs">
                      <div>
                        <span className="font-semibold text-white">{log.action}</span>
                        <span className="text-zinc-400"> — {log.target}</span>
                        <div className="text-zinc-500 mt-0.5">{log.detail}</div>
                      </div>
                      <div className="text-zinc-500 tabular-nums shrink-0">
                        {new Date(log.createdAt).toLocaleString()}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 2. ALL TEXTS & COPY STUDIO */}
          {section === 'texts' && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl font-bold text-white">
                    Universal Texts & Copy Studio
                  </h1>
                  <p className="text-sm text-zinc-400 mt-1">
                    Edit any heading, navigation label, button, subtitle, or placeholder in the main app. Changes sync live.
                  </p>
                </div>
                <button
                  onClick={async () => {
                    await adminFetch('/api/admin/texts/reset', {
                      method: 'POST',
                      body: JSON.stringify({}),
                    });
                    notify('All text keys reset to defaults.');
                  }}
                  className="self-start px-3.5 py-2 rounded-lg border border-[#272730] text-xs font-medium text-zinc-300 hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset All Copy</span>
                </button>
              </div>

              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={textSearch}
                    onChange={(e) => setTextSearch(e.target.value)}
                    placeholder="Search any text key or label (e.g. 'Good afternoon', 'nav', 'exam')..."
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#141418] border border-[#272730] text-sm text-white"
                  />
                </div>
                <select
                  value={textCategory}
                  onChange={(e) => setTextCategory(e.target.value)}
                  className="px-3.5 py-2.5 rounded-xl bg-[#141418] border border-[#272730] text-sm text-white"
                >
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="rounded-2xl bg-[#141418] border border-[#272730] divide-y divide-[#272730]">
                {filteredTexts.map((def) => {
                  const currentVal = draftTexts[def.key] ?? def.defaultValue;
                  const modified = currentVal !== def.defaultValue;
                  return (
                    <div
                      key={def.key}
                      className="p-4 grid grid-cols-1 lg:grid-cols-12 gap-3 items-center"
                    >
                      <div className="lg:col-span-4">
                        <div className="text-sm font-semibold text-white">{def.label}</div>
                        <div className="text-[11px] font-mono text-zinc-500 mt-0.5">
                          {def.key} · {def.category}
                        </div>
                      </div>
                      <div className="lg:col-span-7">
                        <input
                          value={currentVal}
                          onChange={(e) =>
                            setDraftTexts((prev) => ({
                              ...prev,
                              [def.key]: e.target.value,
                            }))
                          }
                          aria-label={def.label}
                          className={`w-full px-3.5 py-2 rounded-xl bg-[#0F0F13] border text-sm text-white ${
                            modified ? 'border-orange-500/60' : 'border-[#272730]'
                          }`}
                        />
                      </div>
                      <div className="lg:col-span-1 flex justify-end">
                        <button
                          type="button"
                          disabled={!modified}
                          onClick={() =>
                            setDraftTexts((prev) => ({
                              ...prev,
                              [def.key]: def.defaultValue,
                            }))
                          }
                          title="Reset to default"
                          className="p-2 rounded-lg border border-[#272730] text-zinc-400 hover:text-white disabled:opacity-30 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 3. THEME & FEATURES */}
          {section === 'theme' && (
            <div className="space-y-6">
              <h1 className="font-display text-2xl font-bold text-white">
                Theme, Branding & Feature Controls
              </h1>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="p-6 rounded-2xl bg-[#141418] border border-[#272730] space-y-4">
                  <h2 className="font-display text-base font-semibold text-white">
                    Visual Identity
                  </h2>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Brand Name</label>
                    <input
                      value={brandName}
                      onChange={(e) => {
                        setBrandName(e.target.value);
                        setDraftTexts((prev) => ({ ...prev, 'brand.name': e.target.value }));
                      }}
                      className="w-full px-3 py-2 rounded-xl bg-[#1B1B22] border border-[#272730] text-sm text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-zinc-400 mb-2">Accent Color</label>
                    <div className="flex flex-wrap gap-2 mb-3">
                      {ACCENT_PRESETS.map((p) => (
                        <button
                          key={p.hex}
                          type="button"
                          onClick={() => {
                            setAccentColor(p.hex);
                            setAccentHover(p.hover);
                          }}
                          className={`px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-2 cursor-pointer ${
                            accentColor === p.hex
                              ? 'border-white text-white bg-[#23232C]'
                              : 'border-[#272730] text-zinc-300'
                          }`}
                        >
                          <span
                            className="w-3 h-3 rounded-full"
                            style={{ backgroundColor: p.hex }}
                          />
                          <span>{p.label}</span>
                        </button>
                      ))}
                    </div>
                    <input
                      type="color"
                      value={accentColor}
                      onChange={(e) => {
                        setAccentColor(e.target.value);
                        setAccentHover(e.target.value);
                      }}
                      className="h-9 w-20 rounded bg-transparent border border-[#272730] cursor-pointer"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Surface Palette</label>
                    <select
                      value={surfaceTint}
                      onChange={(e) => setSurfaceTint(e.target.value as typeof surfaceTint)}
                      className="w-full px-3 py-2 rounded-xl bg-[#1B1B22] border border-[#272730] text-sm text-white"
                    >
                      <option value="obsidian">Obsidian Black (Reference Default)</option>
                      <option value="graphite">Graphite Charcoal</option>
                      <option value="midnight">Midnight Slate</option>
                    </select>
                  </div>
                </div>

                <div className="p-6 rounded-2xl bg-[#141418] border border-[#272730] space-y-4">
                  <h2 className="font-display text-base font-semibold text-white">
                    Module Flags & Announcement Banner
                  </h2>

                  <div className="space-y-3">
                    {(
                      [
                        { key: 'enableExams', label: 'Enable Examination Centre' },
                        { key: 'enableCommunity', label: 'Enable Community Feed & Groups' },
                        { key: 'enableMessaging', label: 'Enable Private Messaging' },
                        { key: 'enableRegistration', label: 'Allow New Account Registration' },
                        { key: 'showAnnouncementBanner', label: 'Show Top Announcement Banner' },
                      ] as const
                    ).map((item) => (
                      <label
                        key={item.key}
                        className="flex items-center justify-between text-sm text-zinc-200 cursor-pointer"
                      >
                        <span>{item.label}</span>
                        <input
                          type="checkbox"
                          checked={features[item.key]}
                          onChange={(e) =>
                            setFeatures((prev) => ({ ...prev, [item.key]: e.target.checked }))
                          }
                          className="w-4 h-4 accent-orange-500"
                        />
                      </label>
                    ))}
                  </div>

                  <div className="pt-3 border-t border-[#272730] space-y-3">
                    <div>
                      <label className="block text-xs text-zinc-400 mb-1">Announcement Text</label>
                      <input
                        value={announcementText}
                        onChange={(e) => setAnnouncementText(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-[#1B1B22] border border-[#272730] text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-400 mb-1">Banner CTA Label</label>
                      <input
                        value={announcementCta}
                        onChange={(e) => setAnnouncementCta(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-[#1B1B22] border border-[#272730] text-xs text-white"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 4. USERS & VERIFICATION */}
          {section === 'users' && (
            <div className="space-y-5">
              <h1 className="font-display text-2xl font-bold text-white">
                Users, Roles & Verification
              </h1>

              <div className="rounded-2xl bg-[#141418] border border-[#272730] overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="border-b border-[#272730] text-zinc-400">
                    <tr>
                      <th className="py-3 px-4">Scholar</th>
                      <th className="py-3 px-4">Institution</th>
                      <th className="py-3 px-4">Role</th>
                      <th className="py-3 px-4">Verified</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#272730]">
                    {db.users.map((u) => (
                      <tr key={u.id} className="hover:bg-[#191920]">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-white">{u.displayName}</div>
                          <div className="text-xs text-zinc-400">@{u.username}</div>
                        </td>
                        <td className="py-3 px-4 text-zinc-300">{u.institutionName}</td>
                        <td className="py-3 px-4">
                          <select
                            value={u.role}
                            onChange={(e) =>
                              adminFetch(`/api/admin/users/${u.id}`, {
                                method: 'PATCH',
                                body: JSON.stringify({ role: e.target.value }),
                              })
                            }
                            className="px-2 py-1 rounded bg-[#1B1B22] border border-[#272730] text-xs text-white"
                          >
                            <option value="member">Member</option>
                            <option value="moderator">Moderator</option>
                            <option value="admin">Admin</option>
                          </select>
                        </td>
                        <td className="py-3 px-4">
                          <button
                            onClick={() =>
                              adminFetch(`/api/admin/users/${u.id}`, {
                                method: 'PATCH',
                                body: JSON.stringify({ verified: !u.verified }),
                              })
                            }
                            className={`px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                              u.verified
                                ? 'bg-orange-500/20 text-orange-300 border border-orange-500/40'
                                : 'bg-[#1B1B22] text-zinc-400 border border-[#272730]'
                            }`}
                          >
                            <BadgeCheck className="w-3.5 h-3.5" />
                            <span>{u.verified ? 'Verified' : 'Verify'}</span>
                          </button>
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={
                              u.status === 'active' ? 'text-emerald-400' : 'text-red-400'
                            }
                          >
                            {u.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right space-x-2">
                          <button
                            onClick={() => setEditingUser(u)}
                            className="px-2.5 py-1 rounded border border-[#272730] text-xs text-zinc-200 cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            onClick={() =>
                              adminFetch(`/api/admin/users/${u.id}`, {
                                method: 'PATCH',
                                body: JSON.stringify({
                                  status: u.status === 'active' ? 'suspended' : 'active',
                                }),
                              })
                            }
                            className="px-2.5 py-1 rounded border border-[#272730] text-xs text-amber-400 cursor-pointer"
                          >
                            {u.status === 'active' ? 'Suspend' : 'Restore'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {editingUser && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    await adminFetch(`/api/admin/users/${editingUser.id}`, {
                      method: 'PATCH',
                      body: JSON.stringify({
                        displayName: editingUser.displayName,
                        institutionName: editingUser.institutionName,
                        faculty: editingUser.faculty,
                        bio: editingUser.bio,
                      }),
                    });
                    setEditingUser(null);
                    notify('User profile updated.');
                  }}
                  className="p-5 rounded-2xl bg-[#141418] border border-orange-500/40 space-y-3"
                >
                  <h2 className="font-display text-sm font-bold text-white">
                    Editing @{editingUser.username}
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input
                      value={editingUser.displayName}
                      onChange={(e) =>
                        setEditingUser({ ...editingUser, displayName: e.target.value })
                      }
                      placeholder="Display Name"
                      className="px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-sm text-white"
                    />
                    <input
                      value={editingUser.institutionName}
                      onChange={(e) =>
                        setEditingUser({ ...editingUser, institutionName: e.target.value })
                      }
                      placeholder="Institution"
                      className="px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-sm text-white"
                    />
                    <input
                      value={editingUser.faculty}
                      onChange={(e) => setEditingUser({ ...editingUser, faculty: e.target.value })}
                      placeholder="Faculty"
                      className="px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-sm text-white"
                    />
                  </div>
                  <textarea
                    rows={2}
                    value={editingUser.bio}
                    onChange={(e) => setEditingUser({ ...editingUser, bio: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-sm text-white"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingUser(null)}
                      className="px-3 py-1.5 rounded-lg border border-[#272730] text-xs text-zinc-300"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-1.5 rounded-lg bg-orange-500 text-xs font-semibold text-white"
                    >
                      Save User
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* 5. INSTITUTIONS */}
          {section === 'institutions' && (
            <div className="space-y-6">
              <h1 className="font-display text-2xl font-bold text-white">
                Institution Directory Management
              </h1>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await adminFetch('/api/admin/institutions', {
                    method: 'POST',
                    body: JSON.stringify(newInst),
                  });
                  setNewInst({
                    name: '',
                    shortName: '',
                    country: 'Nigeria',
                    type: 'University',
                    website: '',
                  });
                  notify('Institution added.');
                }}
                className="p-5 rounded-2xl bg-[#141418] border border-[#272730] grid grid-cols-1 sm:grid-cols-5 gap-3 items-end"
              >
                <div className="sm:col-span-2">
                  <label className="block text-xs text-zinc-400 mb-1">Institution Name</label>
                  <input
                    value={newInst.name}
                    onChange={(e) => setNewInst({ ...newInst, name: e.target.value })}
                    required
                    placeholder="e.g. Obafemi Awolowo University"
                    className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Country</label>
                  <input
                    value={newInst.country}
                    onChange={(e) => setNewInst({ ...newInst, country: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Type</label>
                  <select
                    value={newInst.type}
                    onChange={(e) =>
                      setNewInst({ ...newInst, type: e.target.value as InstitutionType })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-sm text-white"
                  >
                    <option value="University">University</option>
                    <option value="Polytechnic">Polytechnic</option>
                    <option value="College">College</option>
                    <option value="Research Institute">Research Institute</option>
                    <option value="Independent">Independent</option>
                  </select>
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-orange-500 text-xs font-semibold text-white cursor-pointer"
                >
                  + Add Institution
                </button>
              </form>

              <div className="rounded-2xl bg-[#141418] border border-[#272730] divide-y divide-[#272730]">
                {db.institutions.map((inst) => (
                  <div
                    key={inst.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <div className="text-sm font-semibold text-white">{inst.name}</div>
                      <div className="text-xs text-zinc-400">
                        {inst.type} · {inst.country} · Status:{' '}
                        <span
                          className={
                            inst.status === 'approved' ? 'text-emerald-400' : 'text-amber-400'
                          }
                        >
                          {inst.status}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {inst.status !== 'approved' && (
                        <button
                          onClick={() =>
                            adminFetch(`/api/admin/institutions/${inst.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ status: 'approved', verified: true }),
                            })
                          }
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 text-xs font-semibold text-white cursor-pointer"
                        >
                          Approve
                        </button>
                      )}
                      <button
                        onClick={() =>
                          adminFetch(`/api/admin/institutions/${inst.id}`, {
                            method: 'DELETE',
                          })
                        }
                        className="p-2 rounded-lg border border-[#272730] text-zinc-400 hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 6. POSTS & ARTICLES CMS */}
          {section === 'posts' && (
            <div className="space-y-5">
              <h1 className="font-display text-2xl font-bold text-white">
                Posts & Articles CMS
              </h1>

              {editingPost && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    await adminFetch(`/api/posts/${editingPost.id}`, {
                      method: 'PATCH',
                      body: JSON.stringify({
                        title: editingPost.title,
                        body: editingPost.body,
                        category: editingPost.category,
                        status: editingPost.status,
                      }),
                    });
                    setEditingPost(null);
                    notify('Post updated.');
                  }}
                  className="p-5 rounded-2xl bg-[#141418] border border-orange-500/40 space-y-3"
                >
                  <div className="text-sm font-bold text-white">Editing Post ({editingPost.type})</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      value={editingPost.title || ''}
                      onChange={(e) => setEditingPost({ ...editingPost, title: e.target.value })}
                      placeholder="Headline (optional)"
                      className="px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-sm text-white"
                    />
                    <input
                      value={editingPost.category}
                      onChange={(e) => setEditingPost({ ...editingPost, category: e.target.value })}
                      placeholder="Category"
                      className="px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-sm text-white"
                    />
                  </div>
                  <textarea
                    rows={4}
                    value={editingPost.body}
                    onChange={(e) => setEditingPost({ ...editingPost, body: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-sm text-white"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingPost(null)}
                      className="px-3 py-1.5 rounded-lg border border-[#272730] text-xs text-zinc-300"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-1.5 rounded-lg bg-orange-500 text-xs font-semibold text-white"
                    >
                      Save Post
                    </button>
                  </div>
                </form>
              )}

              <div className="rounded-2xl bg-[#141418] border border-[#272730] divide-y divide-[#272730]">
                {db.posts.map((p) => {
                  const author = db.users.find((u) => u.id === p.authorId);
                  return (
                    <div
                      key={p.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-xs text-zinc-400">
                          {author?.displayName} · {p.type} · {p.audience} · Status:{' '}
                          <span
                            className={
                              p.status === 'published' ? 'text-emerald-400' : 'text-amber-400'
                            }
                          >
                            {p.status}
                          </span>
                        </div>
                        <div className="text-sm font-semibold text-white truncate mt-0.5">
                          {p.title || p.body.slice(0, 90)}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          onClick={() => setEditingPost(p)}
                          className="px-3 py-1.5 rounded-lg border border-[#272730] text-xs text-zinc-200 cursor-pointer"
                        >
                          Edit Text
                        </button>
                        <button
                          onClick={() =>
                            adminFetch(`/api/posts/${p.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({
                                status: p.status === 'published' ? 'removed' : 'published',
                              }),
                            })
                          }
                          className="px-3 py-1.5 rounded-lg border border-[#272730] text-xs text-amber-400 cursor-pointer"
                        >
                          {p.status === 'published' ? 'Hide' : 'Restore'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 7. COURSES & STUDY LIBRARY */}
          {section === 'courses' && (
            <div className="space-y-6">
              <h1 className="font-display text-2xl font-bold text-white">
                Courses, Library & Exam Sources CMS
              </h1>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    await adminFetch('/api/admin/courses', {
                      method: 'POST',
                      body: JSON.stringify(newCourse),
                    });
                    setNewCourse({
                      title: '',
                      code: '',
                      department: '',
                      currentTopic: '',
                      description: '',
                    });
                    notify('Course added.');
                  }}
                  className="p-5 rounded-2xl bg-[#141418] border border-[#272730] space-y-3"
                >
                  <h2 className="font-display text-sm font-semibold text-white">Add Course</h2>
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      value={newCourse.title}
                      onChange={(e) => setNewCourse({ ...newCourse, title: e.target.value })}
                      required
                      placeholder="Course Title (e.g. Equity & Trusts)"
                      className="px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-xs text-white"
                    />
                    <input
                      value={newCourse.code}
                      onChange={(e) => setNewCourse({ ...newCourse, code: e.target.value })}
                      placeholder="Code (LAW 401)"
                      className="px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-xs text-white"
                    />
                  </div>
                  <input
                    value={newCourse.currentTopic}
                    onChange={(e) => setNewCourse({ ...newCourse, currentTopic: e.target.value })}
                    placeholder="Current Topic"
                    className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-xs text-white"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-orange-500 text-xs font-semibold text-white cursor-pointer"
                  >
                    + Save Course
                  </button>
                </form>

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    await adminFetch('/api/admin/sources', {
                      method: 'POST',
                      body: JSON.stringify(newSource),
                    });
                    setNewSource({
                      ...newSource,
                      title: '',
                      citation: '',
                      summary: '',
                      content: '',
                      keywords: '',
                    });
                    notify('Study source published to Library & Exam Builder.');
                  }}
                  className="p-5 rounded-2xl bg-[#141418] border border-[#272730] space-y-3"
                >
                  <h2 className="font-display text-sm font-semibold text-white">
                    Add Study Source (Case / Topic / Statute)
                  </h2>
                  <div className="grid grid-cols-2 gap-3">
                    <select
                      value={newSource.courseId}
                      onChange={(e) => setNewSource({ ...newSource, courseId: e.target.value })}
                      className="px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-xs text-white"
                    >
                      {db.courses.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title}
                        </option>
                      ))}
                    </select>
                    <select
                      value={newSource.type}
                      onChange={(e) =>
                        setNewSource({ ...newSource, type: e.target.value as StudySourceType })
                      }
                      className="px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-xs text-white"
                    >
                      <option value="topic">Topic</option>
                      <option value="case">Case</option>
                      <option value="legislation">Legislation</option>
                      <option value="document">Document</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      value={newSource.title}
                      onChange={(e) => setNewSource({ ...newSource, title: e.target.value })}
                      required
                      placeholder="Source Title"
                      className="px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-xs text-white"
                    />
                    <input
                      value={newSource.citation}
                      onChange={(e) => setNewSource({ ...newSource, citation: e.target.value })}
                      placeholder="Citation / Reference"
                      className="px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-xs text-white"
                    />
                  </div>
                  <input
                    value={newSource.summary}
                    onChange={(e) => setNewSource({ ...newSource, summary: e.target.value })}
                    placeholder="Summary"
                    className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-xs text-white"
                  />
                  <textarea
                    rows={2}
                    value={newSource.content}
                    onChange={(e) => setNewSource({ ...newSource, content: e.target.value })}
                    placeholder="Full explanatory text..."
                    className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-xs text-white"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-orange-500 text-xs font-semibold text-white cursor-pointer"
                  >
                    + Publish Study Source
                  </button>
                </form>
              </div>

              <div className="rounded-2xl bg-[#141418] border border-[#272730] divide-y divide-[#272730]">
                {db.sources.map((src) => (
                  <div key={src.id} className="p-4 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-sm font-semibold text-white">{src.title}</div>
                      <div className="text-xs text-zinc-400">
                        {src.type} · {src.citation}
                      </div>
                    </div>
                    <button
                      onClick={() => adminFetch(`/api/admin/sources/${src.id}`, { method: 'DELETE' })}
                      className="p-2 rounded-lg border border-[#272730] text-zinc-400 hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 8. GROUPS & EVENTS */}
          {section === 'groups' && (
            <div className="space-y-6">
              <h1 className="font-display text-2xl font-bold text-white">
                Groups & Events Management
              </h1>

              <div className="rounded-2xl bg-[#141418] border border-[#272730] divide-y divide-[#272730]">
                <div className="p-4 text-xs font-semibold text-zinc-400">Communities</div>
                {db.groups.map((g) => (
                  <div key={g.id} className="p-4 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-white">{g.name}</div>
                      <div className="text-xs text-zinc-400">
                        {g.visibility} · {g.memberIds.length} members · {g.institutionSpan}
                      </div>
                    </div>
                    <button
                      onClick={() =>
                        adminFetch(`/api/admin/groups/${g.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({
                            visibility: g.visibility === 'public' ? 'private' : 'public',
                          }),
                        })
                      }
                      className="px-3 py-1.5 rounded-lg border border-[#272730] text-xs text-zinc-200 cursor-pointer"
                    >
                      Toggle Visibility ({g.visibility})
                    </button>
                  </div>
                ))}
              </div>

              <div className="rounded-2xl bg-[#141418] border border-[#272730] divide-y divide-[#272730]">
                <div className="p-4 text-xs font-semibold text-zinc-400">Events</div>
                {db.events.map((ev) => (
                  <div key={ev.id} className="p-4 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-white">{ev.title}</div>
                      <div className="text-xs text-zinc-400">
                        {ev.format} · {ev.venueOrLink} · {ev.cancelled ? 'Cancelled' : 'Active'}
                      </div>
                    </div>
                    <button
                      onClick={() =>
                        adminFetch(`/api/admin/events/${ev.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ cancelled: !ev.cancelled }),
                        })
                      }
                      className="px-3 py-1.5 rounded-lg border border-[#272730] text-xs text-amber-400 cursor-pointer"
                    >
                      {ev.cancelled ? 'Restore Event' : 'Cancel Event'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 9. MODERATION & AUDIT LOGS */}
          {section === 'moderation' && (
            <div className="space-y-6">
              <h1 className="font-display text-2xl font-bold text-white">
                Moderation Report Queue & Audit Logs
              </h1>

              <div className="rounded-2xl bg-[#141418] border border-[#272730] divide-y divide-[#272730]">
                {db.reports.length === 0 ? (
                  <div className="p-6 text-sm text-zinc-400">No moderation reports submitted.</div>
                ) : (
                  db.reports.map((rep) => {
                    const reporter = db.users.find((u) => u.id === rep.reporterId);
                    return (
                      <div
                        key={rep.id}
                        className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                      >
                        <div className="space-y-1">
                          <div className="text-xs text-zinc-400">
                            {rep.targetType} ({rep.targetId}) · Reported by {reporter?.displayName}{' '}
                            · Status:{' '}
                            <span
                              className={
                                rep.status === 'open' ? 'text-amber-400 font-semibold' : 'text-emerald-400'
                              }
                            >
                              {rep.status}
                            </span>
                          </div>
                          <div className="text-sm font-semibold text-white">{rep.reason}</div>
                          {rep.details && <p className="text-xs text-zinc-400">{rep.details}</p>}
                        </div>

                        {rep.status === 'open' && (
                          <div className="flex flex-wrap gap-2 shrink-0">
                            <button
                              onClick={() =>
                                adminFetch(`/api/admin/reports/${rep.id}/resolve`, {
                                  method: 'POST',
                                  body: JSON.stringify({ status: 'dismissed', action: 'none' }),
                                })
                              }
                              className="px-3 py-1.5 rounded-lg border border-[#272730] text-xs text-zinc-300 cursor-pointer"
                            >
                              Dismiss
                            </button>
                            <button
                              onClick={() =>
                                adminFetch(`/api/admin/reports/${rep.id}/resolve`, {
                                  method: 'POST',
                                  body: JSON.stringify({
                                    status: 'resolved',
                                    action: 'remove_content',
                                  }),
                                })
                              }
                              className="px-3 py-1.5 rounded-lg bg-red-600 text-xs font-semibold text-white cursor-pointer"
                            >
                              Remove Content
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              <div className="rounded-2xl bg-[#141418] border border-[#272730] p-5 space-y-3">
                <h2 className="font-display text-sm font-semibold text-white">
                  Immutable Audit Log
                </h2>
                <div className="divide-y divide-[#272730]">
                  {db.auditLogs.map((log) => (
                    <div key={log.id} className="py-2.5 flex items-center justify-between text-xs gap-4">
                      <div>
                        <span className="font-semibold text-white">{log.actorName}</span>{' '}
                        <span className="text-orange-400">{log.action}</span>{' '}
                        <span className="text-zinc-300">({log.target})</span>
                        <div className="text-zinc-500">{log.detail}</div>
                      </div>
                      <span className="text-zinc-500 tabular-nums shrink-0">
                        {new Date(log.createdAt).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {toast && (
        <div
          role="status"
          className="fixed bottom-6 right-6 z-50 px-4 py-3 rounded-xl bg-[#121F18] border border-emerald-700/60 text-sm font-medium text-emerald-100 flex items-center gap-2 shadow-xl"
        >
          <Check className="w-4 h-4 text-emerald-400" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
