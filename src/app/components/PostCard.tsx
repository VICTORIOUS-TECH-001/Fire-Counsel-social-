import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  CornerDownRight,
  ExternalLink,
  FileText,
  Flag,
  Globe,
  Heart,
  Lock,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  Repeat2,
  Send,
  Share2,
  ShieldAlert,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import { useApp } from '../AppContext';
import type { Post, ReactionKind } from '../../shared/types';
import { Avatar, VerifiedIcon } from './Avatar';

interface PostCardProps {
  post: Post;
  onHide?: (postId: string) => void;
}

function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.max(1, Math.floor(diffMs / 60000));
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString();
}

export function PostCard({ post, onHide }: PostCardProps) {
  const {
    data,
    currentUser,
    openProfile,
    openGroup,
    setComposerOpen,
    setEditingPost,
    setReadingArticle,
    apiFetch,
    t,
    pushToast,
  } = useApp();

  const [expanded, setExpanded] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [replyingToId, setReplyingToId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportReason, setReportReason] = useState('Misleading or inaccurate information');
  const [reportDetails, setReportDetails] = useState('');

  const usersById = useMemo(() => new Map((data?.users ?? []).map((u) => [u.id, u])), [data]);
  const author = usersById.get(post.authorId);
  const group = post.groupId ? data?.groups.find((g) => g.id === post.groupId) : undefined;

  const postComments = useMemo(
    () => (data?.comments ?? []).filter((c) => c.postId === post.id && !c.deleted),
    [data, post.id]
  );

  const topComments = postComments.filter((c) => !c.parentId);
  const repliesByParent = useMemo(() => {
    const map = new Map<string, typeof postComments>();
    for (const c of postComments) {
      if (c.parentId) {
        map.set(c.parentId, [...(map.get(c.parentId) ?? []), c]);
      }
    }
    return map;
  }, [postComments]);

  const isBookmarked = useMemo(
    () => (data?.bookmarks ?? []).some((b) => b.postId === post.id),
    [data, post.id]
  );

  const myReaction = currentUser ? post.reactionsByUser[currentUser.id] : undefined;
  const reactionCount = Object.keys(post.reactionsByUser).length;
  const reposted = currentUser ? post.repostUserIds.includes(currentUser.id) : false;

  const isOwner = currentUser?.id === post.authorId;

  const handleReact = async (kind: ReactionKind) => {
    await apiFetch(`/api/posts/${post.id}/react`, {
      method: 'POST',
      body: JSON.stringify({ kind }),
    });
  };

  const handleRepost = async () => {
    await apiFetch(`/api/posts/${post.id}/repost`, { method: 'POST' });
    pushToast(reposted ? 'Removed repost' : 'Reposted to your followers', 'success');
  };

  const handleBookmark = async () => {
    const res = await apiFetch<{ bookmarked: boolean }>(`/api/posts/${post.id}/bookmark`, {
      method: 'POST',
    });
    pushToast(res.bookmarked ? 'Saved to Bookmarks' : 'Removed from Bookmarks', 'info');
  };

  const handleCopyLink = () => {
    const url = `${window.location.origin}/?post=${post.id}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    pushToast('Share link copied to clipboard', 'success');
    setMenuOpen(false);
  };

  const handleVote = async (optionId: string) => {
    await apiFetch(`/api/posts/${post.id}/vote`, {
      method: 'POST',
      body: JSON.stringify({ optionId }),
    });
  };

  const handleAddComment = async (e: React.FormEvent, parentId?: string) => {
    e.preventDefault();
    const text = parentId ? replyText : commentText;
    if (!text.trim()) return;
    await apiFetch(`/api/posts/${post.id}/comments`, {
      method: 'POST',
      body: JSON.stringify({ body: text, parentId }),
    });
    if (parentId) {
      setReplyText('');
      setReplyingToId(null);
    } else {
      setCommentText('');
    }
  };

  const handleDeletePost = async () => {
    setMenuOpen(false);
    await apiFetch(`/api/posts/${post.id}`, { method: 'DELETE' });
    pushToast('Post deleted', 'info');
  };

  const handleBlockAuthor = async () => {
    setMenuOpen(false);
    if (!author) return;
    await apiFetch('/api/social/block', {
      method: 'POST',
      body: JSON.stringify({ targetUserId: author.id }),
    });
    pushToast(`Blocked ${author.displayName}`, 'info');
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/reports', {
      method: 'POST',
      body: JSON.stringify({
        targetType: 'post',
        targetId: post.id,
        reason: reportReason,
        details: reportDetails,
      }),
    });
    setReportModalOpen(false);
    setReportDetails('');
    pushToast('Report submitted to moderation queue.', 'success');
  };

  const bodyNeedsTruncate = post.body.length > 280;
  const visibleBody =
    expanded || !bodyNeedsTruncate ? post.body : `${post.body.slice(0, 280).trim()}...`;

  const totalPollVotes = (post.pollOptions ?? []).reduce((sum, o) => sum + o.voterIds.length, 0);

  return (
    <article className="rounded-2xl bg-[#141418] border border-[#272730] p-4 sm:p-5 space-y-3.5">
      {/* Author Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <button
            onClick={() => author && openProfile(author.id)}
            className="shrink-0 cursor-pointer"
          >
            <Avatar user={author} size="md" showOnline />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                onClick={() => author && openProfile(author.id)}
                className="font-display text-sm font-semibold text-white hover:underline cursor-pointer"
              >
                {author?.displayName || 'Scholar'}
              </button>
              <VerifiedIcon verified={author?.verified} />
              <span className="text-xs text-zinc-500">@{author?.username}</span>
            </div>

            {/* Unboxed Metadata Line (Zero-pill discipline) */}
            <div className="text-xs text-zinc-400 flex items-center gap-1.5 flex-wrap mt-0.5">
              {author?.institutionName && <span>{author.institutionName}</span>}
              <span aria-hidden="true">·</span>
              <span>{formatRelativeTime(post.createdAt)}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 capitalize">
                {post.audience === 'public' ? (
                  <Globe className="w-3 h-3" />
                ) : post.audience === 'group' ? (
                  <Users className="w-3 h-3" />
                ) : (
                  <Lock className="w-3 h-3" />
                )}
                <span>{group ? group.name : post.audience}</span>
              </span>
              {post.category && (
                <>
                  <span aria-hidden="true">·</span>
                  <span style={{ color: 'var(--fc-accent)' }}>{post.category}</span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* More Menu */}
        <div className="relative">
          <button
            onClick={() => setMenuOpen((v) => !v)}
            aria-label={`More actions for post by ${author?.displayName}`}
            className="min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-[#1F1F27] cursor-pointer"
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>

          {menuOpen && (
            <div className="absolute right-0 top-10 w-48 rounded-xl bg-[#1B1B22] border border-[#2F2F3B] shadow-2xl py-1.5 z-20 text-xs">
              <button
                onClick={handleCopyLink}
                className="w-full px-3.5 py-2 text-left text-zinc-200 hover:bg-[#25252F] flex items-center gap-2 cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Copy share link</span>
              </button>

              {isOwner && (
                <>
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      setEditingPost(post);
                      setComposerOpen(true);
                    }}
                    className="w-full px-3.5 py-2 text-left text-zinc-200 hover:bg-[#25252F] flex items-center gap-2 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Edit post</span>
                  </button>
                  <button
                    onClick={handleDeletePost}
                    className="w-full px-3.5 py-2 text-left text-red-400 hover:bg-[#25252F] flex items-center gap-2 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete post</span>
                  </button>
                </>
              )}

              {!isOwner && (
                <>
                  {onHide && (
                    <button
                      onClick={() => {
                        setMenuOpen(false);
                        onHide(post.id);
                      }}
                      className="w-full px-3.5 py-2 text-left text-zinc-200 hover:bg-[#25252F] flex items-center gap-2 cursor-pointer"
                    >
                      <ShieldAlert className="w-3.5 h-3.5" />
                      <span>Hide post</span>
                    </button>
                  )}
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      setReportModalOpen(true);
                    }}
                    className="w-full px-3.5 py-2 text-left text-amber-400 hover:bg-[#25252F] flex items-center gap-2 cursor-pointer"
                  >
                    <Flag className="w-3.5 h-3.5" />
                    <span>Report content</span>
                  </button>
                  <button
                    onClick={handleBlockAuthor}
                    className="w-full px-3.5 py-2 text-left text-red-400 hover:bg-[#25252F] flex items-center gap-2 cursor-pointer"
                  >
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span>Block @{author?.username}</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Group attribution if inside group */}
      {group && (
        <button
          onClick={() => openGroup(group.id)}
          className="text-xs font-medium hover:underline cursor-pointer block"
          style={{ color: 'var(--fc-accent)' }}
        >
          Posted in {group.name}
        </button>
      )}

      {/* Article / Question / Poll Title */}
      {post.title && (
        <div className="space-y-1">
          {post.type === 'article' ? (
            <button
              onClick={() => setReadingArticle(post)}
              className="font-display text-lg sm:text-xl font-bold text-white hover:underline text-left cursor-pointer"
            >
              {post.title}
            </button>
          ) : (
            <h3 className="font-display text-base sm:text-lg font-bold text-white">
              {post.title}
            </h3>
          )}
          {post.subtitle && <p className="text-xs sm:text-sm text-zinc-400">{post.subtitle}</p>}
        </div>
      )}

      {/* Body Text */}
      {post.body && (
        <div className="text-sm sm:text-[15px] text-zinc-200 leading-relaxed whitespace-pre-wrap">
          {visibleBody}
          {bodyNeedsTruncate && (
            <button
              onClick={() => setExpanded((v) => !v)}
              className="ml-1.5 text-xs font-semibold hover:underline cursor-pointer"
              style={{ color: 'var(--fc-accent)' }}
            >
              {expanded ? 'Show less' : 'Read more'}
            </button>
          )}
        </div>
      )}

      {/* Long-form Article Cover Preview */}
      {post.type === 'article' && post.coverImage && (
        <button
          onClick={() => setReadingArticle(post)}
          className="block w-full rounded-xl overflow-hidden border border-[#272730] relative group cursor-pointer text-left"
        >
          <img
            src={post.coverImage}
            alt={post.title || 'Article cover'}
            referrerPolicy="no-referrer"
            className="w-full h-52 sm:h-64 object-cover group-hover:scale-[1.01] transition-transform"
          />
          <div className="absolute inset-x-0 bottom-0 p-4 bg-gradient-to-t from-black/85 via-black/45 to-transparent flex items-end justify-between">
            <span className="text-xs font-semibold text-white">Read full article</span>
            <ExternalLink className="w-4 h-4 text-zinc-200" />
          </div>
        </button>
      )}

      {/* Media Gallery */}
      {post.mediaUrls.length > 0 && (
        <div
          className={`grid gap-2 ${
            post.mediaUrls.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
          }`}
        >
          {post.mediaUrls.map((url, idx) => (
            <div
              key={`${post.id}-media-${idx}`}
              className="rounded-xl overflow-hidden border border-[#272730] bg-[#101014]"
            >
              <img
                src={url}
                alt={`Attachment ${idx + 1} by ${author?.displayName}`}
                referrerPolicy="no-referrer"
                className="w-full max-h-80 object-cover"
              />
            </div>
          ))}
        </div>
      )}

      {/* Document Attachment */}
      {post.documentAttachment && (
        <div className="p-3.5 rounded-xl bg-[#191920] border border-[#272730] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <FileText className="w-5 h-5 shrink-0" style={{ color: 'var(--fc-accent)' }} />
            <div className="min-w-0">
              <div className="text-sm font-medium text-white truncate">
                {post.documentAttachment.name}
              </div>
              <div className="text-xs text-zinc-400">
                {post.documentAttachment.fileType} · {post.documentAttachment.sizeLabel}
              </div>
            </div>
          </div>
          <span className="text-xs font-medium text-zinc-400 shrink-0">Attached</span>
        </div>
      )}

      {/* Interactive Poll */}
      {post.pollOptions && post.pollOptions.length > 0 && (
        <div className="space-y-2 pt-1">
          {post.pollOptions.map((opt) => {
            const pct =
              totalPollVotes > 0 ? Math.round((opt.voterIds.length / totalPollVotes) * 100) : 0;
            const voted = currentUser ? opt.voterIds.includes(currentUser.id) : false;
            return (
              <button
                key={opt.id}
                onClick={() => handleVote(opt.id)}
                className={`w-full relative overflow-hidden rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                  voted ? 'border-[var(--fc-accent)]' : 'border-[#272730] hover:border-zinc-600'
                }`}
              >
                <div
                  className="absolute inset-y-0 left-0 bg-[var(--fc-accent-soft)] transition-all"
                  style={{ width: `${pct}%` }}
                />
                <div className="relative flex items-center justify-between text-xs sm:text-sm">
                  <span className="font-medium text-white">{opt.text}</span>
                  <span className="font-mono-num text-zinc-300 font-semibold">{pct}%</span>
                </div>
              </button>
            );
          })}
          <div className="text-xs text-zinc-500 tabular-nums">{totalPollVotes} votes</div>
        </div>
      )}

      {/* Topic Hashtags as unboxed clean text */}
      {post.topicTags.length > 0 && (
        <div className="text-xs text-zinc-400 flex flex-wrap gap-x-2.5 gap-y-1">
          {post.topicTags.map((tag) => (
            <span key={tag} style={{ color: 'var(--fc-accent)' }}>
              #{tag}
            </span>
          ))}
        </div>
      )}

      {/* Action Bar */}
      <div className="pt-2 border-t border-[#272730] flex items-center justify-between gap-2 text-xs text-zinc-400">
        <div className="flex items-center gap-1 sm:gap-2">
          <button
            onClick={() => handleReact('like')}
            className={`min-h-[36px] px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              myReaction ? 'text-white bg-[var(--fc-accent-soft)]' : 'hover:bg-[#1C1C23] hover:text-zinc-200'
            }`}
          >
            <Heart
              className="w-4 h-4"
              style={myReaction ? { color: 'var(--fc-accent)', fill: 'var(--fc-accent)' } : undefined}
            />
            <span className="tabular-nums">
              {t('feed.actionLike')} {reactionCount > 0 ? `(${reactionCount})` : ''}
            </span>
          </button>

          <button
            onClick={() => handleReact('insightful')}
            title="Mark Insightful"
            className={`min-h-[36px] px-2 py-1.5 rounded-lg inline-flex items-center gap-1 transition-colors cursor-pointer ${
              myReaction === 'insightful' ? 'text-amber-300 bg-[#221D14]' : 'hover:bg-[#1C1C23] hover:text-zinc-200'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Insightful</span>
          </button>

          <button
            onClick={() => setCommentsOpen((v) => !v)}
            className="min-h-[36px] px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1.5 hover:bg-[#1C1C23] hover:text-zinc-200 transition-colors cursor-pointer"
          >
            <MessageCircle className="w-4 h-4" />
            <span className="tabular-nums">
              {t('feed.actionComment')} {postComments.length > 0 ? `(${postComments.length})` : ''}
            </span>
          </button>

          <button
            onClick={handleRepost}
            className={`min-h-[36px] px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              reposted ? 'text-emerald-400 bg-[#122019]' : 'hover:bg-[#1C1C23] hover:text-zinc-200'
            }`}
          >
            <Repeat2 className="w-4 h-4" />
            <span className="tabular-nums">
              {t('feed.actionRepost')} {post.repostUserIds.length > 0 ? `(${post.repostUserIds.length})` : ''}
            </span>
          </button>
        </div>

        <button
          onClick={handleBookmark}
          aria-label="Bookmark post"
          className={`min-h-[36px] px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
            isBookmarked ? 'text-white bg-[#23232D]' : 'hover:bg-[#1C1C23] hover:text-zinc-200'
          }`}
        >
          <Bookmark
            className="w-4 h-4"
            style={isBookmarked ? { color: 'var(--fc-accent)', fill: 'var(--fc-accent)' } : undefined}
          />
          <span className="hidden sm:inline">{t('feed.actionSave')}</span>
        </button>
      </div>

      {/* Threaded Comments Section */}
      {commentsOpen && (
        <div className="pt-3 border-t border-[#272730] space-y-3">
          <form onSubmit={(e) => handleAddComment(e)} className="flex gap-2">
            <input
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder="Write a comment or @mention a scholar..."
              className="flex-1 px-3 py-2 rounded-xl bg-[#0F0F13] border border-[#272730] text-xs sm:text-sm text-white"
            />
            <button
              type="submit"
              aria-label="Send comment"
              className="px-3.5 py-2 rounded-xl text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              style={{ backgroundColor: 'var(--fc-accent)' }}
            >
              <Send className="w-3.5 h-3.5" />
              <span>Reply</span>
            </button>
          </form>

          {topComments.length === 0 ? (
            <p className="text-xs text-zinc-500">No comments yet. Start the academic discussion.</p>
          ) : (
            <div className="space-y-3">
              {topComments.map((c) => {
                const cAuthor = usersById.get(c.authorId);
                const replies = repliesByParent.get(c.id) ?? [];
                return (
                  <div key={c.id} className="space-y-2">
                    <div className="p-3 rounded-xl bg-[#191920] border border-[#272730] space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <div className="flex items-center gap-1.5 font-semibold text-white">
                          <span>{cAuthor?.displayName}</span>
                          <VerifiedIcon verified={cAuthor?.verified} />
                          <span className="font-normal text-zinc-500">
                            · {formatRelativeTime(c.createdAt)}
                          </span>
                        </div>
                        <button
                          onClick={() =>
                            setReplyingToId((curr) => (curr === c.id ? null : c.id))
                          }
                          className="text-xs font-medium hover:underline cursor-pointer"
                          style={{ color: 'var(--fc-accent)' }}
                        >
                          Reply
                        </button>
                      </div>
                      <p className="text-xs sm:text-sm text-zinc-200">{c.body}</p>
                    </div>

                    {replyingToId === c.id && (
                      <form
                        onSubmit={(e) => handleAddComment(e, c.id)}
                        className="ml-6 flex gap-2"
                      >
                        <input
                          value={replyText}
                          onChange={(e) => setReplyText(e.target.value)}
                          placeholder={`Reply to ${cAuthor?.displayName}...`}
                          className="flex-1 px-3 py-1.5 rounded-lg bg-[#0F0F13] border border-[#272730] text-xs text-white"
                        />
                        <button
                          type="submit"
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white cursor-pointer"
                          style={{ backgroundColor: 'var(--fc-accent)' }}
                        >
                          Send
                        </button>
                      </form>
                    )}

                    {replies.map((r) => {
                      const rAuthor = usersById.get(r.authorId);
                      return (
                        <div
                          key={r.id}
                          className="ml-6 p-2.5 rounded-xl bg-[#16161C] border border-[#272730] flex items-start gap-2"
                        >
                          <CornerDownRight className="w-3.5 h-3.5 text-zinc-500 mt-1 shrink-0" />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-white">
                              {rAuthor?.displayName}{' '}
                              <span className="font-normal text-zinc-500">
                                · {formatRelativeTime(r.createdAt)}
                              </span>
                            </div>
                            <p className="text-xs text-zinc-300 mt-0.5">{r.body}</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Report Modal */}
      {reportModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitReport}
            className="w-full max-w-md rounded-2xl bg-[#141418] border border-[#272730] p-5 space-y-4"
          >
            <h3 className="font-display text-base font-bold text-white">Report Content</h3>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Reason</label>
              <select
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-sm text-white"
              >
                <option>Misleading or inaccurate information</option>
                <option>Harassment or abusive conduct</option>
                <option>Spam or unsolicited promotion</option>
                <option>Plagiarism or unauthorized exam leakage</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Details (optional)</label>
              <textarea
                rows={3}
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-sm text-white"
                placeholder="Provide brief context for moderators..."
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReportModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-[#272730] text-xs text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg text-xs font-semibold text-white"
                style={{ backgroundColor: 'var(--fc-accent)' }}
              >
                Submit Report
              </button>
            </div>
          </form>
        </div>
      )}
    </article>
  );
}
