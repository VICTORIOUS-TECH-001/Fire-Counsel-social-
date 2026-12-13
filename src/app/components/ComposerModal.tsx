import React, { useEffect, useState } from 'react';
import {
  Bold,
  Eye,
  FileText,
  Heading2,
  ImagePlus,
  Italic,
  List,
  Quote,
  X,
} from 'lucide-react';
import { useApp } from '../AppContext';
import type { AudienceType, PostType } from '../../shared/types';

export function ComposerModal() {
  const {
    data,
    currentUser,
    composerOpen,
    setComposerOpen,
    editingPost,
    setEditingPost,
    apiFetch,
    t,
    pushToast,
  } = useApp();

  const [postType, setPostType] = useState<PostType>('post');
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [body, setBody] = useState('');
  const [category, setCategory] = useState('Constitutional Law');
  const [tagsInput, setTagsInput] = useState('LegalResearch');
  const [references, setReferences] = useState('');
  const [audience, setAudience] = useState<AudienceType>('public');
  const [groupId, setGroupId] = useState('');
  const [mediaUrls, setMediaUrls] = useState<string[]>([]);
  const [docName, setDocName] = useState('');
  const [pollOptions, setPollOptions] = useState(['', '']);
  const [previewMode, setPreviewMode] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (editingPost) {
      setPostType(editingPost.type);
      setTitle(editingPost.title || '');
      setSubtitle(editingPost.subtitle || '');
      setBody(editingPost.body || '');
      setCategory(editingPost.category || 'Academic Discussion');
      setTagsInput(editingPost.topicTags.join(', '));
      setReferences(editingPost.references || '');
      setAudience(editingPost.audience);
      setGroupId(editingPost.groupId || '');
      setMediaUrls(editingPost.mediaUrls || []);
    } else {
      setPostType('post');
      setTitle('');
      setSubtitle('');
      setBody('');
      setCategory('Constitutional Law');
      setTagsInput('LegalResearch');
      setReferences('');
      setAudience('public');
      setGroupId('');
      setMediaUrls([]);
      setDocName('');
      setPollOptions(['', '']);
    }
    setPreviewMode(false);
  }, [editingPost, composerOpen]);

  if (!composerOpen || !currentUser) return null;

  const myGroups = (data?.groups ?? []).filter((g) => g.memberIds.includes(currentUser.id));

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      pushToast('Please select a valid image file.', 'error');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      pushToast('Image must be under 4 MB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setMediaUrls((prev) => [...prev, reader.result as string].slice(0, 4));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleDocAttach = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setDocName(`${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB)`);
  };

  const insertFormat = (snippet: string) => {
    setBody((prev) => `${prev}${prev && !prev.endsWith('\n') ? '\n' : ''}${snippet}`);
  };

  const handleSubmit = async (status: 'published' | 'draft') => {
    if (!body.trim() && !title.trim()) {
      pushToast('Write content or a title before saving.', 'error');
      return;
    }
    setSaving(true);
    try {
      const topicTags = tagsInput
        .split(',')
        .map((s) => s.trim().replace(/^#/, ''))
        .filter(Boolean);

      if (editingPost) {
        await apiFetch(`/api/posts/${editingPost.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            title: title || undefined,
            subtitle: subtitle || undefined,
            body,
            category,
            references: references || undefined,
            audience,
            status,
            topicTags,
          }),
        });
        pushToast('Post updated.', 'success');
      } else {
        await apiFetch('/api/posts', {
          method: 'POST',
          body: JSON.stringify({
            type: postType,
            title: title || undefined,
            subtitle: subtitle || undefined,
            body,
            coverImage: postType === 'article' ? mediaUrls[0] : undefined,
            mediaUrls: postType === 'article' ? mediaUrls.slice(1) : mediaUrls,
            documentAttachment: docName
              ? {
                  name: docName.split(' (')[0],
                  fileType: 'Document',
                  sizeLabel: docName.match(/\(([^)]+)\)/)?.[1] || 'PDF',
                }
              : undefined,
            references: references || undefined,
            topicTags,
            category,
            groupId: audience === 'group' ? groupId : undefined,
            audience,
            pollOptions: postType === 'poll' ? pollOptions : undefined,
            status,
          }),
        });
        pushToast(
          status === 'draft' ? 'Saved to your Drafts' : 'Published to Fire Counsel',
          'success'
        );
      }
      setEditingPost(null);
      setComposerOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-label="Create post or article"
        className="w-full max-w-2xl rounded-2xl bg-[#141418] border border-[#272730] flex flex-col max-h-[92vh]"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#272730] flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-white">
            {editingPost ? 'Edit Publication' : t('composer.modalTitle')}
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPreviewMode((v) => !v)}
              className="px-3 py-1.5 rounded-lg border border-[#272730] text-xs font-medium text-zinc-300 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>{previewMode ? 'Edit' : 'Preview'}</span>
            </button>
            <button
              onClick={() => setComposerOpen(false)}
              aria-label="Close composer"
              className="p-1.5 rounded-lg text-zinc-400 hover:text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {!editingPost && (
            <div className="grid grid-cols-4 gap-1.5 p-1 rounded-xl bg-[#1B1B22] border border-[#272730]">
              {(
                [
                  { id: 'post', label: 'Post' },
                  { id: 'article', label: 'Article' },
                  { id: 'question', label: 'Question' },
                  { id: 'poll', label: 'Poll' },
                ] as { id: PostType; label: string }[]
              ).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setPostType(mode.id)}
                  className={`py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    postType === mode.id
                      ? 'bg-[#282833] text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>
          )}

          {previewMode ? (
            <div className="p-5 rounded-xl bg-[#0F0F13] border border-[#272730] space-y-3">
              {title && <h3 className="font-display text-xl font-bold text-white">{title}</h3>}
              {subtitle && <p className="text-sm text-zinc-400">{subtitle}</p>}
              <div className="text-sm text-zinc-200 whitespace-pre-wrap leading-relaxed">
                {body || 'Nothing written yet.'}
              </div>
              {references && (
                <div className="pt-3 border-t border-[#272730] text-xs text-zinc-400 whitespace-pre-wrap">
                  <strong className="text-zinc-200 block mb-1">References:</strong>
                  {references}
                </div>
              )}
            </div>
          ) : (
            <>
              {(postType === 'article' || postType === 'question' || postType === 'poll') && (
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    postType === 'article'
                      ? 'Article headline...'
                      : postType === 'question'
                        ? 'Your academic or legal question...'
                        : 'Poll question...'
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#1B1B22] border border-[#272730] text-sm font-semibold text-white"
                />
              )}

              {postType === 'article' && (
                <input
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  placeholder="Optional subtitle or abstract..."
                  className="w-full px-3.5 py-2 rounded-xl bg-[#1B1B22] border border-[#272730] text-sm text-zinc-200"
                />
              )}

              {/* Formatting Bar */}
              <div className="space-y-2">
                <div className="flex items-center gap-1 border border-[#272730] rounded-t-xl bg-[#191920] px-2 py-1.5">
                  <button
                    type="button"
                    onClick={() => insertFormat('## Heading\n')}
                    aria-label="Heading"
                    className="p-1.5 rounded hover:bg-[#272730] text-zinc-300 cursor-pointer"
                  >
                    <Heading2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => insertFormat('**bold text**')}
                    aria-label="Bold"
                    className="p-1.5 rounded hover:bg-[#272730] text-zinc-300 cursor-pointer"
                  >
                    <Bold className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => insertFormat('_italic emphasis_')}
                    aria-label="Italic"
                    className="p-1.5 rounded hover:bg-[#272730] text-zinc-300 cursor-pointer"
                  >
                    <Italic className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => insertFormat('• Key point')}
                    aria-label="Bullet list"
                    className="p-1.5 rounded hover:bg-[#272730] text-zinc-300 cursor-pointer"
                  >
                    <List className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => insertFormat('> Citation or quotation')}
                    aria-label="Quote"
                    className="p-1.5 rounded hover:bg-[#272730] text-zinc-300 cursor-pointer"
                  >
                    <Quote className="w-4 h-4" />
                  </button>
                </div>
                <textarea
                  rows={postType === 'article' ? 8 : 5}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Share your ideas, case commentary, research insights, or ask a question..."
                  className="w-full p-3.5 rounded-b-xl bg-[#0F0F13] border border-t-0 border-[#272730] text-sm text-white leading-relaxed outline-none"
                />
              </div>

              {/* Poll Options */}
              {postType === 'poll' && (
                <div className="space-y-2">
                  <div className="text-xs font-medium text-zinc-400">Poll Options</div>
                  {pollOptions.map((opt, idx) => (
                    <input
                      key={idx}
                      value={opt}
                      onChange={(e) => {
                        const copy = [...pollOptions];
                        copy[idx] = e.target.value;
                        setPollOptions(copy);
                      }}
                      placeholder={`Option ${idx + 1}`}
                      className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-sm text-white"
                    />
                  ))}
                  {pollOptions.length < 4 && (
                    <button
                      type="button"
                      onClick={() => setPollOptions((p) => [...p, ''])}
                      className="text-xs font-medium hover:underline cursor-pointer"
                      style={{ color: 'var(--fc-accent)' }}
                    >
                      + Add another option
                    </button>
                  )}
                </div>
              )}

              {postType === 'article' && (
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">
                    {t('composer.articleReferencesLabel')}
                  </label>
                  <textarea
                    rows={2}
                    value={references}
                    onChange={(e) => setReferences(e.target.value)}
                    placeholder="List statutes, cases, or academic papers..."
                    className="w-full px-3 py-2 rounded-xl bg-[#1B1B22] border border-[#272730] text-xs text-zinc-200"
                  />
                </div>
              )}

              {/* Media Previews */}
              {mediaUrls.length > 0 && (
                <div className="grid grid-cols-2 gap-2">
                  {mediaUrls.map((url, idx) => (
                    <div key={idx} className="relative rounded-xl overflow-hidden border border-[#272730]">
                      <img src={url} alt="Upload preview" className="w-full h-32 object-cover" />
                      <button
                        type="button"
                        onClick={() => setMediaUrls((prev) => prev.filter((_, i) => i !== idx))}
                        aria-label="Remove image"
                        className="absolute top-1.5 right-1.5 p-1 rounded-full bg-black/75 text-white"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {docName && (
                <div className="p-2.5 rounded-xl bg-[#191920] border border-[#272730] flex items-center justify-between text-xs text-zinc-200">
                  <span className="flex items-center gap-2 truncate">
                    <FileText className="w-4 h-4" style={{ color: 'var(--fc-accent)' }} />
                    {docName}
                  </span>
                  <button
                    type="button"
                    onClick={() => setDocName('')}
                    className="text-zinc-400 hover:text-white"
                  >
                    Remove
                  </button>
                </div>
              )}

              {/* Attachment & Metadata Controls */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Category</label>
                  <input
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Hashtags</label>
                  <input
                    value={tagsInput}
                    onChange={(e) => setTagsInput(e.target.value)}
                    placeholder="Law, Research"
                    className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Audience</label>
                  <select
                    value={audience}
                    onChange={(e) => setAudience(e.target.value as AudienceType)}
                    className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-xs text-white"
                  >
                    <option value="public">Public</option>
                    <option value="followers">Followers</option>
                    <option value="friends">Friends only</option>
                    {myGroups.length > 0 && <option value="group">Specific Group</option>}
                    <option value="private">Private note</option>
                  </select>
                </div>
              </div>

              {audience === 'group' && myGroups.length > 0 && (
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Select Group</label>
                  <select
                    value={groupId || myGroups[0]?.id}
                    onChange={(e) => setGroupId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#1B1B22] border border-[#272730] text-xs text-white"
                  >
                    {myGroups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <label className="px-3 py-2 rounded-lg border border-[#272730] bg-[#1B1B22] text-xs text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer hover:border-zinc-500">
                  <ImagePlus className="w-4 h-4" style={{ color: 'var(--fc-accent)' }} />
                  <span>Add Image</span>
                  <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
                </label>

                <label className="px-3 py-2 rounded-lg border border-[#272730] bg-[#1B1B22] text-xs text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer hover:border-zinc-500">
                  <FileText className="w-4 h-4 text-zinc-400" />
                  <span>Attach Document</span>
                  <input type="file" onChange={handleDocAttach} className="hidden" />
                </label>
              </div>
            </>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-4 border-t border-[#272730] flex items-center justify-between gap-3">
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSubmit('draft')}
            className="px-4 py-2.5 rounded-xl border border-[#272730] text-xs font-semibold text-zinc-300 hover:text-white cursor-pointer"
          >
            {t('composer.draftBtn')}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSubmit('published')}
            className="px-5 py-2.5 rounded-xl text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
            style={{ backgroundColor: 'var(--fc-accent)' }}
          >
            {saving ? 'Publishing...' : editingPost ? 'Save Changes' : t('composer.publishBtn')}
          </button>
        </div>
      </div>
    </div>
  );
}
