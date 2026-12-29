import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Mic,
  MicOff,
  Headphones,
  HeadphoneOff,
  PhoneOff,
  Volume2,
  Menu,
  MonitorUp,
  MonitorOff,
  Maximize2,
  Minimize2,
  Expand,
  Shrink,
  ZoomIn,
  ZoomOut,
  WifiOff,
  SlidersHorizontal,
  Users,
  RefreshCw,
  MessageSquare,
  Send,
  X,
  Paperclip,
  FileText,
  Download,
  Loader2,
} from 'lucide-react';
import { Avatar } from './Avatar';
import { apiFetch, formatFileSize } from '../lib/api';
import type { Attachment, Message, VoiceParticipant } from '../types';

type VoiceCardSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

const VOICE_CARD_SIZE_OPTIONS: Array<{
  id: VoiceCardSize;
  label: string;
  normalGrid: string;
  shareGrid: string;
  normalPad: string;
  sharePad: string;
  normalAvatar: 'xs' | 'sm' | 'md' | 'lg';
  shareAvatar: 'xs' | 'sm' | 'md';
  nameClass: string;
  statusClass: string;
}> = [
  {
    id: 'xs',
    label: 'XS',
    normalGrid: 'max-w-5xl grid grid-cols-[repeat(auto-fit,minmax(100px,1fr))] gap-1.5',
    shareGrid: 'max-w-5xl grid grid-cols-[repeat(auto-fit,minmax(98px,1fr))] gap-1.5',
    normalPad: 'flex-col gap-1 p-2',
    sharePad: 'flex-row gap-1.5 p-1.5',
    normalAvatar: 'xs',
    shareAvatar: 'xs',
    nameClass: 'text-[11px]',
    statusClass: 'text-[10px]',
  },
  {
    id: 'sm',
    label: 'S',
    normalGrid: 'max-w-4xl grid grid-cols-[repeat(auto-fit,minmax(122px,1fr))] gap-2',
    shareGrid: 'max-w-5xl grid grid-cols-[repeat(auto-fit,minmax(118px,1fr))] gap-2',
    normalPad: 'flex-col gap-1.5 p-2.5 sm:p-3',
    sharePad: 'flex-row gap-2 p-2',
    normalAvatar: 'sm',
    shareAvatar: 'xs',
    nameClass: 'text-xs',
    statusClass: 'text-[10.5px]',
  },
  {
    id: 'md',
    label: 'M',
    normalGrid: 'max-w-3xl grid grid-cols-[repeat(auto-fit,minmax(145px,1fr))] gap-2.5 sm:gap-3.5',
    shareGrid: 'max-w-5xl grid grid-cols-[repeat(auto-fit,minmax(135px,1fr))] gap-2',
    normalPad: 'flex-col gap-2.5 p-3.5 sm:p-5',
    sharePad: 'flex-row gap-2 p-2.5',
    normalAvatar: 'md',
    shareAvatar: 'sm',
    nameClass: 'text-sm',
    statusClass: 'text-xs',
  },
  {
    id: 'lg',
    label: 'L',
    normalGrid: 'max-w-4xl grid grid-cols-[repeat(auto-fit,minmax(185px,1fr))] gap-3 sm:gap-4',
    shareGrid: 'max-w-5xl grid grid-cols-[repeat(auto-fit,minmax(168px,1fr))] gap-2.5',
    normalPad: 'flex-col gap-3 p-5 sm:p-7',
    sharePad: 'flex-row gap-2.5 p-3',
    normalAvatar: 'lg',
    shareAvatar: 'sm',
    nameClass: 'text-[15px]',
    statusClass: 'text-xs',
  },
  {
    id: 'xl',
    label: 'XL',
    normalGrid: 'max-w-5xl grid grid-cols-[repeat(auto-fit,minmax(230px,1fr))] gap-3.5 sm:gap-5',
    shareGrid: 'max-w-5xl grid grid-cols-[repeat(auto-fit,minmax(205px,1fr))] gap-3',
    normalPad: 'flex-col gap-3.5 p-6 sm:p-9',
    sharePad: 'flex-row gap-3 p-3.5',
    normalAvatar: 'lg',
    shareAvatar: 'md',
    nameClass: 'text-base',
    statusClass: 'text-xs',
  },
];

function getInitialVoiceCardSize(): VoiceCardSize {
  try {
    const saved = localStorage.getItem('duman_voice_card_size');
    if (saved === 'xs' || saved === 'sm' || saved === 'md' || saved === 'lg' || saved === 'xl') {
      return saved;
    }
  } catch {
    // Ignore storage access errors
  }
  return 'md';
}

export interface ScreenShareEntry {
  socketId: string;
  displayName: string;
  stream: MediaStream;
  isLocal: boolean;
}

interface VoicePanelProps {
  channelName: string;
  participants: VoiceParticipant[];
  muted: boolean;
  deafened: boolean;
  isScreenSharing: boolean;
  screenShares: ScreenShareEntry[];
  micError: string;
  livekitConfigured: boolean;
  turnConfigured?: boolean;
  mySocketId?: string;
  peerStates?: Record<string, RTCPeerConnectionState>;
  speakingSocketIds?: string[];
  chatMessages?: Message[];
  chatTypingNames?: string[];
  currentUserId?: string;
  token?: string;
  onSendChatMessage?: (payload: { content: string; attachment?: Attachment | null }) => Promise<void>;
  onChatTyping?: (isTyping: boolean) => void;
  onReconnectVoice?: () => void;
  onToggleMute: () => void;
  onToggleDeafen: () => void;
  onToggleScreenShare: () => void;
  onOpenAudioSettings: () => void;
  onLeave: () => void;
  onOpenMobileNav: () => void;
  showMembers?: boolean;
  onToggleMembers?: () => void;
}

