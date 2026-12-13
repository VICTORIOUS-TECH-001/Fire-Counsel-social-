import React, { useEffect, useMemo, useState } from 'react';
import {
  BellOff,
  CheckCheck,
  ImagePlus,
  MessageSquarePlus,
  Pencil,
  Reply,
  Search,
  Send,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../AppContext';
import type { Message } from '../../shared/types';
import { Avatar } from './Avatar';

export function MessagesView() {
  const {
    data,
    currentUser,
    selectedConversationId,
    openConversation,
    apiFetch,
    t,
    pushToast,
  } = useApp();

  const [searchText, setSearchText] = useState('');
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editingMsg, setEditingMsg] = useState<Message | null>(null);
  const [newChatOpen, setNewChatOpen] = useState(false);

  const conversations = useMemo(() => {
    if (!data) return [];
    return [...data.conversations].sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  }, [data]);

  const activeConv = useMemo(() => {
    if (!conversations.length) return null;
    return (
      conversations.find((c) => c.id === selectedConversationId) ?? conversations[0]
    );
  }, [conversations, selectedConversationId]);

  useEffect(() => {
    if (activeConv && currentUser) {
      const hasUnread = (data?.messages ?? []).some(
        (m) =>
          m.conversationId === activeConv.id &&
          m.senderId !== currentUser.id &&
          !m.readBy.includes(currentUser.id)
      );
      if (hasUnread) {
        apiFetch(`/api/conversations/${activeConv.id}/read`, { method: 'POST' }).catch(() => {});
      }
    }
  }, [activeConv?.id]);

  if (!data || !currentUser) return null;

  const userMap = new Map(data.users.map((u) => [u.id, u]));

  const getConvDisplay = (conv: typeof conversations[number]) => {
    if (conv.isGroup) {
      return {
        name: conv.title || 'Group Chat',
        subtitle: `${conv.participantIds.length} participants`,
        otherUser: null,
      };
    }
    const otherId = conv.participantIds.find((id) => id !== currentUser.id);
    const other = otherId ? userMap.get(otherId) : undefined;
    return {
      name: other?.displayName || 'Conversation',
      subtitle: other?.isOnline && other.privacy.showOnlineStatus ? 'Online' : other?.institutionName || '',
      otherUser: other ?? null,
    };
  };

  const filteredConversations = conversations.filter((c) => {
    if (!searchText.trim()) return true;
    return getConvDisplay(c).name.toLowerCase().includes(searchText.trim().toLowerCase());
  });

  const activeMessages = activeConv
    ? data.messages.filter((m) => m.conversationId === activeConv.id)
    : [];

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConv || !draft.trim()) return;

    if (editingMsg) {
      await apiFetch(`/api/messages/${editingMsg.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ body: draft }),
      });
      setEditingMsg(null);
      setDraft('');
      return;
    }

    await apiFetch(`/api/conversations/${activeConv.id}/messages`, {
      method: 'POST',
      body: JSON.stringify({
        body: draft,
        replyToId: replyTo?.id,
      }),
    });
    setDraft('');
    setReplyTo(null);
  };

  const handleImageAttach = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeConv) return;
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result === 'string') {
        await apiFetch(`/api/conversations/${activeConv.id}/messages`, {
          method: 'POST',
          body: JSON.stringify({
            body: `Shared image: ${file.name}`,
            attachment: { kind: 'image', name: file.name, url: reader.result },
          }),
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const startDirectChat = async (recipientId: string) => {
    const res = await apiFetch<{ conversation: { id: string } }>('/api/conversations', {
      method: 'POST',
      body: JSON.stringify({ recipientId }),
    });
    setNewChatOpen(false);
    openConversation(res.conversation.id);
  };

  const activeMeta = activeConv ? getConvDisplay(activeConv) : null;
  const isMuted = activeConv ? activeConv.mutedBy.includes(currentUser.id) : false;

  return (
    <div className="max-w-6xl mx-auto">
      <div className="rounded-2xl bg-[#141418] border border-[#272730] overflow-hidden grid grid-cols-1 md:grid-cols-12 min-h-[70vh]">
        {/* Inbox Sidebar */}
        <div className="md:col-span-4 border-b md:border-b-0 md:border-r border-[#272730] flex flex-col">
          <div className="p-4 border-b border-[#272730] space-y-3">
            <div className="flex items-center justify-between">
              <h1 className="font-display text-lg font-bold text-white">{t('messages.title')}</h1>
              <button
                onClick={() => setNewChatOpen(true)}
                aria-label="Start new conversation"
                className="p-2 rounded-lg text-white cursor-pointer"
                style={{ backgroundColor: 'var(--fc-accent)' }}
              >
                <MessageSquarePlus className="w-4 h-4" />
              </button>
            </div>
            <div className="relative">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder={t('messages.searchPlaceholder')}
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#1B1B22] border border-[#272730] text-xs text-white"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-[#272730]">
            {filteredConversations.map((conv) => {
              const meta = getConvDisplay(conv);
              const convMsgs = data.messages.filter((m) => m.conversationId === conv.id);
              const lastMsg = convMsgs[convMsgs.length - 1];
              const unread = convMsgs.filter(
                (m) => m.senderId !== currentUser.id && !m.readBy.includes(currentUser.id)
              ).length;
              const selected = activeConv?.id === conv.id;

              return (
                <button
                  key={conv.id}
                  onClick={() => openConversation(conv.id)}
                  className={`w-full p-3.5 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                    selected ? 'bg-[#1D1D25]' : 'hover:bg-[#18181F]'
                  }`}
                >
                  {conv.isGroup ? (
                    <div className="w-10 h-10 rounded-full bg-[#24242F] border border-[#323240] flex items-center justify-center shrink-0">
                      <Users className="w-4 h-4" style={{ color: 'var(--fc-accent)' }} />
                    </div>
                  ) : (
                    <Avatar user={meta.otherUser} size="md" showOnline />
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-white truncate">{meta.name}</span>
                      {unread > 0 && (
                        <span
                          className="px-1.5 py-0.5 rounded-full text-[10px] font-bold text-white tabular-nums"
                          style={{ backgroundColor: 'var(--fc-accent)' }}
                        >
                          {unread}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-zinc-400 truncate mt-0.5">
                      {lastMsg ? lastMsg.body : meta.subtitle}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Conversation Thread */}
        <div className="md:col-span-8 flex flex-col min-h-[460px]">
          {activeConv && activeMeta ? (
            <>
              <div className="px-5 py-3.5 border-b border-[#272730] flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {activeConv.isGroup ? (
                    <div className="w-9 h-9 rounded-full bg-[#24242F] flex items-center justify-center">
                      <Users className="w-4 h-4" style={{ color: 'var(--fc-accent)' }} />
                    </div>
                  ) : (
                    <Avatar user={activeMeta.otherUser} size="sm" showOnline />
                  )}
                  <div className="min-w-0">
                    <div className="font-display text-sm font-bold text-white truncate">
                      {activeMeta.name}
                    </div>
                    <div className="text-xs text-zinc-400 truncate">{activeMeta.subtitle}</div>
                  </div>
                </div>

                <button
                  onClick={async () => {
                    const res = await apiFetch<{ muted: boolean }>(
                      `/api/conversations/${activeConv.id}/mute`,
                      { method: 'POST' }
                    );
                    pushToast(res.muted ? 'Conversation muted' : 'Conversation unmuted', 'info');
                  }}
                  title={isMuted ? 'Unmute conversation' : 'Mute conversation'}
                  className={`p-2 rounded-lg border border-[#272730] text-xs inline-flex items-center gap-1.5 cursor-pointer ${
                    isMuted ? 'text-amber-400' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <BellOff className="w-4 h-4" />
                  <span className="hidden sm:inline">{isMuted ? 'Muted' : 'Mute'}</span>
                </button>
              </div>

              <div className="flex-1 p-4 sm:p-5 overflow-y-auto space-y-3 max-h-[52vh]">
                {activeMessages.map((msg) => {
                  const isMine = msg.senderId === currentUser.id;
                  const sender = userMap.get(msg.senderId);
                  const quoted = msg.replyToId
                    ? activeMessages.find((m) => m.id === msg.replyToId)
                    : undefined;

                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                    >
                      {!isMine && activeConv.isGroup && (
                        <span className="text-[11px] text-zinc-500 mb-1 ml-1">
                          {sender?.displayName}
                        </span>
                      )}

                      <div
                        className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm space-y-1.5 ${
                          isMine
                            ? 'text-white'
                            : 'bg-[#1C1C24] border border-[#2A2A35] text-zinc-100'
                        }`}
                        style={isMine ? { backgroundColor: 'var(--fc-accent-hover)' } : undefined}
                      >
                        {quoted && (
                          <div className="p-2 rounded-lg bg-black/25 text-xs opacity-90 border-b border-white/10">
                            Replying to: {quoted.body}
                          </div>
                        )}

                        {msg.attachment?.kind === 'image' && (
                          <img
                            src={msg.attachment.url}
                            alt={msg.attachment.name}
                            className="rounded-xl max-h-48 object-cover mb-1"
                          />
                        )}

                        <p className={msg.deleted ? 'italic opacity-70' : ''}>{msg.body}</p>

                        <div className="flex items-center justify-between gap-3 text-[10px] opacity-80 pt-0.5">
                          <span className="tabular-nums">
                            {new Date(msg.createdAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                            {msg.editedAt ? ' · edited' : ''}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {!msg.deleted && (
                              <button
                                onClick={() => setReplyTo(msg)}
                                aria-label="Reply to message"
                                className="hover:opacity-100 cursor-pointer"
                              >
                                <Reply className="w-3 h-3" />
                              </button>
                            )}
                            {isMine && !msg.deleted && (
                              <>
                                <button
                                  onClick={() => {
                                    setEditingMsg(msg);
                                    setDraft(msg.body);
                                  }}
                                  aria-label="Edit message"
                                  className="cursor-pointer"
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                                <button
                                  onClick={() =>
                                    apiFetch(`/api/messages/${msg.id}`, {
                                      method: 'PATCH',
                                      body: JSON.stringify({ deleted: true }),
                                    })
                                  }
                                  aria-label="Delete message"
                                  className="cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </>
                            )}
                            {isMine && <CheckCheck className="w-3 h-3" />}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Reply / Edit Banner */}
              {(replyTo || editingMsg) && (
                <div className="px-4 py-2 bg-[#1B1B22] border-t border-[#272730] flex items-center justify-between text-xs text-zinc-300">
                  <span className="truncate">
                    {editingMsg ? `Editing: ${editingMsg.body}` : `Replying to: ${replyTo?.body}`}
                  </span>
                  <button
                    onClick={() => {
                      setReplyTo(null);
                      setEditingMsg(null);
                      setDraft('');
                    }}
                    className="text-zinc-400 hover:text-white"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Message Composer */}
              <form
                onSubmit={handleSendMessage}
                className="p-3.5 border-t border-[#272730] flex items-center gap-2"
              >
                <label className="p-2.5 rounded-xl border border-[#272730] bg-[#1B1B22] text-zinc-400 hover:text-white cursor-pointer">
                  <ImagePlus className="w-4 h-4" />
                  <input type="file" accept="image/*" onChange={handleImageAttach} className="hidden" />
                </label>
                <input
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={t('messages.inputPlaceholder')}
                  className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#0F0F13] border border-[#272730] text-sm text-white outline-none focus:border-[var(--fc-accent)]"
                />
                <button
                  type="submit"
                  aria-label="Send message"
                  className="px-4 py-2.5 rounded-xl text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  style={{ backgroundColor: 'var(--fc-accent)' }}
                >
                  <Send className="w-4 h-4" />
                  <span className="hidden sm:inline">{editingMsg ? 'Update' : 'Send'}</span>
                </button>
              </form>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center p-8 text-sm text-zinc-400">
              Select a conversation or start a new direct chat.
            </div>
          )}
        </div>
      </div>

      {/* Start New Chat Modal */}
      {newChatOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#141418] border border-[#272730] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-white">New Direct Message</h2>
              <button onClick={() => setNewChatOpen(false)} className="text-zinc-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {data.users
                .filter((u) => u.id !== currentUser.id)
                .map((u) => (
                  <button
                    key={u.id}
                    onClick={() => startDirectChat(u.id)}
                    className="w-full p-3 rounded-xl bg-[#191920] border border-[#272730] hover:border-[var(--fc-accent)] flex items-center gap-3 text-left cursor-pointer"
                  >
                    <Avatar user={u} size="sm" showOnline />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-white truncate">{u.displayName}</div>
                      <div className="text-xs text-zinc-400 truncate">{u.institutionName}</div>
                    </div>
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
