import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onIdTokenChanged } from '@firebase/auth';
import { applyApiRequestIdentity } from './apiRequestAuth';
import { firebaseAuth, getGoogleIdToken } from './firebaseClient';
import { buildDefaultTexts } from '../shared/defaultTexts';
import type {
  BlockEdge,
  Bookmark,
  Comment,
  Conversation,
  Course,
  EventItem,
  ExamRecord,
  FollowEdge,
  FriendRequest,
  Friendship,
  Group,
  Institution,
  Message,
  NotificationItem,
  Post,
  SiteConfig,
  StudySource,
  UserProfile,
} from '../shared/types';

export type ActiveRoute =
  | 'workspace'
  | 'community'
  | 'explore'
  | 'exams'
  | 'library'
  | 'friends'
  | 'messages'
  | 'notifications'
  | 'groups'
  | 'events'
  | 'saved'
  | 'profile'
  | 'settings';

export interface ToastMessage {
  id: string;
  text: string;
  tone: 'success' | 'error' | 'info';
}

export interface BootstrapPayload {
  currentUserId: string;
  siteConfig: SiteConfig;
  users: UserProfile[];
  institutions: Institution[];
  courses: Course[];
  sources: StudySource[];
  exams: ExamRecord[];
  posts: Post[];
  comments: Comment[];
  follows: FollowEdge[];
  friendRequests: FriendRequest[];
  friendships: Friendship[];
  blocks: BlockEdge[];
  bookmarks: Bookmark[];
  groups: Group[];
  events: EventItem[];
  conversations: Conversation[];
  messages: Message[];
  notifications: NotificationItem[];
}