export function VoiceBar({
  channelName,
  muted,
  deafened,
  isScreenSharing,
  onToggleMute,
  onToggleDeafen,
  onToggleScreenShare,
  onOpenAudioSettings,
  onLeave,
}: {
  channelName: string;
  muted: boolean;
  deafened: boolean;
  isScreenSharing: boolean;
  onToggleMute: () => void;
  onToggleDeafen: () => void;
  onToggleScreenShare: () => void;
  onOpenAudioSettings: () => void;
  onLeave: () => void;
}) {
  return (
    <div className="px-2 py-2 bg-[#272C38] border-t border-[#444D61]">
      <div className="flex items-center justify-between gap-1 mb-1.5">
        <div className="min-w-0">
          <div className="flex items-center gap-1 text-[11px] font-medium text-emerald-300 truncate">
            <Volume2 className="w-3 h-3 shrink-0" />
            <span className="truncate">{isScreenSharing ? 'Ses + ekran' : 'Ses bağlı'}</span>
          </div>
          <div className="text-[10.5px] text-[#B0BACB] truncate">{channelName}</div>
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={onOpenAudioSettings}
            title="Ses ayarları"
            aria-label="Ses ayarları"
            className="p-1 text-[#B0BACB] hover:text-white hover:bg-[#3D4557] rounded-md transition-colors"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onLeave}
            title="Sesten ayrıl"
            aria-label="Sesten ayrıl"
            className="p-1 text-[#B0BACB] hover:text-red-300 hover:bg-[#3D4557] rounded-md transition-colors"
          >
            <PhoneOff className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-1">
        <button
          type="button"
          onClick={onToggleMute}
          title={muted ? 'Mikrofonu aç (.)' : 'Mikrofonu kapat (.)'}
          className={`flex items-center justify-center gap-1 py-1 text-[10.5px] rounded-md transition-colors ${
            muted
              ? 'bg-red-500/20 text-red-100 border border-red-400/40'
              : 'bg-[#343B4A] text-[#E5EAF2] hover:bg-[#3D4557]'
          }`}
        >
          {muted ? <MicOff className="w-3.5 h-3.5 shrink-0" /> : <Mic className="w-3.5 h-3.5 shrink-0" />}
          <span className="hidden lg:inline truncate">{muted ? 'Kapalı' : 'Mik'}</span>
        </button>
        <button
          type="button"
          onClick={onToggleDeafen}
          title={deafened ? 'Kulaklığı aç' : 'Sağırlaştır'}
          className={`flex items-center justify-center gap-1 py-1 text-[10.5px] rounded-md transition-colors ${
            deafened
              ? 'bg-red-500/20 text-red-100 border border-red-400/40'
              : 'bg-[#343B4A] text-[#E5EAF2] hover:bg-[#3D4557]'
          }`}
        >
          {deafened ? <HeadphoneOff className="w-3.5 h-3.5 shrink-0" /> : <Headphones className="w-3.5 h-3.5 shrink-0" />}
          <span className="hidden lg:inline truncate">{deafened ? 'Sağır' : 'Ses'}</span>
        </button>
        <button
          type="button"
          onClick={onToggleScreenShare}
          title={isScreenSharing ? 'Ekran paylaşımını durdur' : 'Ekran paylaş'}
          className={`flex items-center justify-center gap-1 py-1 text-[10.5px] rounded-md transition-colors ${
            isScreenSharing
              ? 'bg-emerald-500/25 text-emerald-100 border border-emerald-400/45'
              : 'bg-[#343B4A] text-[#E5EAF2] hover:bg-[#3D4557]'
          }`}
        >
          {isScreenSharing ? <MonitorOff className="w-3.5 h-3.5 shrink-0" /> : <MonitorUp className="w-3.5 h-3.5 shrink-0" />}
          <span className="hidden lg:inline truncate">{isScreenSharing ? 'Durdur' : 'Ekran'}</span>
        </button>
      </div>
    </div>
  );
}

