/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { AppProvider, useApp } from './app/AppContext';
import { ArticleReaderModal } from './app/components/ArticleReaderModal';
import { CommunityFeedView } from './app/components/CommunityFeedView';
import { ComposerModal } from './app/components/ComposerModal';
import { ExamCentreView } from './app/components/ExamCentreView';
import { ExploreView } from './app/components/ExploreView';
import { EventsView, GroupsView } from './app/components/GroupsEventsViews';
import { LayoutShell } from './app/components/LayoutShell';
import { LibraryView } from './app/components/LibraryView';
import { MessagesView } from './app/components/MessagesView';
import {
  NotificationsView,
  SavedAndContentView,
  SettingsView,
} from './app/components/NotificationsSavedSettings';
import { FriendsView, ProfileView } from './app/components/ProfileAndFriendsView';
import { WorkspaceView } from './app/components/WorkspaceView';

function MainRouter() {
  const { loading, error, route, refresh } = useApp();

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0B0B0D] flex items-center justify-center p-6">
        <div className="space-y-3 text-center">
          <div className="w-8 h-8 rounded-full border-2 border-orange-500 border-t-transparent animate-spin mx-auto" />
          <p className="text-sm text-zinc-400">Loading Fire Counsel workspace...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-[#0B0B0D] flex items-center justify-center p-6">
        <div className="max-w-sm rounded-2xl bg-[#141418] border border-[#272730] p-6 text-center space-y-3">
          <h1 className="font-display text-lg font-bold text-white">Connection Error</h1>
          <p className="text-xs text-zinc-400">{error}</p>
          <button
            onClick={refresh}
            className="px-4 py-2 rounded-lg bg-orange-500 text-xs font-semibold text-white"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <LayoutShell>
      {route === 'workspace' && <WorkspaceView />}
      {route === 'community' && <CommunityFeedView />}
      {route === 'exams' && <ExamCentreView />}
      {route === 'library' && <LibraryView />}
      {route === 'explore' && <ExploreView />}
      {route === 'friends' && <FriendsView />}
      {route === 'messages' && <MessagesView />}
      {route === 'notifications' && <NotificationsView />}
      {route === 'groups' && <GroupsView />}
      {route === 'events' && <EventsView />}
      {route === 'saved' && <SavedAndContentView />}
      {route === 'profile' && <ProfileView />}
      {route === 'settings' && <SettingsView />}
      <ComposerModal />
      <ArticleReaderModal />
    </LayoutShell>
  );
}

export default function App() {
  return (
    <AppProvider>
      <MainRouter />
    </AppProvider>
  );
}