interface AppContextValue {
  loading: boolean;
  error: string | null;
  data: BootstrapPayload | null;
  currentUser: UserProfile | null;
  route: ActiveRoute;
  setRoute: (r: ActiveRoute) => void;
  viewedProfileId: string | null;
  openProfile: (userId: string) => void;
  selectedGroupId: string | null;
  openGroup: (groupId: string) => void;
  selectedConversationId: string | null;
  openConversation: (convId: string) => void;
  selectedExamId: string | null;
  setSelectedExamId: (id: string | null) => void;
  composerOpen: boolean;
  setComposerOpen: (open: boolean) => void;
  editingPost: Post | null;
  setEditingPost: (post: Post | null) => void;
  readingArticle: Post | null;
  setReadingArticle: (post: Post | null) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  switchUser: (userId: string) => void;
  refresh: () => Promise<void>;
  apiFetch: <T = unknown>(url: string, options?: RequestInit) => Promise<T>;
  t: (key: string, fallback?: string) => string;
  toasts: ToastMessage[];
  pushToast: (text: string, tone?: ToastMessage['tone']) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

const DEFAULT_TEXTS = buildDefaultTexts();

function applyThemeTokens(config: SiteConfig | undefined) {
  if (!config?.theme) return;
  const root = document.documentElement;
  const accent = config.theme.accentColor || '#F97316';
  const hover = config.theme.accentHoverColor || '#EA580C';
  root.style.setProperty('--fc-accent', accent);
  root.style.setProperty('--fc-accent-hover', hover);
  root.style.setProperty('--fc-accent-soft', `${accent}24`);

  if (config.theme.surfaceTint === 'graphite') {
    root.style.setProperty('--fc-bg', '#111215');
    root.style.setProperty('--fc-surface', '#181A1F');
    root.style.setProperty('--fc-surface-elevated', '#20232A');
  } else if (config.theme.surfaceTint === 'midnight') {
    root.style.setProperty('--fc-bg', '#080B12');
    root.style.setProperty('--fc-surface', '#101521');
    root.style.setProperty('--fc-surface-elevated', '#161D2E');
  } else {
    root.style.setProperty('--fc-bg', '#0B0B0D');
    root.style.setProperty('--fc-surface', '#141418');
    root.style.setProperty('--fc-surface-elevated', '#1B1B21');
  }

  if (config.theme.brandName) {
    document.title = `${config.theme.brandName} — Academic Workspace & Community`;
  }
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [activeUserId, setActiveUserId] = useState<string>(() => {
    return localStorage.getItem('fc_active_user') || 'u-chioma';
  });
  const [data, setData] = useState<BootstrapPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [authStateReady, setAuthStateReady] = useState(!import.meta.env.PROD);
  const [authStateVersion, setAuthStateVersion] = useState(0);
  const previousFirebaseUid = useRef<string | null | undefined>(undefined);
  const refreshGeneration = useRef(0);

  const [route, setRoute] = useState<ActiveRoute>('workspace');
  const [viewedProfileId, setViewedProfileId] = useState<string | null>(null);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null);
  const [selectedExamId, setSelectedExamId] = useState<string | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [editingPost, setEditingPost] = useState<Post | null>(null);
  const [readingArticle, setReadingArticle] = useState<Post | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback((text: string, tone: ToastMessage['tone'] = 'info') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    setToasts((prev) => [...prev, { id, text, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3400);
  }, []);

  const refresh = useCallback(async () => {
    const requestGeneration = ++refreshGeneration.current;
    let requestUid: string | null = null;
    try {
      if (import.meta.env.PROD && firebaseAuth) await firebaseAuth.authStateReady();
      requestUid = import.meta.env.PROD ? firebaseAuth?.currentUser?.uid ?? null : null;
      const url = import.meta.env.PROD
        ? '/api/bootstrap'
        : `/api/bootstrap?userId=${encodeURIComponent(activeUserId)}`;
      const headers = await applyApiRequestIdentity({
        requestUrl: url,
        origin: window.location.origin,
        headers: new Headers(),
        isProduction: import.meta.env.PROD,
        activeUserId,
        getIdToken: getGoogleIdToken,
      });
      if (requestGeneration !== refreshGeneration.current
        || (import.meta.env.PROD && firebaseAuth?.currentUser?.uid !== requestUid)) return;

      const res = await fetch(url, { headers, cache: 'no-store' });
      const body = await res.json().catch(() => ({}));
      if (requestGeneration !== refreshGeneration.current
        || (import.meta.env.PROD && firebaseAuth?.currentUser?.uid !== requestUid)) return;
      if (!res.ok) {
        const message = (body as { error?: string })?.error;
        throw new Error(message || 'Failed to load workspace data');
      }
      const payload = body as BootstrapPayload;
      setData(payload);
      applyThemeTokens(payload.siteConfig);
      setError(null);
    } catch (err) {
      if (requestGeneration !== refreshGeneration.current
        || (import.meta.env.PROD && firebaseAuth?.currentUser?.uid !== requestUid)) return;
      setData(null);
      setError(err instanceof Error ? err.message : 'Unable to connect');
    } finally {
      if (requestGeneration === refreshGeneration.current
        && (!import.meta.env.PROD || firebaseAuth?.currentUser?.uid === requestUid)) {
        setLoading(false);
      }
    }
  }, [activeUserId]);

  // Observe the existing Fire Counsel Firebase session. No ExamMark sign-in
  // screen is created; a token refresh or account change reloads the user's
  // own bootstrap data and exam history.
  useEffect(() => {
    if (!import.meta.env.PROD) return;
    if (!firebaseAuth) {
      setAuthStateReady(true);
      return;
    }

    let mounted = true;
    const unsubscribe = onIdTokenChanged(firebaseAuth, (user) => {
      if (!mounted) return;
      const nextUid = user?.uid ?? null;
      if (previousFirebaseUid.current !== nextUid) {
        previousFirebaseUid.current = nextUid;
        refreshGeneration.current += 1;
        setData(null);
        setError(null);
        setLoading(true);
      }
      setAuthStateReady(true);
      setAuthStateVersion((version) => version + 1);
    }, () => {
      if (!mounted) return;
      refreshGeneration.current += 1;
      setData(null);
      setError('The existing Fire Counsel Google session could not be checked. Please retry.');
      setAuthStateReady(true);
      setLoading(false);
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (import.meta.env.PROD && !authStateReady) return;
    void refresh();
  }, [refresh, authStateReady, authStateVersion]);

  // Live SSE + BroadcastChannel listener so edits made in /admin.html appear instantly
  useEffect(() => {
    const es = new EventSource('/api/events/stream');
    es.onmessage = (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        if (msg.event && msg.event !== 'connected') {
          refresh();
        }
      } catch {
        // ignore parse errors
      }
    };

    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel('fire-counsel-sync');
      bc.onmessage = () => {
        refresh();
      };
    }

    return () => {
      es.close();
      bc?.close();
    };
  }, [refresh]);

  const apiFetch = useCallback(
    async <T = unknown,>(url: string, options: RequestInit = {}): Promise<T> => {
      const headers = new Headers(options.headers || {});
      headers.set('Content-Type', 'application/json');
      const identityHeaders = await applyApiRequestIdentity({
        requestUrl: url,
        origin: window.location.origin,
        headers,
        isProduction: import.meta.env.PROD,
        activeUserId,
        getIdToken: getGoogleIdToken,
      });

      const res = await fetch(url, { ...options, headers: identityHeaders });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = (body as { error?: string })?.error || 'Request failed';
        pushToast(msg, 'error');
        throw new Error(msg);
      }
      await refresh();
      return body as T;
    },
    [activeUserId, pushToast, refresh]
  );

  const switchUser = useCallback((userId: string) => {
    if (import.meta.env.PROD) return;
    localStorage.setItem('fc_active_user', userId);
    setActiveUserId(userId);
    setViewedProfileId(null);
    setSelectedConversationId(null);
  }, []);

  const openProfile = useCallback((userId: string) => {
    setViewedProfileId(userId);
    setRoute('profile');
  }, []);

  const openGroup = useCallback((groupId: string) => {
    setSelectedGroupId(groupId);
    setRoute('groups');
  }, []);

  const openConversation = useCallback((convId: string) => {
    setSelectedConversationId(convId);
    setRoute('messages');
  }, []);

  const currentUser = useMemo(() => {
    if (!data) return null;
    return data.users.find((u) => u.id === data.currentUserId) ?? data.users[0] ?? null;
  }, [data]);

  const t = useCallback(
    (key: string, fallback?: string) => {
      return data?.siteConfig?.texts?.[key] ?? fallback ?? DEFAULT_TEXTS[key] ?? key;
    },
    [data]
  );

  const value: AppContextValue = {
    loading,
    error,
    data,
    currentUser,
    route,
    setRoute,
    viewedProfileId,
    openProfile,
    selectedGroupId,
    openGroup,
    selectedConversationId,
    openConversation,
    selectedExamId,
    setSelectedExamId,
    composerOpen,
    setComposerOpen,
    editingPost,
    setEditingPost,
    readingArticle,
    setReadingArticle,
    searchQuery,
    setSearchQuery,
    switchUser,
    refresh,
    apiFetch,
    t,
    toasts,
    pushToast,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