export function VoiceStage({
  channelName,
  participants,
  muted,
  deafened,
  isScreenSharing,
  screenShares,
  micError,
  livekitConfigured,
  turnConfigured = false,
  mySocketId = '',
  peerStates = {},
  speakingSocketIds = [],
  chatMessages = [],
  chatTypingNames = [],
  currentUserId = '',
  token = '',
  onSendChatMessage,
  onChatTyping,
  onReconnectVoice,
  onToggleMute,
  onToggleDeafen,
  onToggleScreenShare,
  onOpenAudioSettings,
  onLeave,
  onOpenMobileNav,
  showMembers = false,
  onToggleMembers,
}: VoicePanelProps) {
  const [selectedShareId, setSelectedShareId] = useState<string | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [zoomLevel, setZoomLevel] = useState<1 | 1.5 | 2>(1);
  const [cardSize, setCardSize] = useState<VoiceCardSize>(() => getInitialVoiceCardSize());
  const [chatOpen, setChatOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [chatInput, setChatInput] = useState('');
  const [chatAttachment, setChatAttachment] = useState<Attachment | null>(null);
  const [chatUploading, setChatUploading] = useState(false);
  const [chatSending, setChatSending] = useState(false);
  const [chatError, setChatError] = useState('');
  const [seenCount, setSeenCount] = useState(chatMessages.length);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const chatFileInputRef = useRef<HTMLInputElement | null>(null);
  const typingTimerRef = useRef<number | null>(null);
  const isTypingSentRef = useRef(false);
  const onChatTypingRef = useRef(onChatTyping);
  onChatTypingRef.current = onChatTyping;

  const activeCardPreset =
    VOICE_CARD_SIZE_OPTIONS.find((opt) => opt.id === cardSize) ?? VOICE_CARD_SIZE_OPTIONS[2];

  useEffect(() => {
    try {
      localStorage.setItem('duman_voice_card_size', cardSize);
    } catch {
      // Ignore storage access errors
    }
  }, [cardSize]);

  const unreadCount = chatOpen ? 0 : Math.max(0, chatMessages.length - seenCount);

  useEffect(() => {
    if (chatOpen) {
      setSeenCount(chatMessages.length);
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatMessages.length, chatOpen]);

  useEffect(() => {
    return () => {
      if (typingTimerRef.current) {
        window.clearTimeout(typingTimerRef.current);
      }
      if (isTypingSentRef.current) {
        onChatTypingRef.current?.(false);
      }
    };
  }, []);

  async function uploadChatFile(file: File) {
    if (!token) {
      setChatError('Dosya yüklemek için oturum gerekli.');
      return;
    }
    setChatError('');
    setChatUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const data = await apiFetch<{ attachment: Attachment }>('/api/uploads', {
        method: 'POST',
        token,
        body: formData,
      });
      setChatAttachment(data.attachment);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Dosya yüklenemedi.');
    } finally {
      setChatUploading(false);
    }
  }

  async function handleChatSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = chatInput.trim();
    if ((!trimmed && !chatAttachment) || !onSendChatMessage || chatSending || chatUploading) return;
    setChatSending(true);
    setChatError('');
    try {
      await onSendChatMessage({ content: trimmed, attachment: chatAttachment });
      setChatInput('');
      setChatAttachment(null);
      if (isTypingSentRef.current) {
        isTypingSentRef.current = false;
        onChatTyping?.(false);
      }
      if (typingTimerRef.current) {
        window.clearTimeout(typingTimerRef.current);
        typingTimerRef.current = null;
      }
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Mesaj gönderilemedi.');
    } finally {
      setChatSending(false);
    }
  }

  function handleChatInputChange(value: string) {
    setChatInput(value);
    if (!onChatTyping) return;
    if (value.trim().length > 0) {
      if (!isTypingSentRef.current) {
        isTypingSentRef.current = true;
        onChatTyping(true);
      }
      if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
      typingTimerRef.current = window.setTimeout(() => {
        isTypingSentRef.current = false;
        onChatTyping(false);
        typingTimerRef.current = null;
      }, 2000);
    } else if (isTypingSentRef.current) {
      isTypingSentRef.current = false;
      onChatTyping(false);
      if (typingTimerRef.current) {
        window.clearTimeout(typingTimerRef.current);
        typingTimerRef.current = null;
      }
    }
  }

  const activeShare =
    screenShares.find((s) => s.socketId === selectedShareId) ?? screenShares[0] ?? null;
  const activeStream = activeShare?.stream ?? null;
  const shareIdsKey = screenShares.map((s) => s.socketId).join(',');

  useEffect(() => {
    if (!shareIdsKey) {
      setSelectedShareId(null);
      setIsExpanded(false);
      setZoomLevel(1);
      if (document.fullscreenElement) {
        void document.exitFullscreen?.().catch(() => undefined);
      }
      return;
    }
    const ids = shareIdsKey.split(',');
    setSelectedShareId((prev) => (prev && ids.includes(prev) ? prev : ids[0]));
  }, [shareIdsKey]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (!activeStream) {
      if (el.srcObject) el.srcObject = null;
      return;
    }
    if (el.srcObject !== activeStream) {
      el.srcObject = activeStream;
    }
    if (el.paused) {
      void el.play().catch(() => undefined);
    }
  }, [activeStream]);

  useEffect(() => {
    const el = videoRef.current;
    return () => {
      if (el) el.srcObject = null;
    };
  }, []);

  useEffect(() => {
    function handleFsChange() {
      const active = document.fullscreenElement === stageRef.current;
      setIsFullscreen(active);
      if (active) setIsExpanded(true);
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && isExpanded && !document.fullscreenElement && !document.querySelector('[role="dialog"]')) {
        setIsExpanded(false);
        setZoomLevel(1);
      }
    }
    document.addEventListener('fullscreenchange', handleFsChange);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', handleFsChange);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isExpanded]);

  const canNativeFullscreen =
    typeof document !== 'undefined' &&
    Boolean(
      document.fullscreenEnabled ||
        (document.documentElement && typeof document.documentElement.requestFullscreen === 'function')
    );

  function toggleExpanded() {
    if (isExpanded) {
      setIsExpanded(false);
      setZoomLevel(1);
      if (document.fullscreenElement) {
        void document.exitFullscreen?.().catch(() => undefined);
      }
    } else {
      setIsExpanded(true);
    }
  }

  function toggleNativeFullscreen() {
    const el = stageRef.current;
    if (!el) return;
    if (document.fullscreenElement === el) {
      void document.exitFullscreen?.().catch(() => undefined);
    } else {
      setIsExpanded(true);
      if (typeof el.requestFullscreen === 'function') {
        void el.requestFullscreen().catch(() => {
          // On iOS Safari / restricted frames, fallback stays in expanded theater mode
          setIsExpanded(true);
        });
      }
    }
  }

  function cycleZoomIn() {
    setZoomLevel((prev) => (prev === 1 ? 1.5 : prev === 1.5 ? 2 : 1));
  }

  function resetZoom() {
    setZoomLevel(1);
  }

  // Unified expanded theater + native fullscreen layout so controls always re-align cleanly
  const isTheater = Boolean(activeShare && (isExpanded || isFullscreen));

  const remoteParticipants = mySocketId
    ? participants.filter((p) => p.socketId !== mySocketId)
    : [];
  const hasFailedPeer = remoteParticipants.some(
    (p) => peerStates[p.socketId] === 'failed' || peerStates[p.socketId] === 'disconnected'
  );

  return (
    <div className="flex flex-col h-full min-w-0 flex-1 bg-[#343B4A]">
      {!isTheater && (
        <header className="min-h-12 sm:min-h-14 shrink-0 px-2.5 sm:px-4 pt-[env(safe-area-inset-top)] border-b border-[#444D61] flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <button
              type="button"
              onClick={onOpenMobileNav}
              aria-label="Menüyü aç"
              className="min-[520px]:hidden p-1.5 -ml-1 text-[#B0BACB] hover:text-white hover:bg-[#3D4557] rounded-lg transition-colors shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <Volume2 className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-400 shrink-0" />
            <h1 className="text-sm sm:text-[15px] font-semibold text-white truncate">{channelName}</h1>
            <span className="hidden md:inline text-xs text-[#B0BACB] border-l border-[#444D61] pl-2.5 whitespace-nowrap">
              {participants.length} kişi · {livekitConfigured ? 'LiveKit' : turnConfigured ? 'WebRTC + TURN' : 'WebRTC P2P'}
            </span>
          </div>
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            {screenShares.length > 0 && (
              <span className="hidden lg:inline-flex items-center gap-1.5 text-xs text-emerald-200 bg-emerald-500/20 border border-emerald-400/35 px-2 py-1 rounded-md whitespace-nowrap">
                <MonitorUp className="w-3.5 h-3.5" />
                <span>Canlı ekran</span>
              </span>
            )}
            <span className="md:hidden text-[11px] text-[#B0BACB] whitespace-nowrap font-mono-tabular">
              {participants.length}
            </span>
            {onReconnectVoice && (
              <button
                type="button"
                onClick={onReconnectVoice}
                title="Sesi yeniden bağla"
                aria-label="Sesi yeniden bağla"
                className="p-1.5 text-[#B0BACB] hover:text-white hover:bg-[#3D4557] rounded-lg transition-colors"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            )}
            {onSendChatMessage && (
              <button
                type="button"
                onClick={() => {
                  setChatOpen((v) => !v);
                  setSeenCount(chatMessages.length);
                }}
                title="Sesli oda sohbetini aç / gizle"
                aria-label="Sesli oda sohbetini aç / gizle"
                className={`relative inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  chatOpen
                    ? 'bg-[#5B73E8]/25 text-white border border-[#5B73E8]/50'
                    : 'text-[#B0BACB] hover:text-white hover:bg-[#3D4557]'
                }`}
              >
                <MessageSquare className="w-4 h-4" />
                <span className="hidden lg:inline">Sohbet</span>
                {unreadCount > 0 && (
                  <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-[#5B73E8] text-white rounded-full leading-none">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </button>
            )}
            {onToggleMembers && (
              <button
                type="button"
                onClick={onToggleMembers}
                title="Üyeleri göster / gizle"
                aria-label="Üyeleri göster / gizle"
                className={`p-1.5 rounded-lg transition-colors ${
                  showMembers
                    ? 'bg-[#3D4557] text-white'
                    : 'text-[#B0BACB] hover:text-white hover:bg-[#3D4557]'
                }`}
              >
                <Users className="w-4 h-4" />
              </button>
            )}
          </div>
        </header>
      )}

      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        <div
          className={`flex-1 min-w-0 flex flex-col items-center ${
            isTheater
              ? 'p-0 overflow-hidden'
              : 'overflow-y-auto px-3 sm:px-5 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] justify-center gap-3.5 sm:gap-5'
          }`}
        >
        {micError && !isTheater && (
          <div className="max-w-lg w-full px-4 py-3 text-xs text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded-xl text-center">
            {micError}
          </div>
        )}

        {hasFailedPeer && !isTheater && (
          <div className="max-w-lg w-full px-4 py-3 text-xs text-red-200 bg-red-500/10 border border-red-500/30 rounded-xl flex flex-col sm:flex-row items-center justify-between gap-2.5 text-center sm:text-left">
            <span>
              Bazı katılımcılarla doğrudan ses bağlantısı kurulamadı.
              {!turnConfigured && !livekitConfigured
                ? ' Farklı ağ / mobil internet için sunucuda TURN veya LiveKit ayarı gerekebilir.'
                : ''}
            </span>
            {onReconnectVoice && (
              <button
                type="button"
                onClick={onReconnectVoice}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500/20 hover:bg-red-500/30 border border-red-500/40 text-white font-medium whitespace-nowrap transition-colors shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Yeniden bağlan</span>
              </button>
            )}
          </div>
        )}

        {/* Active Screen Share Stage (Normal or Expanded Theater / Fullscreen) */}
        {activeShare && (
          <div
            ref={stageRef}
            className={
              isTheater
                ? 'fixed inset-0 z-50 bg-[#090B10] flex flex-col w-full h-dvh'
                : 'w-full max-w-5xl space-y-2.5'
            }
          >
            {/* Top Bar inside Expanded / Fullscreen view */}
            {isTheater && (
              <div className="shrink-0 px-3 sm:px-5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2.5 bg-[#0E1118]/95 border-b border-white/10 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <MonitorUp className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="text-xs sm:text-sm font-medium text-white truncate">
                    {activeShare.isLocal
                      ? 'Ekranın paylaşılıyor'
                      : `${activeShare.displayName} ekran paylaşıyor`}
                  </span>
                  <span className="hidden sm:inline text-xs text-[#94A0B5] truncate">
                    · {channelName} ({participants.length} kişi)
                  </span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={zoomLevel > 1 ? resetZoom : cycleZoomIn}
                    title={zoomLevel > 1 ? 'Yakınlaştırmayı sıfırla' : 'Ekranı yakınlaştır'}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#1A1F2B] hover:bg-[#252C3D] text-[#E6E9F0] text-xs font-medium border border-white/10 transition-colors"
                  >
                    {zoomLevel > 1 ? (
                      <>
                        <ZoomOut className="w-3.5 h-3.5" />
                        <span>{zoomLevel}x</span>
                      </>
                    ) : (
                      <>
                        <ZoomIn className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Yakınlaştır</span>
                      </>
                    )}
                  </button>
                  {canNativeFullscreen && (
                    <button
                      type="button"
                      onClick={toggleNativeFullscreen}
                      title={isFullscreen ? 'Tam ekrandan çık' : 'Tam ekran'}
                      aria-label={isFullscreen ? 'Tam ekrandan çık' : 'Tam ekran'}
                      className="p-1.5 rounded-lg bg-[#1A1F2B] hover:bg-[#252C3D] text-white border border-white/10 transition-colors"
                    >
                      {isFullscreen ? (
                        <Minimize2 className="w-4 h-4" />
                      ) : (
                        <Maximize2 className="w-4 h-4" />
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={toggleExpanded}
                    title="Görünümü küçült"
                    aria-label="Görünümü küçült"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#1A1F2B] hover:bg-[#252C3D] text-white text-xs font-medium border border-white/10 transition-colors"
                  >
                    <Shrink className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Küçült</span>
                  </button>
                </div>
              </div>
            )}

            {/* Video Container */}
            <div
              className={
                isTheater
                  ? `relative flex-1 min-h-0 w-full flex items-center justify-center bg-black ${
                      zoomLevel > 1 ? 'overflow-auto' : 'overflow-hidden'
                    }`
                  : `relative w-full bg-[#1C2029] border border-[#444D61] rounded-2xl overflow-hidden shadow-xl flex items-center justify-center`
              }
              onDoubleClick={toggleExpanded}
            >
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                style={
                  zoomLevel > 1 && isTheater
                    ? { width: `${zoomLevel * 100}%`, maxWidth: 'none' }
                    : undefined
                }
                className={
                  isTheater
                    ? zoomLevel > 1
                      ? 'h-auto object-contain bg-black cursor-zoom-out'
                      : 'w-full h-full max-w-full max-h-full object-contain bg-black'
                    : 'w-full max-h-[54dvh] aspect-video object-contain bg-black cursor-pointer'
                }
              />

              {/* Inline overlay badges (shown in non-expanded mode) */}
              {!isTheater && (
                <>
                  <div className="absolute top-3 left-3 flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/75 backdrop-blur-sm border border-white/10 text-xs font-medium text-white max-w-[65%]">
                    <MonitorUp className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span className="truncate">
                      {activeShare.isLocal
                        ? 'Ekranın paylaşılıyor'
                        : `${activeShare.displayName} ekran paylaşıyor`}
                    </span>
                  </div>
                  <div className="absolute top-3 right-3 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={toggleExpanded}
                      title="Ekranı büyüt"
                      aria-label="Ekranı büyüt"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-black/75 hover:bg-black/90 text-white text-xs font-medium border border-white/15 transition-colors"
                    >
                      <Expand className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Büyüt</span>
                    </button>
                    {canNativeFullscreen && (
                      <button
                        type="button"
                        onClick={toggleNativeFullscreen}
                        title="Tam ekran"
                        aria-label="Tam ekran"
                        className="p-1.5 rounded-lg bg-black/75 hover:bg-black/90 text-white border border-white/15 transition-colors"
                      >
                        <Maximize2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>

            {/* Multiple Screen Share Switcher */}
            {screenShares.length > 1 && (
              <div
                className={`flex items-center gap-2 overflow-x-auto ${
                  isTheater ? 'px-3 py-2 bg-[#0E1118]/90 border-t border-white/10 shrink-0' : 'pb-1'
                }`}
              >
                {screenShares.map((entry) => (
                  <button
                    key={entry.socketId}
                    type="button"
                    onClick={() => {
                      setSelectedShareId(entry.socketId);
                      setZoomLevel(1);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                      activeShare.socketId === entry.socketId
                        ? 'bg-[#5B73E8]/25 border-[#5B73E8] text-white'
                        : 'bg-[#2D3341] border-[#444D61] text-[#B0BACB] hover:text-white'
                    }`}
                  >
                    <MonitorUp className="w-3.5 h-3.5 text-emerald-400" />
                    <span>{entry.isLocal ? 'Senin ekranın' : entry.displayName}</span>
                  </button>
                ))}
              </div>
            )}

            {/* Re-aligned Controls Dock inside Expanded / Fullscreen Mode */}
            {isTheater && (
              <div className="shrink-0 px-3 sm:px-5 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-[#0E1118]/95 border-t border-white/10 flex flex-wrap items-center justify-center gap-2 sm:gap-2.5">
                {micError && (
                  <div className="w-full text-center text-[11px] text-amber-200 mb-1">
                    {micError}
                  </div>
                )}
                <button
                  type="button"
                  onClick={onToggleMute}
                  title={muted ? 'Mikrofonu aç (.)' : 'Mikrofonu kapat (.)'}
                  className={`px-3 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-medium flex items-center gap-1.5 sm:gap-2 transition-colors whitespace-nowrap ${
                    muted
                      ? 'bg-red-500/20 text-red-200 border border-red-500/40'
                      : 'bg-[#1F2533] text-white hover:bg-[#2A3244] border border-white/10'
                  }`}
                >
                  {muted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  <span>{muted ? 'Sesi aç' : 'Sessize al'}</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleDeafen}
                  className={`px-3 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-medium flex items-center gap-1.5 sm:gap-2 transition-colors whitespace-nowrap ${
                    deafened
                      ? 'bg-red-500/20 text-red-200 border border-red-500/40'
                      : 'bg-[#1F2533] text-white hover:bg-[#2A3244] border border-white/10'
                  }`}
                >
                  {deafened ? <HeadphoneOff className="w-4 h-4" /> : <Headphones className="w-4 h-4" />}
                  <span className="hidden sm:inline">{deafened ? 'Kulaklığı aç' : 'Sağırlaştır'}</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleScreenShare}
                  className={`px-3 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-medium flex items-center gap-1.5 sm:gap-2 transition-colors whitespace-nowrap ${
                    isScreenSharing
                      ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                      : 'bg-[#1F2533] text-white hover:bg-[#2A3244] border border-white/10'
                  }`}
                >
                  {isScreenSharing ? <MonitorOff className="w-4 h-4" /> : <MonitorUp className="w-4 h-4" />}
                  <span>{isScreenSharing ? 'Paylaşımı durdur' : 'Ekran paylaş'}</span>
                </button>

                <button
                  type="button"
                  onClick={cycleZoomIn}
                  className="px-3 sm:px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium bg-[#1F2533] text-white hover:bg-[#2A3244] border border-white/10 flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <ZoomIn className="w-4 h-4" />
                  <span>{zoomLevel}x</span>
                </button>

                <button
                  type="button"
                  onClick={onOpenAudioSettings}
                  title="Ses ayarları"
                  className="px-3 sm:px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium bg-[#1F2533] text-white hover:bg-[#2A3244] border border-white/10 flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <SlidersHorizontal className="w-4 h-4" />
                  <span className="hidden sm:inline">Sesler</span>
                </button>

                <button
                  type="button"
                  onClick={toggleExpanded}
                  className="px-3 sm:px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium bg-[#1F2533] text-white hover:bg-[#2A3244] border border-white/10 flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Shrink className="w-4 h-4" />
                  <span>Küçült</span>
                </button>

                <button
                  type="button"
                  onClick={onLeave}
                  className="px-3 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-medium bg-red-600 hover:bg-red-500 text-white flex items-center gap-1.5 sm:gap-2 transition-colors whitespace-nowrap"
                >
                  <PhoneOff className="w-4 h-4" />
                  <span>Ayrıl</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Participants Grid (hidden in expanded theater mode) */}
        {!isTheater && (
          <div className="w-full flex flex-col items-center gap-2">
            {/* 5-step card size presets */}
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#272C38]/85 border border-[#444D61]">
              <span className="text-[10.5px] text-[#94A0B5] px-1.5 hidden sm:inline">Boyut</span>
              {VOICE_CARD_SIZE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCardSize(opt.id)}
                  title={`Konuşma kutuları: ${opt.label}`}
                  className={`px-2 py-0.5 rounded text-[10.5px] font-semibold transition-colors ${
                    cardSize === opt.id
                      ? 'bg-[#5B73E8] text-white keep-white'
                      : 'text-[#B0BACB] hover:text-white hover:bg-[#3D4557]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div
              className={`w-full ${
                activeShare ? activeCardPreset.shareGrid : activeCardPreset.normalGrid
              }`}
            >
              {participants.map((p) => {
                const isSelf = Boolean(mySocketId && p.socketId === mySocketId);
                const connState = isSelf ? 'connected' : peerStates[p.socketId];
                const isPeerFailed = connState === 'failed' || connState === 'disconnected';
                const isPeerConnecting =
                  !isSelf && (connState === 'new' || connState === 'connecting');
                const isSpeaking =
                  !isPeerFailed &&
                  !p.reconnecting &&
                  !p.muted &&
                  speakingSocketIds.includes(p.socketId);
                return (
                <div
                  key={p.socketId}
                  className={`flex items-center justify-center border rounded-2xl transition-all duration-150 ${
                    isSpeaking
                      ? 'bg-[#203530] border-emerald-400 ring-2 ring-emerald-400/70 shadow-[0_0_24px_rgba(52,211,153,0.45)]'
                      : isPeerFailed
                        ? 'bg-[#2D3341] border-red-400/50'
                        : p.reconnecting
                          ? 'bg-[#2D3341] border-amber-400/45 opacity-80'
                          : p.screenSharing
                            ? 'bg-[#2D3341] border-emerald-400/45'
                            : 'bg-[#2D3341] border-[#444D61]'
                  } ${activeShare ? activeCardPreset.sharePad : activeCardPreset.normalPad}`}
                >
                  <div
                    className={`rounded-full shrink-0 transition-all duration-150 ${
                      isSpeaking
                        ? 'ring-3 ring-emerald-400 shadow-[0_0_18px_rgba(52,211,153,0.85)] scale-[1.03]'
                        : ''
                    }`}
                  >
                    <Avatar
                      name={p.displayName}
                      color={p.color}
                      size={activeShare ? activeCardPreset.shareAvatar : activeCardPreset.normalAvatar}
                    />
                  </div>
                  <div className={`min-w-0 ${activeShare ? 'text-left' : 'text-center'}`}>
                    <div
                      className={`inline-block max-w-full ${activeCardPreset.nameClass} font-medium truncate rounded-md transition-all duration-150 ${
                        isSpeaking
                          ? 'px-2.5 py-0.5 text-emerald-100 bg-emerald-500/20 border border-emerald-400/80 shadow-[0_0_16px_rgba(52,211,153,0.65)]'
                          : 'text-white border border-transparent px-1'
                      }`}
                    >
                      {p.displayName}
                    </div>
                    <div
                      className={`${activeCardPreset.statusClass} text-[#B0BACB] mt-0.5 flex items-center gap-1 ${
                        activeShare ? 'justify-start' : 'justify-center'
                      }`}
                    >
                    {isSpeaking ? (
                      <>
                        <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.95)] animate-pulse shrink-0" />
                        <span className="truncate text-emerald-300 font-medium">Konuşuyor</span>
                      </>
                    ) : isPeerFailed ? (
                      <>
                        <WifiOff className="w-3.5 h-3.5 text-red-400 shrink-0" />
                        <span className="truncate text-red-300">Bağlantı sorunu</span>
                      </>
                    ) : isPeerConnecting ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 text-amber-400 animate-spin shrink-0" />
                        <span className="truncate text-amber-200">Bağlanıyor...</span>
                      </>
                    ) : p.reconnecting ? (
                      <>
                        <WifiOff className="w-3.5 h-3.5 text-emerald-400/80 shrink-0" />
                        <span className="truncate text-[#CBD3E1]">Arka planda</span>
                      </>
                    ) : p.screenSharing ? (
                      <>
                        <MonitorUp className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span className="truncate text-emerald-300">Ekran paylaşıyor</span>
                      </>
                    ) : p.deafened ? (
                      <>
                        <HeadphoneOff className="w-3.5 h-3.5 text-red-400 shrink-0" />
                        <span className="truncate">Sağırlaştırıldı</span>
                      </>
                    ) : p.muted ? (
                      <>
                        <MicOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span className="truncate">Mikrofon kapalı</span>
                      </>
                    ) : (
                      <>
                        <Mic className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span className="truncate">Bağlı</span>
                      </>
                    )}
                  </div>
                </div>
              </div>
              );
            })}
            </div>
          </div>
        )}

        {/* Normal Voice & Screen Share Controls */}
        {!isTheater && (
          <div className="mt-1 sm:mt-3 flex flex-wrap items-center justify-center gap-1.5 sm:gap-2.5">
            <button
              type="button"
              onClick={onToggleMute}
              title={muted ? 'Mikrofonu aç (.)' : 'Mikrofonu kapat (.)'}
              className={`px-2.5 sm:px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                muted
                  ? 'bg-red-500/20 text-red-100 border border-red-400/45'
                  : 'bg-[#2D3341] text-white hover:bg-[#3D4557] border border-[#444D61]'
              }`}
            >
              {muted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              <span>{muted ? 'Sesi aç' : 'Sessize al'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleDeafen}
              className={`px-2.5 sm:px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                deafened
                  ? 'bg-red-500/20 text-red-100 border border-red-400/45'
                  : 'bg-[#2D3341] text-white hover:bg-[#3D4557] border border-[#444D61]'
              }`}
            >
              {deafened ? <HeadphoneOff className="w-4 h-4" /> : <Headphones className="w-4 h-4" />}
              <span className="hidden sm:inline">{deafened ? 'Kulaklığı aç' : 'Sağırlaştır'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleScreenShare}
              className={`px-2.5 sm:px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                isScreenSharing
                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                  : 'bg-[#2D3341] text-white hover:bg-[#3D4557] border border-[#444D61]'
              }`}
            >
              {isScreenSharing ? <MonitorOff className="w-4 h-4" /> : <MonitorUp className="w-4 h-4" />}
              <span className="hidden sm:inline">{isScreenSharing ? 'Durdur' : 'Ekran paylaş'}</span>
            </button>

            {activeShare && (
              <button
                type="button"
                onClick={toggleExpanded}
                className="px-2.5 sm:px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium bg-[#2D3341] text-white hover:bg-[#3D4557] border border-[#444D61] flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Expand className="w-4 h-4" />
                <span className="hidden sm:inline">Büyüt</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenAudioSettings}
              title="Ses ayarları"
              className="px-2.5 sm:px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium bg-[#2D3341] text-white hover:bg-[#3D4557] border border-[#444D61] flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <SlidersHorizontal className="w-4 h-4" />
              <span className="hidden md:inline">Ses ayarları</span>
            </button>

            <button
              type="button"
              onClick={onLeave}
              className="px-2.5 sm:px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium bg-red-600 hover:bg-red-500 text-white flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <PhoneOff className="w-4 h-4" />
              <span>Ayrıl</span>
            </button>
          </div>
        )}
        </div>

        {/* Inline Voice Lobby Chat Panel (fluid docked panel on md+, overlay drawer below md) */}
        {onSendChatMessage && chatOpen && !isTheater && (
          <aside className="absolute inset-y-0 right-0 z-30 w-[min(280px,100vw)] md:static md:z-auto md:w-[clamp(175px,24vw,300px)] shrink-0 bg-[#2D3341] border-l border-[#444D61] flex flex-col shadow-2xl md:shadow-none">
            <div className="h-11 shrink-0 px-3 border-b border-[#444D61] flex items-center justify-between gap-2 bg-[#272C38]/70">
              <div className="flex items-center gap-1.5 min-w-0">
                <MessageSquare className="w-3.5 h-3.5 text-[#A8B8FF] shrink-0" />
                <span className="text-xs font-semibold text-white truncate">Oda sohbeti</span>
                <span className="text-[10.5px] text-[#B0BACB] whitespace-nowrap font-mono-tabular">
                  ({chatMessages.length})
                </span>
              </div>
              <button
                type="button"
                onClick={() => setChatOpen(false)}
                aria-label="Sohbeti gizle"
                title="Sohbeti gizle"
                className="p-1 text-[#B0BACB] hover:text-white hover:bg-[#3D4557] rounded-md transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto px-3 py-3 space-y-2.5 chat-scroll">
              {chatMessages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center px-4 text-xs text-[#94A0B5]">
                  <MessageSquare className="w-6 h-6 mb-2 opacity-50" />
                  <p>Bu sesli odadan ilk mesajı sen gönder.</p>
                </div>
              ) : (
                chatMessages.map((msg) => {
                  const isMine = currentUserId && msg.authorId === currentUserId;
                  const time = new Date(msg.createdAt).toLocaleTimeString('tr-TR', {
                    hour: '2-digit',
                    minute: '2-digit',
                  });
                  return (
                    <div key={msg.id} className="flex items-start gap-2 group">
                      <Avatar name={msg.authorName} color={msg.authorColor} size="xs" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline gap-1.5">
                          <span
                            className={`text-xs font-medium truncate ${
                              isMine ? 'text-[#A5B4FC]' : 'text-white'
                            }`}
                          >
                            {msg.authorName}
                          </span>
                          <span className="text-[10px] text-[#8E9AAE] shrink-0">{time}</span>
                        </div>
                        {msg.content && (
                          <p className="text-xs text-[#D5DCE8] break-words whitespace-pre-wrap leading-relaxed">
                            {msg.content}
                          </p>
                        )}
                        {msg.attachment &&
                          msg.attachment.url.startsWith('/api/uploads/') &&
                          (msg.attachment.isImage ? (
                            <a
                              href={msg.attachment.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-block mt-1.5 rounded-lg overflow-hidden border border-[#444D61] max-w-full"
                            >
                              <img
                                src={msg.attachment.url}
                                alt={msg.attachment.name}
                                referrerPolicy="no-referrer"
                                className="max-h-44 max-w-full w-auto object-cover bg-[#232732]"
                              />
                            </a>
                          ) : (
                            <a
                              href={msg.attachment.url}
                              download={msg.attachment.name}
                              className="mt-1.5 flex items-center gap-2 px-2.5 py-1.5 bg-[#232732] border border-[#444D61] hover:border-[#5B73E8] rounded-lg transition-colors max-w-full"
                            >
                              <FileText className="w-4 h-4 text-[#A8B8FF] shrink-0" />
                              <div className="min-w-0 flex-1">
                                <div className="text-[11px] font-medium text-white truncate">
                                  {msg.attachment.name}
                                </div>
                                <div className="text-[10px] font-mono-tabular text-[#94A0B5]">
                                  {formatFileSize(msg.attachment.size)}
                                </div>
                              </div>
                              <Download className="w-3.5 h-3.5 text-[#B0BACB] shrink-0" />
                            </a>
                          ))}
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={chatEndRef} />
            </div>

            {chatTypingNames.length > 0 && (
              <div className="px-3 pb-1 text-[11px] text-[#94A0B5] truncate">
                {chatTypingNames.join(', ')} yazıyor...
              </div>
            )}

            {chatError && (
              <div className="mx-3 mb-1.5 px-2.5 py-1.5 text-[11px] text-red-200 bg-red-500/15 border border-red-500/30 rounded-lg">
                {chatError}
              </div>
            )}

            {chatAttachment && (
              <div className="mx-2 mb-1.5 px-2 py-1.5 bg-[#232732] border border-[#444D61] rounded-lg flex items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-1.5 min-w-0">
                  {chatAttachment.isImage && chatAttachment.url.startsWith('/api/uploads/') ? (
                    <img
                      src={chatAttachment.url}
                      alt={chatAttachment.name}
                      className="w-7 h-7 rounded object-cover shrink-0 border border-[#444D61]"
                    />
                  ) : (
                    <FileText className="w-3.5 h-3.5 text-[#A8B8FF] shrink-0" />
                  )}
                  <span className="text-white truncate">{chatAttachment.name}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setChatAttachment(null)}
                  aria-label="Eki kaldır"
                  className="text-[#B0BACB] hover:text-white shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <form
              onSubmit={(e) => void handleChatSubmit(e)}
              className="p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] border-t border-[#444D61] flex items-center gap-1.5 shrink-0"
            >
              <input
                ref={chatFileInputRef}
                type="file"
                className="hidden"
                accept=".png,.jpg,.jpeg,.gif,.webp,.pdf,.txt,.csv,.zip,.mp3,.wav,.ogg,.mp4,.webm"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) void uploadChatFile(file);
                }}
              />
              <button
                type="button"
                disabled={chatUploading || !token}
                onClick={() => chatFileInputRef.current?.click()}
                title="Resim veya dosya ekle"
                aria-label="Resim veya dosya ekle"
                className="p-1.5 rounded-lg text-[#B0BACB] hover:text-white hover:bg-[#3D4557] disabled:opacity-45 transition-colors shrink-0"
              >
                {chatUploading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Paperclip className="w-3.5 h-3.5" />
                )}
              </button>
              <input
                type="text"
                maxLength={2000}
                value={chatInput}
                onChange={(e) => handleChatInputChange(e.target.value)}
                onPaste={(e) => {
                  const item = Array.from(e.clipboardData.items).find((it) =>
                    it.type.startsWith('image/')
                  );
                  const file = item?.getAsFile();
                  if (file) {
                    e.preventDefault();
                    void uploadChatFile(file);
                  }
                }}
                placeholder={`${channelName} odasına yaz...`}
                className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-[#232732] border border-[#444D61] rounded-lg text-white placeholder-[#828FA6] focus:outline-none focus:border-[#5B73E8]"
              />
              <button
                type="submit"
                disabled={chatSending || chatUploading || (!chatInput.trim() && !chatAttachment)}
                aria-label="Mesaj gönder"
                className="p-1.5 rounded-lg bg-[#5B73E8] hover:bg-[#4D64D8] disabled:opacity-50 text-white keep-white transition-colors shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </aside>
        )}
      </div>
    </div>
  );
}
