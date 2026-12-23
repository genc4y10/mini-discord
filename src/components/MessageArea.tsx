import { useState, useRef, useEffect, type FormEvent, type KeyboardEvent, type ChangeEvent } from 'react';
import {
  Hash,
  Users,
  Search,
  Paperclip,
  SendHorizontal,
  Smile,
  Reply,
  Pencil,
  Trash2,
  X,
  FileText,
  Download,
  Menu,
  UserPlus,
  Loader2,
  AtSign,
} from 'lucide-react';
import { Avatar } from './Avatar';
import { apiFetch, formatDateDivider, formatFileSize, formatTime } from '../lib/api';
import type { Attachment, Channel, Message, UserProfile } from '../types';

const QUICK_EMOJIS = ['👍', '❤️', '😂', '🎉', '🔥', '👀', '✅', '🙏'];

interface MessageAreaProps {
  token: string;
  currentUser: UserProfile;
  channel: Channel;
  serverName?: string;
  isServerOwner: boolean;
  messages: Message[];
  loadingMessages: boolean;
  typingNames: string[];
  showMembers: boolean;
  onToggleMembers: () => void;
  onOpenMobileNav: () => void;
  onOpenInvite?: () => void;
  onSendMessage: (payload: { content: string; attachment: Attachment | null; replyToId: string | null }) => Promise<void>;
  onEditMessage: (messageId: string, content: string) => Promise<void>;
  onDeleteMessage: (messageId: string) => Promise<void>;
  onToggleReaction: (messageId: string, emoji: string) => Promise<void>;
  onTypingChange: (isTyping: boolean) => void;
}

