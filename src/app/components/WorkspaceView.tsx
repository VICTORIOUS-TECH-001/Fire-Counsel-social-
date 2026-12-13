import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Calendar,
  ChevronRight,
  Flame,
  Play,
  Scale,
  Users,
} from 'lucide-react';
import { useApp } from '../AppContext';
import { Avatar, VerifiedIcon } from './Avatar';

export function WorkspaceView() {
  const { data, currentUser, setRoute, setReadingArticle, openProfile, t } = useApp();

  if (!data || !currentUser) return null;

  const upcomingCount = data.exams.filter((e) => e.status === 'upcoming').length;
  const completedExams = data.exams.filter((e) => e.status === 'completed');
  const activeCourse = data.courses[0];
  const recentPosts = data.posts.filter((p) => p.status === 'published' && p.audience === 'public').slice(0, 3);
  const userMap = new Map(data.users.map((u) => [u.id, u]));

  return (
    <div className="max-w-5xl mx-auto space-y-8">
      {/* Greeting & KPI Strip */}
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
              {t('workspace.greeting')}, {currentUser.displayName.split(' ')[0]}
            </h1>
            <p className="text-sm text-zinc-400 mt-1">{t('workspace.subtitle')}</p>
          </div>
          <button
            onClick={() => setRoute('community')}
            className="self-start sm:self-auto px-4 py-2 rounded-lg border border-[#272730] bg-[#16161C] hover:border-[var(--fc-accent)] text-sm font-medium text-zinc-200 inline-flex items-center gap-2 transition-colors cursor-pointer"
          >
            <span>Open Community Feed</span>
            <ArrowRight className="w-4 h-4" style={{ color: 'var(--fc-accent)' }} />
          </button>
        </div>

        {/* 3 KPI Stat Cards matching Image 1 */}
        <div className="grid grid-cols-3 gap-3 sm:gap-4">
          <div className="p-4 sm:p-5 rounded-2xl bg-[#141418] border border-[#272730] flex flex-col items-start gap-2">
            <BookOpen className="w-5 h-5" style={{ color: 'var(--fc-accent)' }} />
            <div className="text-xs text-zinc-400">{t('workspace.kpiWeeklyLabel')}</div>
            <div className="font-display text-xl sm:text-2xl font-bold text-white tabular-nums">
              {currentUser.studyHoursThisWeek}h
            </div>
          </div>

          <div className="p-4 sm:p-5 rounded-2xl bg-[#141418] border border-[#272730] flex flex-col items-start gap-2">
            <Flame className="w-5 h-5" style={{ color: 'var(--fc-accent)' }} />
            <div className="text-xs text-zinc-400">{t('workspace.kpiStreakLabel')}</div>
            <div className="font-display text-xl sm:text-2xl font-bold text-white tabular-nums">
              {currentUser.studyStreakDays} days
            </div>
          </div>

          <div className="p-4 sm:p-5 rounded-2xl bg-[#141418] border border-[#272730] flex flex-col items-start gap-2">
            <Calendar className="w-5 h-5" style={{ color: 'var(--fc-accent)' }} />
            <div className="text-xs text-zinc-400">{t('workspace.kpiUpcomingLabel')}</div>
            <div className="font-display text-xl sm:text-2xl font-bold text-white tabular-nums">
              {upcomingCount} {upcomingCount === 1 ? 'exam' : 'exams'}
            </div>
          </div>
        </div>
      </section>

      {/* Focal Anchor: Continue Learning Card */}
      {activeCourse && (
        <section>
          <button
            onClick={() => setRoute('library')}
            className="w-full p-5 rounded-2xl bg-[#141418] border border-[#272730] hover:border-[var(--fc-accent)] transition-colors flex items-center justify-between gap-4 text-left cursor-pointer group"
          >
            <div className="flex items-center gap-4 min-w-0">
              <div
                className="w-12 h-12 rounded-full flex items-center justify-center shrink-0 text-white"
                style={{ backgroundColor: 'var(--fc-accent)' }}
              >
                <Play className="w-5 h-5 fill-current ml-0.5" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold" style={{ color: 'var(--fc-accent)' }}>
                  {t('workspace.continueHeading')}
                </div>
                <div className="font-display text-lg font-bold text-white truncate">
                  {activeCourse.title}
                </div>
                <div className="text-sm text-zinc-400 truncate">
                  {activeCourse.currentTopic} · {activeCourse.progressPercent}% complete
                </div>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-zinc-500 group-hover:text-white shrink-0 transition-colors" />
          </button>
        </section>
      )}

      {/* Quick Access 2x2 Grid */}
      <section className="space-y-4">
        <h2 className="font-display text-base font-semibold text-zinc-200">
          {t('workspace.quickAccessTitle')}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <button
            onClick={() => setRoute('library')}
            className="p-5 rounded-2xl bg-[#141418] border border-[#272730] hover:border-zinc-600 transition-colors text-left flex items-start gap-4 cursor-pointer"
          >
            <BookOpen className="w-6 h-6 shrink-0 mt-0.5" style={{ color: 'var(--fc-accent)' }} />
            <div>
              <div className="font-display text-base font-semibold text-white">
                {t('workspace.cardMaterialsTitle')}
              </div>
              <div className="text-xs text-zinc-400 mt-1">
                {t('workspace.cardMaterialsDesc')}
              </div>
            </div>
          </button>

          <button
            onClick={() => setRoute('exams')}
            className="p-5 rounded-2xl bg-[#141418] border border-[#272730] hover:border-zinc-600 transition-colors text-left flex items-start gap-4 cursor-pointer"
          >
            <Scale className="w-6 h-6 shrink-0 mt-0.5" style={{ color: 'var(--fc-accent)' }} />
            <div>
              <div className="font-display text-base font-semibold text-white">
                {t('workspace.cardExamsTitle')}
              </div>
              <div className="text-xs text-zinc-400 mt-1">
                {t('workspace.cardExamsDesc')}
              </div>
            </div>
          </button>

          <button
            onClick={() => setRoute('groups')}
            className="p-5 rounded-2xl bg-[#141418] border border-[#272730] hover:border-zinc-600 transition-colors text-left flex items-start gap-4 cursor-pointer"
          >
            <Users className="w-6 h-6 shrink-0 mt-0.5" style={{ color: 'var(--fc-accent)' }} />
            <div>
              <div className="font-display text-base font-semibold text-white">
                {t('workspace.cardGroupsTitle')}
              </div>
              <div className="text-xs text-zinc-400 mt-1">
                {t('workspace.cardGroupsDesc')}
              </div>
            </div>
          </button>

          <button
            onClick={() => setRoute('exams')}
            className="p-5 rounded-2xl bg-[#141418] border border-[#272730] hover:border-zinc-600 transition-colors text-left flex items-start gap-4 cursor-pointer"
          >
            <BarChart3 className="w-6 h-6 shrink-0 mt-0.5" style={{ color: 'var(--fc-accent)' }} />
            <div>
              <div className="font-display text-base font-semibold text-white">
                {t('workspace.cardResultsTitle')}
              </div>
              <div className="text-xs text-zinc-400 mt-1 tabular-nums">
                {completedExams.length > 0
                  ? `${completedExams[0].result?.percentage ?? 0}% latest · ${t('workspace.cardResultsDesc')}`
                  : t('workspace.cardResultsDesc')}
              </div>
            </div>
          </button>
        </div>
      </section>

      {/* Community Highlights Bridge */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-zinc-200">
            {t('workspace.communityBridgeTitle')}
          </h2>
          <button
            onClick={() => setRoute('community')}
            className="text-xs font-medium hover:underline cursor-pointer"
            style={{ color: 'var(--fc-accent)' }}
          >
            View feed
          </button>
        </div>

        <div className="divide-y divide-[#272730] rounded-2xl bg-[#141418] border border-[#272730] overflow-hidden">
          {recentPosts.map((post) => {
            const author = userMap.get(post.authorId);
            return (
              <div key={post.id} className="p-4 sm:p-5 flex items-start justify-between gap-4">
                <div className="flex items-start gap-3 min-w-0">
                  <button
                    onClick={() => author && openProfile(author.id)}
                    className="shrink-0 cursor-pointer"
                  >
                    <Avatar user={author} size="sm" />
                  </button>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-sm font-semibold text-white">
                      <button
                        onClick={() => author && openProfile(author.id)}
                        className="hover:underline truncate cursor-pointer"
                      >
                        {author?.displayName}
                      </button>
                      <VerifiedIcon verified={author?.verified} />
                      <span className="text-xs font-normal text-zinc-500 truncate">
                        · {author?.institutionName}
                      </span>
                    </div>
                    {post.title && (
                      <h3 className="font-display text-sm font-semibold text-zinc-100 mt-1">
                        {post.title}
                      </h3>
                    )}
                    <p className="text-sm text-zinc-400 mt-1 line-clamp-2">{post.body}</p>
                  </div>
                </div>

                <button
                  onClick={() => {
                    if (post.type === 'article') setReadingArticle(post);
                    else setRoute('community');
                  }}
                  className="text-xs font-medium text-zinc-300 hover:text-white whitespace-nowrap shrink-0 px-3 py-1.5 rounded-lg border border-[#272730] cursor-pointer"
                >
                  {post.type === 'article' ? 'Read' : 'Discuss'}
                </button>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
