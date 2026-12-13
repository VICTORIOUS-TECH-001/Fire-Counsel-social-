import { ArrowLeft, Bookmark, Share2 } from 'lucide-react';
import { useApp } from '../AppContext';
import { Avatar, VerifiedIcon } from './Avatar';

export function ArticleReaderModal() {
  const { data, readingArticle, setReadingArticle, openProfile, apiFetch, pushToast } = useApp();

  if (!readingArticle || !data) return null;

  const author = data.users.find((u) => u.id === readingArticle.authorId);
  const isBookmarked = data.bookmarks.some((b) => b.postId === readingArticle.id);

  return (
    <div className="fixed inset-0 z-50 bg-[#0B0B0D]/95 backdrop-blur-md overflow-y-auto">
      <div className="max-w-3xl mx-auto px-4 py-6 sm:py-10 space-y-6">
        <div className="flex items-center justify-between">
          <button
            onClick={() => setReadingArticle(null)}
            className="px-3.5 py-2 rounded-lg border border-[#272730] bg-[#141418] text-xs font-semibold text-zinc-200 inline-flex items-center gap-2 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Feed</span>
          </button>
          <div className="flex items-center gap-2">
            <button
              onClick={async () => {
                await apiFetch(`/api/posts/${readingArticle.id}/bookmark`, { method: 'POST' });
                pushToast(isBookmarked ? 'Removed bookmark' : 'Article saved', 'info');
              }}
              className="px-3 py-2 rounded-lg border border-[#272730] bg-[#141418] text-xs text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Bookmark
                className="w-4 h-4"
                style={isBookmarked ? { color: 'var(--fc-accent)', fill: 'var(--fc-accent)' } : undefined}
              />
              <span>{isBookmarked ? 'Saved' : 'Save'}</span>
            </button>
            <button
              onClick={() => {
                navigator.clipboard?.writeText(`${window.location.origin}/?post=${readingArticle.id}`);
                pushToast('Article link copied', 'success');
              }}
              className="px-3 py-2 rounded-lg border border-[#272730] bg-[#141418] text-xs text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Share2 className="w-4 h-4" />
              <span>Share</span>
            </button>
          </div>
        </div>

        {readingArticle.coverImage && (
          <img
            src={readingArticle.coverImage}
            alt={readingArticle.title || 'Article cover'}
            referrerPolicy="no-referrer"
            className="w-full h-64 sm:h-80 object-cover rounded-2xl border border-[#272730]"
          />
        )}

        <header className="space-y-3 border-b border-[#272730] pb-6">
          <div className="text-xs font-medium" style={{ color: 'var(--fc-accent)' }}>
            {readingArticle.category} · {new Date(readingArticle.createdAt).toLocaleDateString()}
          </div>
          <h1 className="font-display text-2xl sm:text-4xl font-bold text-white leading-tight">
            {readingArticle.title}
          </h1>
          {readingArticle.subtitle && (
            <p className="text-base sm:text-lg text-zinc-400">{readingArticle.subtitle}</p>
          )}
          {author && (
            <button
              onClick={() => {
                setReadingArticle(null);
                openProfile(author.id);
              }}
              className="pt-2 flex items-center gap-3 text-left cursor-pointer"
            >
              <Avatar user={author} size="md" />
              <div>
                <div className="flex items-center gap-1.5 text-sm font-semibold text-white">
                  <span>{author.displayName}</span>
                  <VerifiedIcon verified={author.verified} />
                </div>
                <div className="text-xs text-zinc-400">
                  {author.professionalRole} · {author.institutionName}
                </div>
              </div>
            </button>
          )}
        </header>

        <div className="text-base text-zinc-200 leading-8 whitespace-pre-wrap">
          {readingArticle.body}
        </div>

        {readingArticle.references && (
          <section className="p-5 rounded-2xl bg-[#141418] border border-[#272730] space-y-2">
            <h2 className="font-display text-sm font-semibold text-white">
              References & Citations
            </h2>
            <p className="text-xs sm:text-sm text-zinc-400 whitespace-pre-wrap leading-relaxed">
              {readingArticle.references}
            </p>
          </section>
        )}
      </div>
    </div>
  );
}
