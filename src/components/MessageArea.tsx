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
  Gamepad2,
} from 'lucide-react';
import { Avatar } from './Avatar';
import { ChatIdleGames } from './ChatIdleGames';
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
  const [gamesOpen, setGamesOpen] = useState(false);
  const [windowFocused, setWindowFocused] = useState(() =>
    typeof document !== 'undefined' ? document.visibilityState === 'visible' : true
  );

  const endRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const typingTimerRef = useRef<number | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const updateVis = () => setWindowFocused(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', updateVis);
    return () => document.removeEventListener('visibilitychange', updateVis);
  }, []);

  // Reset transient state when switching channel
  useEffect(() => {
    setReplyTo(null);
    setPendingAttachment(null);
    setEditingId(null);
    setComposerError('');
    setReactingMessageId(null);
    setSearchOpen(false);
    setSearchQuery('');
    setGamesOpen(false);
  }, [channel.id]);

  // Escape closes inline search, emoji picker, games panel, or reaction popover
  useEffect(() => {
    if (!searchOpen && !showEmojiPicker && !reactingMessageId && !gamesOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (reactingMessageId) setReactingMessageId(null);
        else if (showEmojiPicker) setShowEmojiPicker(false);
        else if (gamesOpen) setGamesOpen(false);
        else if (searchOpen) {
          setSearchOpen(false);
          setSearchQuery('');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown as unknown as EventListener);
    return () => window.removeEventListener('keydown', onKeyDown as unknown as EventListener);
  }, [searchOpen, showEmojiPicker, reactingMessageId, gamesOpen]);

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
    <div className="flex flex-col h-full min-w-0 flex-1 bg-[#343B4A]">
      {/* Channel Top Bar */}
      <header className="min-h-12 sm:min-h-14 shrink-0 px-2.5 sm:px-4 pt-[env(safe-area-inset-top)] border-b border-[#444D61] flex items-center justify-between gap-1.5 sm:gap-3 bg-[#343B4A]">
        <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileNav}
            aria-label="Menüyü aç"
            className="min-[520px]:hidden p-1.5 -ml-1 text-[#B0BACB] hover:text-white hover:bg-[#3D4557] rounded-lg transition-colors shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>
          {channel.type === 'dm' ? (
            <AtSign className="w-4 h-4 sm:w-5 sm:h-5 text-[#94A0B5] shrink-0" />
          ) : (
            <Hash className="w-4 h-4 sm:w-5 sm:h-5 text-[#94A0B5] shrink-0" />
          )}
          <h1 className="text-sm sm:text-[15px] font-semibold text-white truncate whitespace-nowrap">
            {channel.name}
          </h1>
          {channel.topic && (
            <span className="hidden lg:inline text-xs text-[#B0BACB] truncate border-l border-[#444D61] pl-3 ml-1">
              {channel.topic}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {searchOpen ? (
            <div className="flex items-center gap-1.5 px-2 py-1 bg-[#232732] border border-[#444D61] rounded-lg">
              <Search className="w-3.5 h-3.5 text-[#94A0B5] shrink-0" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Ara..."
                className="w-20 sm:w-36 bg-transparent text-xs text-white placeholder-[#828FA6] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSearchOpen(false);
                }}
                aria-label="Aramayı kapat"
                className="text-[#94A0B5] hover:text-white"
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
              className="p-1.5 text-[#B0BACB] hover:text-white hover:bg-[#3D4557] rounded-lg transition-colors"
            >
              <Search className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setGamesOpen((v) => !v)}
            aria-label="Sohbet oyunları"
            title="Sohbet oyunları ve animasyonlar"
            className={`p-1.5 rounded-lg transition-colors ${
              gamesOpen
                ? 'text-white bg-[#5B73E8]/30 border border-[#5B73E8]/50'
                : 'text-[#B0BACB] hover:text-white hover:bg-[#3D4557]'
            }`}
          >
            <Gamepad2 className="w-4 h-4" />
          </button>

          {channel.type !== 'dm' && onOpenInvite && (
            <button
              type="button"
              onClick={onOpenInvite}
              title="Davet kodu"
              aria-label="Davet kodu"
              className="inline-flex items-center gap-1.5 p-1.5 md:px-2.5 md:py-1.5 text-xs font-medium text-[#E5EAF2] hover:text-white bg-[#3D4557] hover:bg-[#464F64] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Davet et</span>
            </button>
          )}

          {channel.type !== 'dm' && (
            <button
              type="button"
              onClick={onToggleMembers}
              aria-label="Üyeleri göster veya gizle"
              title="Üye listesi"
              className={`p-1.5 rounded-lg transition-colors ${
                showMembers ? 'text-white bg-[#3D4557]' : 'text-[#B0BACB] hover:text-white hover:bg-[#3D4557]'
              }`}
            >
              <Users className="w-4 h-4" />
            </button>
          )}
        </div>
      </header>

      {/* Message Timeline */}
      <div className="relative flex-1 overflow-y-auto overflow-x-hidden chat-scroll px-2.5 sm:px-4 md:px-6 py-2.5 sm:py-4">
        {gamesOpen && filteredMessages.length > 0 && (
          <div className="sticky top-0 z-20 flex justify-center pb-3">
            <ChatIdleGames
              isPaused={draft.trim().length > 0 || !windowFocused}
              onClose={() => setGamesOpen(false)}
              compact
            />
          </div>
        )}
        {loadingMessages ? (
          <div className="space-y-4 py-4">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex items-start gap-2.5 animate-pulse">
                <div className="w-8 h-8 rounded-full bg-[#3D4557] shrink-0" />
                <div className="space-y-2 flex-1 max-w-md">
                  <div className="h-3 w-32 bg-[#3D4557] rounded" />
                  <div className="h-3 w-full bg-[#3D4557] rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : filteredMessages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4 py-6 gap-4">
            <div>
              <div className="w-11 h-11 rounded-2xl bg-[#3D4557] flex items-center justify-center mb-3 mx-auto">
                {channel.type === 'dm' ? (
                  <AtSign className="w-5 h-5 text-[#D1D8E5]" />
                ) : (
                  <Hash className="w-5 h-5 text-[#D1D8E5]" />
                )}
              </div>
              <h2 className="text-base sm:text-lg font-semibold text-white mb-1">
                {searchQuery ? 'Eşleşen mesaj bulunamadı' : `${channel.name} kanalına hoş geldin`}
              </h2>
              <p className="text-xs sm:text-sm text-[#B0BACB] max-w-sm mx-auto">
                {searchQuery
                  ? `"${searchQuery}" araması için sonuç yok.`
                  : channel.type === 'dm'
                    ? 'İlk mesajı yazarak özel sohbeti başlat.'
                    : `${serverName ? `${serverName} · ` : ''}İlk mesajı göndererek sohbeti başlatabilirsin.`}
              </p>
            </div>
            {!searchQuery && (
              <ChatIdleGames
                isPaused={draft.trim().length > 0 || !windowFocused}
                onClose={gamesOpen ? () => setGamesOpen(false) : undefined}
              />
            )}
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
                    <div className="flex items-center gap-3 my-4">
                      <div className="h-px flex-1 bg-[#444D61]" />
                      <span className="text-[11px] font-medium text-[#B0BACB] whitespace-nowrap">
                        {curDate}
                      </span>
                      <div className="h-px flex-1 bg-[#444D61]" />
                    </div>
                  )}

                  <div
                    className={`group relative flex gap-2.5 sm:gap-3.5 px-2 py-1 -mx-2 rounded-lg hover:bg-[#3D4557]/55 transition-colors ${
                      isGrouped ? 'mt-0.5' : 'mt-3 pt-1'
                    }`}
                  >
                    {/* Hover action toolbar */}
                    {editingId !== msg.id && (
                      <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity absolute right-2 -top-3.5 z-10 flex items-center bg-[#272C38] border border-[#444D61] rounded-lg shadow-lg p-0.5">
                        <button
                          type="button"
                          onClick={() => setReactingMessageId(reactingMessageId === msg.id ? null : msg.id)}
                          title="Tepki ekle"
                          className="p-1.5 text-[#B0BACB] hover:text-white hover:bg-[#3D4557] rounded-md"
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
                          className="p-1.5 text-[#B0BACB] hover:text-white hover:bg-[#3D4557] rounded-md"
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
                            className="p-1.5 text-[#B0BACB] hover:text-white hover:bg-[#3D4557] rounded-md"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => void onDeleteMessage(msg.id)}
                            title="Sil"
                            className="p-1.5 text-[#B0BACB] hover:text-red-300 hover:bg-[#3D4557] rounded-md"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}

                    {/* Quick emoji picker popover */}
                    {reactingMessageId === msg.id && (
                      <div className="absolute right-2 top-5 z-20 flex items-center gap-0.5 p-1 bg-[#272C38] border border-[#444D61] rounded-xl shadow-xl">
                        {QUICK_EMOJIS.map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => {
                              setReactingMessageId(null);
                              void onToggleReaction(msg.id, emoji);
                            }}
                            className="w-7 h-7 flex items-center justify-center rounded-md hover:bg-[#3D4557] text-base transition-colors"
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Avatar column */}
                    <div className="w-8 sm:w-9 shrink-0 flex justify-center">
                      {isGrouped ? (
                        <span className="opacity-0 group-hover:opacity-100 text-[10px] font-mono-tabular text-[#94A0B5] pt-1 select-none">
                          {formatTime(msg.createdAt)}
                        </span>
                      ) : (
                        <Avatar name={msg.authorName} color={msg.authorColor} size="sm" />
                      )}
                    </div>

                    {/* Message body */}
                    <div className="min-w-0 flex-1">
                      {msg.replyPreview && (
                        <div className="flex items-center gap-1.5 text-xs text-[#B0BACB] mb-1">
                          <Reply className="w-3 h-3 shrink-0" />
                          <span className="font-medium text-[#E5EAF2]">{msg.replyPreview.authorName}</span>
                          <span className="truncate">{msg.replyPreview.content}</span>
                        </div>
                      )}

                      {!isGrouped && (
                        <div className="flex items-baseline gap-2 mb-0.5">
                          <span className="text-xs sm:text-sm font-semibold text-white">
                            {msg.authorName}
                          </span>
                          <span className="text-[11px] font-mono-tabular text-[#94A0B5]">
                            {formatTime(msg.createdAt)}
                          </span>
                          {msg.isSystem && (
                            <span className="text-[11px] text-[#A8B8FF]">Sistem</span>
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
                            className="w-full px-3 py-2 text-sm bg-[#232732] border border-[#5B73E8] rounded-lg text-white focus:outline-none resize-none"
                          />
                          <div className="flex items-center gap-2 text-xs">
                            <button
                              type="button"
                              onClick={() => void saveEdit(msg.id)}
                              className="px-3 py-1 bg-[#5B73E8] hover:bg-[#4D64D8] text-white rounded-md font-medium"
                            >
                              Kaydet
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="px-3 py-1 text-[#B0BACB] hover:text-white"
                            >
                              İptal
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          {msg.content && (
                            <p className="text-[13.5px] sm:text-[14.5px] leading-relaxed text-[#EEF2F7] whitespace-pre-wrap break-words">
                              {msg.content}
                              {msg.editedAt && (
                                <span className="ml-1.5 text-[11px] text-[#94A0B5]">(düzenlendi)</span>
                              )}
                            </p>
                          )}

                          {safeImageUrl && msg.attachment && (
                            <a
                              href={safeImageUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-block mt-2 rounded-xl overflow-hidden border border-[#444D61] max-w-full sm:max-w-sm"
                            >
                              <img
                                src={safeImageUrl}
                                alt={msg.attachment.name}
                                referrerPolicy="no-referrer"
                                className="max-h-72 max-w-full w-auto object-cover bg-[#232732]"
                              />
                            </a>
                          )}

                          {safeFileUrl && msg.attachment && (
                            <a
                              href={safeFileUrl}
                              download={msg.attachment.name}
                              className="mt-2 inline-flex items-center gap-3 px-3.5 py-2.5 bg-[#2D3341] border border-[#444D61] hover:border-[#5B73E8] rounded-xl transition-colors max-w-full sm:max-w-sm"
                            >
                              <FileText className="w-5 h-5 text-[#A8B8FF] shrink-0" />
                              <div className="min-w-0">
                                <div className="text-sm font-medium text-white truncate">
                                  {msg.attachment.name}
                                </div>
                                <div className="text-[11px] font-mono-tabular text-[#94A0B5]">
                                  {formatFileSize(msg.attachment.size)}
                                </div>
                              </div>
                              <Download className="w-4 h-4 text-[#B0BACB] shrink-0" />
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
                                    ? 'bg-[#5B73E8]/25 border-[#5B73E8]/70 text-white'
                                    : 'bg-[#2D3341] border-[#444D61] text-[#D1D8E5] hover:border-[#5B667F]'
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
      <div className="shrink-0 px-2.5 sm:px-4 md:px-6 pb-[max(0.625rem,env(safe-area-inset-bottom))] pt-1">
        {typingNames.length > 0 && (
          <div className="text-[11px] text-[#B0BACB] px-1 pb-1.5 truncate">
            <span className="font-medium text-white">{typingNames.join(', ')}</span> yazıyor...
          </div>
        )}

        {composerError && (
          <div className="mb-2 px-3 py-1.5 text-xs text-red-100 bg-red-500/20 border border-red-400/35 rounded-lg flex items-center justify-between gap-2">
            <span>{composerError}</span>
            <button type="button" onClick={() => setComposerError('')} aria-label="Kapat">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {(replyTo || pendingAttachment) && (
          <div className="mb-2 flex flex-col gap-1.5 px-3 py-2 bg-[#2D3341] border border-[#444D61] rounded-xl text-xs">
            {replyTo && (
              <div className="flex items-center justify-between gap-2 text-[#D1D8E5]">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Reply className="w-3.5 h-3.5 text-[#A8B8FF] shrink-0" />
                  <span className="font-medium text-white shrink-0">{replyTo.authorName}</span>
                  <span className="truncate text-[#B0BACB]">
                    {replyTo.content || replyTo.attachment?.name || 'Dosya eki'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setReplyTo(null)}
                  className="text-[#B0BACB] hover:text-white"
                  aria-label="Yanıtı iptal et"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            {pendingAttachment && (
              <div className="flex items-center justify-between gap-2 text-[#D1D8E5]">
                <div className="flex items-center gap-2 min-w-0">
                  <FileText className="w-3.5 h-3.5 text-[#A8B8FF] shrink-0" />
                  <span className="truncate text-white">{pendingAttachment.name}</span>
                  <span className="font-mono-tabular text-[#94A0B5] shrink-0">
                    {formatFileSize(pendingAttachment.size)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingAttachment(null)}
                  className="text-[#B0BACB] hover:text-white"
                  aria-label="Eki kaldır"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        )}

        <form onSubmit={submitMessage} className="relative flex items-end gap-1.5 sm:gap-2 bg-[#3D4557] border border-[#4D576E] focus-within:border-[#5B73E8] rounded-xl px-1.5 sm:px-2 py-1.5 sm:py-2 transition-colors">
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
            className="p-1.5 sm:p-2 text-[#D1D8E5] hover:text-white hover:bg-[#4B556B] rounded-lg transition-colors shrink-0 disabled:opacity-50"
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
            className="flex-1 min-w-0 max-h-36 bg-transparent text-sm text-white placeholder-[#94A0B5] py-1.5 sm:py-2 px-1 focus:outline-none resize-none leading-relaxed"
          />

          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setShowEmojiPicker((v) => !v)}
              title="Emoji ekle"
              aria-label="Emoji ekle"
              className="p-1.5 sm:p-2 text-[#D1D8E5] hover:text-white hover:bg-[#4B556B] rounded-lg transition-colors"
            >
              <Smile className="w-4 h-4" />
            </button>
            {showEmojiPicker && (
              <div className="absolute right-0 bottom-11 z-20 flex items-center gap-0.5 p-1 bg-[#272C38] border border-[#444D61] rounded-xl shadow-xl">
                {QUICK_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => {
                      setDraft((prev) => prev + emoji);
                      setShowEmojiPicker(false);
                      inputRef.current?.focus();
                    }}
                    className="w-7 h-7 flex items-center justify-center rounded-md hover:bg-[#3D4557] text-base"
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
            className="p-1.5 sm:p-2 bg-[#5B73E8] hover:bg-[#4D64D8] disabled:opacity-40 text-white rounded-lg transition-colors shrink-0"
          >
            <SendHorizontal className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