export function MessageArea({
  token,
  currentUser,
  channel,
  serverName,
  isServerOwner,
  messages,
  loadingMessages,
  typingNames,
  showMembers,
  onToggleMembers,
  onOpenMobileNav,
  onOpenInvite,
  onSendMessage,
  onEditMessage,
  onDeleteMessage,
  onToggleReaction,
  onTypingChange,
}: MessageAreaProps) {
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [pendingAttachment, setPendingAttachment] = useState<Attachment | null>(null);
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [composerError, setComposerError] = useState('');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [reactingMessageId, setReactingMessageId] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const endRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const typingTimerRef = useRef<number | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  // Reset transient state when switching channel
  useEffect(() => {
    setReplyTo(null);
    setPendingAttachment(null);
    setEditingId(null);
    setComposerError('');
    setReactingMessageId(null);
    setSearchOpen(false);
    setSearchQuery('');
  }, [channel.id]);

  // Auto-scroll to latest message when not filtering
  useEffect(() => {
    if (!searchQuery) {
      endRef.current?.scrollIntoView({ behavior: 'auto' });
    }
  }, [messages.length, channel.id, searchQuery]);

  const filteredMessages = searchQuery.trim()
    ? messages.filter((m) => {
        const q = searchQuery.trim().toLowerCase();
        return m.content.toLowerCase().includes(q) || m.authorName.toLowerCase().includes(q);
      })
    : messages;

  function handleDraftChange(val: string) {
    setDraft(val);
    onTypingChange(val.trim().length > 0);
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    typingTimerRef.current = window.setTimeout(() => {
      onTypingChange(false);
    }, 2200);
  }

  async function handleFileSelect(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setComposerError('');
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const data = await apiFetch<{ attachment: Attachment }>('/api/uploads', {
        method: 'POST',
        token,
        body: formData,
      });
      setPendingAttachment(data.attachment);
    } catch (err) {
      setComposerError(err instanceof Error ? err.message : 'Dosya yüklenemedi.');
    } finally {
      setUploading(false);
    }
  }

  async function submitMessage(e?: FormEvent) {
    if (e) e.preventDefault();
    const content = draft.trim();
    if ((!content && !pendingAttachment) || sending || uploading) return;
    setComposerError('');
    setSending(true);
    try {
      await onSendMessage({
        content,
        attachment: pendingAttachment,
        replyToId: replyTo?.id ?? null,
      });
      setDraft('');
      setPendingAttachment(null);
      setReplyTo(null);
      setShowEmojiPicker(false);
      onTypingChange(false);
      inputRef.current?.focus();
    } catch (err) {
      setComposerError(err instanceof Error ? err.message : 'Mesaj gönderilemedi.');
    } finally {
      setSending(false);
    }
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void submitMessage();
    }
  }

  async function saveEdit(messageId: string) {
    const trimmed = editDraft.trim();
    if (!trimmed) return;
    try {
      await onEditMessage(messageId, trimmed);
      setEditingId(null);
      setEditDraft('');
    } catch (err) {
      setComposerError(err instanceof Error ? err.message : 'Mesaj güncellenemedi.');
    }
  }

  return (
    <div className="flex flex-col h-full min-w-0 flex-1 bg-[#1E222B]">
      {/* Channel Top Bar */}
      <header className="min-h-14 shrink-0 px-3 sm:px-4 pt-[env(safe-area-inset-top)] border-b border-[#2B313E] flex items-center justify-between gap-2 sm:gap-4 bg-[#1E222B]">
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileNav}
            aria-label="Menüyü aç"
            className="lg:hidden p-1.5 -ml-1 text-[#9AA4B8] hover:text-white hover:bg-[#252A35] rounded-lg transition-colors shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>
          {channel.type === 'dm' ? (
            <AtSign className="w-5 h-5 text-[#7B879E] shrink-0" />
          ) : (
            <Hash className="w-5 h-5 text-[#7B879E] shrink-0" />
          )}
          <h1 className="text-[15px] font-semibold text-white truncate whitespace-nowrap">
            {channel.name}
          </h1>
          {channel.topic && (
            <span className="hidden md:inline text-xs text-[#7F8B9F] truncate border-l border-[#2B313E] pl-3 ml-1">
              {channel.topic}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {searchOpen ? (
            <div className="flex items-center gap-1.5 px-2.5 py-1 bg-[#111318] border border-[#2B313E] rounded-lg">
              <Search className="w-3.5 h-3.5 text-[#7B879E] shrink-0" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Ara..."
                className="w-24 sm:w-44 bg-transparent text-base sm:text-xs text-white placeholder-[#5F697D] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSearchOpen(false);
                }}
                aria-label="Aramayı kapat"
                className="text-[#7B879E] hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Mesajlarda ara"
              title="Mesajlarda ara"
              className="p-2 text-[#9AA4B8] hover:text-white hover:bg-[#252A35] rounded-lg transition-colors"
            >
              <Search className="w-4 h-4" />
            </button>
          )}

          {channel.type !== 'dm' && onOpenInvite && (
            <button
              type="button"
              onClick={onOpenInvite}
              title="Davet kodu"
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#D1D7E4] hover:text-white bg-[#252A35] hover:bg-[#2E3544] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Davet et</span>
            </button>
          )}

          {channel.type !== 'dm' && (
            <button
              type="button"
              onClick={onToggleMembers}
              aria-label="Üyeleri göster veya gizle"
              title="Üye listesi"
              className={`p-2 rounded-lg transition-colors ${
                showMembers ? 'text-white bg-[#252A35]' : 'text-[#9AA4B8] hover:text-white hover:bg-[#252A35]'
              }`}
            >
              <Users className="w-4 h-4" />
            </button>
          )}
        </div>
      </header>

      {/* Message Timeline */}
      <div className="flex-1 overflow-y-auto overflow-x-hidden chat-scroll px-3 sm:px-6 py-3 sm:py-4">
        {loadingMessages ? (
          <div className="space-y-5 py-4">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex items-start gap-3 animate-pulse">
                <div className="w-9 h-9 rounded-full bg-[#252A35] shrink-0" />
                <div className="space-y-2 flex-1 max-w-md">
                  <div className="h-3 w-32 bg-[#252A35] rounded" />
                  <div className="h-3 w-full bg-[#252A35] rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : filteredMessages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-6 py-12">
            <div className="w-12 h-12 rounded-2xl bg-[#252A35] flex items-center justify-center mb-4">
              {channel.type === 'dm' ? (
                <AtSign className="w-6 h-6 text-[#9AA4B8]" />
              ) : (
                <Hash className="w-6 h-6 text-[#9AA4B8]" />
              )}
            </div>
            <h2 className="text-lg font-semibold text-white mb-1">
              {searchQuery ? 'Eşleşen mesaj bulunamadı' : `${channel.name} kanalına hoş geldin`}
            </h2>
            <p className="text-sm text-[#8F9BB2] max-w-sm">
              {searchQuery
                ? `"${searchQuery}" araması için sonuç yok.`
                : channel.type === 'dm'
                  ? 'İlk mesajı yazarak özel sohbeti başlat.'
                  : `${serverName ? `${serverName} · ` : ''}İlk mesajı göndererek sohbeti başlatabilirsin.`}
            </p>
          </div>
        ) : (
          <div className="space-y-1">
            {filteredMessages.map((msg, idx) => {
              const prev = idx > 0 ? filteredMessages[idx - 1] : null;
              const curDate = formatDateDivider(msg.createdAt);
              const prevDate = prev ? formatDateDivider(prev.createdAt) : null;
              const showDateDivider = curDate !== prevDate;

              const timeDiffMs = prev
                ? new Date(msg.createdAt).getTime() - new Date(prev.createdAt).getTime()
                : Infinity;
              const isGrouped =
                !showDateDivider &&
                !msg.replyPreview &&
                prev &&
                prev.authorId === msg.authorId &&
                timeDiffMs < 5 * 60 * 1000;

              const canEdit = msg.authorId === currentUser.id && !msg.isSystem;
              const canDelete = (msg.authorId === currentUser.id || isServerOwner) && !msg.isSystem;
              const safeImageUrl =
                msg.attachment?.isImage && msg.attachment.url.startsWith('/api/uploads/')
                  ? msg.attachment.url
                  : null;
              const safeFileUrl =
                msg.attachment && !msg.attachment.isImage && msg.attachment.url.startsWith('/api/uploads/')
                  ? msg.attachment.url
                  : null;

              return (
                <div key={msg.id}>
                  {showDateDivider && (
                    <div className="flex items-center gap-3 my-5">
                      <div className="h-px flex-1 bg-[#2B313E]" />
                      <span className="text-[11px] font-medium text-[#7F8B9F] whitespace-nowrap">
                        {curDate}
                      </span>
                      <div className="h-px flex-1 bg-[#2B313E]" />
                    </div>
                  )}

                  <div
                    className={`group relative flex gap-3.5 px-2 py-1 -mx-2 rounded-lg hover:bg-[#232833]/70 transition-colors ${
                      isGrouped ? 'mt-0.5' : 'mt-3.5 pt-1.5'
                    }`}
                  >
                    {/* Hover action toolbar */}
                    {editingId !== msg.id && (
                      <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity absolute right-2 -top-3.5 z-10 flex items-center bg-[#171A21] border border-[#2B313E] rounded-lg shadow-lg p-0.5">
                        <button
                          type="button"
                          onClick={() => setReactingMessageId(reactingMessageId === msg.id ? null : msg.id)}
                          title="Tepki ekle"
                          className="p-1.5 text-[#9AA4B8] hover:text-white hover:bg-[#252A35] rounded-md"
                        >
                          <Smile className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setReplyTo(msg);
                            inputRef.current?.focus();
                          }}
                          title="Yanıtla"
                          className="p-1.5 text-[#9AA4B8] hover:text-white hover:bg-[#252A35] rounded-md"
                        >
                          <Reply className="w-3.5 h-3.5" />
                        </button>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(msg.id);
                              setEditDraft(msg.content);
                            }}
                            title="Düzenle"
                            className="p-1.5 text-[#9AA4B8] hover:text-white hover:bg-[#252A35] rounded-md"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => void onDeleteMessage(msg.id)}
                            title="Sil"
                            className="p-1.5 text-[#9AA4B8] hover:text-red-400 hover:bg-[#252A35] rounded-md"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}

                    {/* Quick emoji picker popover */}
                    {reactingMessageId === msg.id && (
                      <div className="absolute right-2 top-5 z-20 flex items-center gap-1 p-1.5 bg-[#171A21] border border-[#2B313E] rounded-xl shadow-xl">
                        {QUICK_EMOJIS.map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => {
                              setReactingMessageId(null);
                              void onToggleReaction(msg.id, emoji);
                            }}
                            className="w-7 h-7 flex items-center justify-center rounded-md hover:bg-[#252A35] text-base transition-colors"
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Avatar column */}
                    <div className="w-9 shrink-0 flex justify-center">
                      {isGrouped ? (
                        <span className="opacity-0 group-hover:opacity-100 text-[10px] font-mono-tabular text-[#6B768B] pt-1 select-none">
                          {formatTime(msg.createdAt)}
                        </span>
                      ) : (
                        <Avatar name={msg.authorName} color={msg.authorColor} size="md" />
                      )}
                    </div>

                    {/* Message body */}
                    <div className="min-w-0 flex-1">
                      {msg.replyPreview && (
                        <div className="flex items-center gap-1.5 text-xs text-[#8F9BB2] mb-1">
                          <Reply className="w-3 h-3 shrink-0" />
                          <span className="font-medium text-[#B7C0D1]">{msg.replyPreview.authorName}</span>
                          <span className="truncate">{msg.replyPreview.content}</span>
                        </div>
                      )}

                      {!isGrouped && (
                        <div className="flex items-baseline gap-2 mb-0.5">
                          <span className="text-sm font-semibold text-white">
                            {msg.authorName}
                          </span>
                          <span className="text-[11px] font-mono-tabular text-[#7F8B9F]">
                            {formatTime(msg.createdAt)}
                          </span>
                          {msg.isSystem && (
                            <span className="text-[11px] text-[#7D91FF]">Sistem</span>
                          )}
                        </div>
                      )}

                      {editingId === msg.id ? (
                        <div className="mt-1 space-y-2 max-w-xl">
                          <textarea
                            rows={2}
                            autoFocus
                            value={editDraft}
                            onChange={(e) => setEditDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && !e.shiftKey) {
                                e.preventDefault();
                                void saveEdit(msg.id);
                              } else if (e.key === 'Escape') {
                                setEditingId(null);
                              }
                            }}
                            className="w-full px-3 py-2 text-sm bg-[#111318] border border-[#4F6BF6] rounded-lg text-white focus:outline-none resize-none"
                          />
                          <div className="flex items-center gap-2 text-xs">
                            <button
                              type="button"
                              onClick={() => void saveEdit(msg.id)}
                              className="px-3 py-1 bg-[#4F6BF6] hover:bg-[#425CE0] text-white rounded-md font-medium"
                            >
                              Kaydet
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="px-3 py-1 text-[#9AA4B8] hover:text-white"
                            >
                              İptal
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          {msg.content && (
                            <p className="text-[14.5px] leading-relaxed text-[#E2E6EF] whitespace-pre-wrap break-words">
                              {msg.content}
                              {msg.editedAt && (
                                <span className="ml-1.5 text-[11px] text-[#727E94]">(düzenlendi)</span>
                              )}
                            </p>
                          )}

                          {safeImageUrl && msg.attachment && (
                            <a
                              href={safeImageUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-block mt-2 rounded-xl overflow-hidden border border-[#2B313E] max-w-full sm:max-w-sm"
                            >
                              <img
                                src={safeImageUrl}
                                alt={msg.attachment.name}
                                referrerPolicy="no-referrer"
                                className="max-h-72 max-w-full w-auto object-cover bg-[#111318]"
                              />
                            </a>
                          )}

                          {safeFileUrl && msg.attachment && (
                            <a
                              href={safeFileUrl}
                              download={msg.attachment.name}
                              className="mt-2 inline-flex items-center gap-3 px-3.5 py-2.5 bg-[#171A21] border border-[#2B313E] hover:border-[#4F6BF6] rounded-xl transition-colors max-w-full sm:max-w-sm"
                            >
                              <FileText className="w-5 h-5 text-[#6F86FF] shrink-0" />
                              <div className="min-w-0">
                                <div className="text-sm font-medium text-white truncate">
                                  {msg.attachment.name}
                                </div>
                                <div className="text-[11px] font-mono-tabular text-[#7F8B9F]">
                                  {formatFileSize(msg.attachment.size)}
                                </div>
                              </div>
                              <Download className="w-4 h-4 text-[#9AA4B8] shrink-0" />
                            </a>
                          )}
                        </>
                      )}

                      {msg.reactions.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 mt-2">
                          {msg.reactions.map((r) => {
                            const reacted = r.userIds.includes(currentUser.id);
                            return (
                              <button
                                key={r.emoji}
                                type="button"
                                onClick={() => void onToggleReaction(msg.id, r.emoji)}
                                className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-xs rounded-md border transition-colors font-mono-tabular ${
                                  reacted
                                    ? 'bg-[#4F6BF6]/20 border-[#4F6BF6]/60 text-white'
                                    : 'bg-[#171A21] border-[#2B313E] text-[#B7C0D1] hover:border-[#3E4759]'
                                }`}
                              >
                                <span>{r.emoji}</span>
                                <span>{r.userIds.length}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
            <div ref={endRef} />
          </div>
        )}
      </div>

      {/* Composer */}
      <div className="shrink-0 px-3 sm:px-6 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-1">
        {typingNames.length > 0 && (
          <div className="text-[11px] text-[#8F9BB2] px-1 pb-1.5 truncate">
            <span className="font-medium text-[#CBD3E1]">{typingNames.join(', ')}</span> yazıyor...
          </div>
        )}

        {composerError && (
          <div className="mb-2 px-3 py-1.5 text-xs text-red-200 bg-red-500/15 border border-red-500/30 rounded-lg flex items-center justify-between gap-2">
            <span>{composerError}</span>
            <button type="button" onClick={() => setComposerError('')} aria-label="Kapat">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {(replyTo || pendingAttachment) && (
          <div className="mb-2 flex flex-col gap-1.5 px-3 py-2 bg-[#171A21] border border-[#2B313E] rounded-xl text-xs">
            {replyTo && (
              <div className="flex items-center justify-between gap-2 text-[#B7C0D1]">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Reply className="w-3.5 h-3.5 text-[#6F86FF] shrink-0" />
                  <span className="font-medium text-white shrink-0">{replyTo.authorName}</span>
                  <span className="truncate text-[#8F9BB2]">
                    {replyTo.content || replyTo.attachment?.name || 'Dosya eki'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setReplyTo(null)}
                  className="text-[#8F9BB2] hover:text-white"
                  aria-label="Yanıtı iptal et"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            {pendingAttachment && (
              <div className="flex items-center justify-between gap-2 text-[#B7C0D1]">
                <div className="flex items-center gap-2 min-w-0">
                  <FileText className="w-3.5 h-3.5 text-[#6F86FF] shrink-0" />
                  <span className="truncate text-white">{pendingAttachment.name}</span>
                  <span className="font-mono-tabular text-[#7F8B9F] shrink-0">
                    {formatFileSize(pendingAttachment.size)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingAttachment(null)}
                  className="text-[#8F9BB2] hover:text-white"
                  aria-label="Eki kaldır"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        )}

        <form onSubmit={submitMessage} className="relative flex items-end gap-2 bg-[#252A35] border border-[#303746] focus-within:border-[#4F6BF6] rounded-xl px-2 py-2 transition-colors">
          <input
            ref={fileInputRef}
            type="file"
            onChange={(e) => void handleFileSelect(e)}
            className="hidden"
            accept=".png,.jpg,.jpeg,.gif,.webp,.pdf,.txt,.csv,.zip,.mp3,.wav,.ogg,.mp4,.webm"
          />

          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            title="Dosya ekle (maks. 8 MB)"
            aria-label="Dosya ekle"
            className="p-2 text-[#9AA4B8] hover:text-white hover:bg-[#313847] rounded-lg transition-colors shrink-0 disabled:opacity-50"
          >
            {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Paperclip className="w-4 h-4" />}
          </button>

          <textarea
            ref={inputRef}
            rows={1}
            value={draft}
            onChange={(e) => handleDraftChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              channel.type === 'dm'
                ? `${channel.name} kullanıcısına mesaj yaz...`
                : `#${channel.name} kanalına mesaj yaz...`
            }
            className="flex-1 min-w-0 max-h-36 bg-transparent text-base sm:text-sm text-white placeholder-[#7C889E] py-2 px-1 focus:outline-none resize-none leading-relaxed"
          />

          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setShowEmojiPicker((v) => !v)}
              title="Emoji ekle"
              aria-label="Emoji ekle"
              className="p-2 text-[#9AA4B8] hover:text-white hover:bg-[#313847] rounded-lg transition-colors"
            >
              <Smile className="w-4 h-4" />
            </button>
            {showEmojiPicker && (
              <div className="absolute right-0 bottom-12 z-20 flex items-center gap-1 p-1.5 bg-[#171A21] border border-[#2B313E] rounded-xl shadow-xl">
                {QUICK_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => {
                      setDraft((prev) => prev + emoji);
                      setShowEmojiPicker(false);
                      inputRef.current?.focus();
                    }}
                    className="w-7 h-7 flex items-center justify-center rounded-md hover:bg-[#252A35] text-base"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={sending || uploading || (!draft.trim() && !pendingAttachment)}
            aria-label="Gönder"
            className="p-2 bg-[#4F6BF6] hover:bg-[#425CE0] disabled:opacity-40 text-white rounded-lg transition-colors shrink-0"
          >
            <SendHorizontal className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
