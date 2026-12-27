import { useEffect, useRef, useState } from 'react';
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
} from 'lucide-react';
import { Avatar } from './Avatar';
import type { VoiceParticipant } from '../types';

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
    <div className="px-3 py-2.5 bg-[#12151B] border-t border-[#2B313E]">
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-400">
            <Volume2 className="w-3.5 h-3.5 shrink-0" />
            <span>{isScreenSharing ? 'Ses + ekran bağlı' : 'Ses bağlı'}</span>
          </div>
          <div className="text-[11px] text-[#8F9BB2] truncate">{channelName}</div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onOpenAudioSettings}
            title="Ses ayarları"
            aria-label="Ses ayarları"
            className="p-1.5 text-[#9AA4B8] hover:text-white hover:bg-[#252A35] rounded-lg transition-colors"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onLeave}
            title="Sesten ayrıl"
            aria-label="Sesten ayrıl"
            className="p-1.5 text-[#9AA4B8] hover:text-red-400 hover:bg-[#252A35] rounded-lg transition-colors"
          >
            <PhoneOff className="w-4 h-4" />
          </button>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        <button
          type="button"
          onClick={onToggleMute}
          title={muted ? 'Mikrofonu aç (.)' : 'Mikrofonu kapat (.)'}
          className={`flex items-center justify-center gap-1 py-1.5 text-[11px] rounded-md transition-colors ${
            muted
              ? 'bg-red-500/15 text-red-300 border border-red-500/30'
              : 'bg-[#1D212B] text-[#CBD3E1] hover:bg-[#252A35]'
          }`}
        >
          {muted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
          <span className="truncate">{muted ? 'Kapalı' : 'Mikrofon'}</span>
        </button>
        <button
          type="button"
          onClick={onToggleDeafen}
          title={deafened ? 'Kulaklığı aç' : 'Sağırlaştır'}
          className={`flex items-center justify-center gap-1 py-1.5 text-[11px] rounded-md transition-colors ${
            deafened
              ? 'bg-red-500/15 text-red-300 border border-red-500/30'
              : 'bg-[#1D212B] text-[#CBD3E1] hover:bg-[#252A35]'
          }`}
        >
          {deafened ? <HeadphoneOff className="w-3.5 h-3.5" /> : <Headphones className="w-3.5 h-3.5" />}
          <span className="truncate">{deafened ? 'Sağır' : 'Kulaklık'}</span>
        </button>
        <button
          type="button"
          onClick={onToggleScreenShare}
          title={isScreenSharing ? 'Ekran paylaşımını durdur' : 'Ekran paylaş'}
          className={`flex items-center justify-center gap-1 py-1.5 text-[11px] rounded-md transition-colors ${
            isScreenSharing
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
              : 'bg-[#1D212B] text-[#CBD3E1] hover:bg-[#252A35]'
          }`}
        >
          {isScreenSharing ? <MonitorOff className="w-3.5 h-3.5" /> : <MonitorUp className="w-3.5 h-3.5" />}
          <span className="truncate">{isScreenSharing ? 'Durdur' : 'Ekran'}</span>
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

  const stageRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const activeShare =
    screenShares.find((s) => s.socketId === selectedShareId) ?? screenShares[0] ?? null;

  useEffect(() => {
    if (screenShares.length === 0) {
      setSelectedShareId(null);
      setIsExpanded(false);
      setZoomLevel(1);
      if (document.fullscreenElement) {
        void document.exitFullscreen?.().catch(() => undefined);
      }
    } else if (!selectedShareId || !screenShares.some((s) => s.socketId === selectedShareId)) {
      setSelectedShareId(screenShares[0].socketId);
    }
  }, [screenShares, selectedShareId]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !activeShare) return;
    el.srcObject = activeShare.stream;
    void el.play().catch(() => undefined);
    return () => {
      el.srcObject = null;
    };
  }, [activeShare]);

  useEffect(() => {
    function handleFsChange() {
      const active = document.fullscreenElement === stageRef.current;
      setIsFullscreen(active);
      if (active) setIsExpanded(true);
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && isExpanded && !document.fullscreenElement) {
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
    <div className="flex flex-col h-full min-w-0 flex-1 bg-[#1E222B]">
      {!isTheater && (
        <header className="min-h-14 shrink-0 px-3 sm:px-5 pt-[env(safe-area-inset-top)] border-b border-[#2B313E] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onOpenMobileNav}
              aria-label="Menüyü aç"
              className="lg:hidden p-1.5 -ml-1 text-[#9AA4B8] hover:text-white hover:bg-[#252A35] rounded-lg transition-colors shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <Volume2 className="w-5 h-5 text-emerald-400 shrink-0" />
            <h1 className="text-[15px] font-semibold text-white truncate">{channelName}</h1>
            <span className="hidden sm:inline text-xs text-[#7F8B9F] border-l border-[#2B313E] pl-3 whitespace-nowrap">
              {participants.length} kişi · {livekitConfigured ? 'LiveKit' : turnConfigured ? 'WebRTC + TURN' : 'WebRTC P2P'}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {screenShares.length > 0 && (
              <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-1 rounded-md whitespace-nowrap">
                <MonitorUp className="w-3.5 h-3.5" />
                <span>Canlı ekran</span>
              </span>
            )}
            <span className="sm:hidden text-xs text-[#7F8B9F] whitespace-nowrap">
              {participants.length} kişi
            </span>
            {onReconnectVoice && (
              <button
                type="button"
                onClick={onReconnectVoice}
                title="Sesi yeniden bağla"
                aria-label="Sesi yeniden bağla"
                className="p-1.5 text-[#9AA4B8] hover:text-white hover:bg-[#252A35] rounded-lg transition-colors"
              >
                <RefreshCw className="w-4 h-4" />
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
                    ? 'bg-[#252A35] text-white'
                    : 'text-[#9AA4B8] hover:text-white hover:bg-[#252A35]'
                }`}
              >
                <Users className="w-4 h-4" />
              </button>
            )}
          </div>
        </header>
      )}

      <div
        className={`flex-1 flex flex-col items-center ${
          isTheater
            ? 'p-0 overflow-hidden'
            : 'overflow-y-auto px-4 sm:px-6 pt-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] justify-center gap-5'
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
                  <span className="hidden sm:inline text-xs text-[#7F8B9F] truncate">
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
                  : `relative w-full bg-[#0D0F14] border border-[#2B313E] rounded-2xl overflow-hidden shadow-xl flex items-center justify-center`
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
                        ? 'bg-[#4F6BF6]/20 border-[#4F6BF6] text-white'
                        : 'bg-[#171A21] border-[#2B313E] text-[#9AA4B8] hover:text-white'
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
          <div
            className={`w-full ${
              activeShare
                ? 'max-w-5xl grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5'
                : 'max-w-3xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4'
            }`}
          >
            {participants.map((p) => {
              const isSelf = Boolean(mySocketId && p.socketId === mySocketId);
              const connState = isSelf ? 'connected' : peerStates[p.socketId];
              const isPeerFailed = connState === 'failed' || connState === 'disconnected';
              const isPeerConnecting =
                !isSelf && (connState === 'new' || connState === 'connecting');
              return (
              <div
                key={p.socketId}
                className={`flex items-center justify-center bg-[#171A21] border rounded-2xl ${
                  isPeerFailed
                    ? 'border-red-500/45'
                    : p.reconnecting
                      ? 'border-amber-500/40 opacity-80'
                      : p.screenSharing
                        ? 'border-emerald-500/40'
                        : 'border-[#2B313E]'
                } ${activeShare ? 'flex-row gap-2.5 p-3' : 'flex-col gap-3 p-6'}`}
              >
                <Avatar name={p.displayName} color={p.color} size={activeShare ? 'sm' : 'lg'} />
                <div className={`min-w-0 ${activeShare ? 'text-left' : 'text-center'}`}>
                  <div className="text-sm font-medium text-white truncate">{p.displayName}</div>
                  <div
                    className={`text-xs text-[#8F9BB2] mt-0.5 flex items-center gap-1.5 ${
                      activeShare ? 'justify-start' : 'justify-center'
                    }`}
                  >
                    {isPeerFailed ? (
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
        )}

        {/* Normal Voice & Screen Share Controls */}
        {!isTheater && (
          <div className="mt-2 sm:mt-4 flex flex-wrap items-center justify-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={onToggleMute}
              title={muted ? 'Mikrofonu aç (.)' : 'Mikrofonu kapat (.)'}
              className={`px-3.5 sm:px-4 py-2.5 rounded-xl text-sm font-medium flex items-center gap-2 transition-colors whitespace-nowrap ${
                muted
                  ? 'bg-red-500/20 text-red-200 border border-red-500/40'
                  : 'bg-[#252A35] text-white hover:bg-[#2F3645]'
              }`}
            >
              {muted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              <span>{muted ? 'Sesi aç' : 'Sessize al'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleDeafen}
              className={`px-3.5 sm:px-4 py-2.5 rounded-xl text-sm font-medium flex items-center gap-2 transition-colors whitespace-nowrap ${
                deafened
                  ? 'bg-red-500/20 text-red-200 border border-red-500/40'
                  : 'bg-[#252A35] text-white hover:bg-[#2F3645]'
              }`}
            >
              {deafened ? <HeadphoneOff className="w-4 h-4" /> : <Headphones className="w-4 h-4" />}
              <span>{deafened ? 'Kulaklığı aç' : 'Sağırlaştır'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleScreenShare}
              className={`px-3.5 sm:px-4 py-2.5 rounded-xl text-sm font-medium flex items-center gap-2 transition-colors whitespace-nowrap ${
                isScreenSharing
                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                  : 'bg-[#252A35] text-white hover:bg-[#2F3645]'
              }`}
            >
              {isScreenSharing ? <MonitorOff className="w-4 h-4" /> : <MonitorUp className="w-4 h-4" />}
              <span>{isScreenSharing ? 'Paylaşımı durdur' : 'Ekran paylaş'}</span>
            </button>

            {activeShare && (
              <button
                type="button"
                onClick={toggleExpanded}
                className="px-3.5 sm:px-4 py-2.5 rounded-xl text-sm font-medium bg-[#252A35] text-white hover:bg-[#2F3645] flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <Expand className="w-4 h-4" />
                <span>Ekranı büyüt</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenAudioSettings}
              title="Ses ayarları"
              className="px-3.5 sm:px-4 py-2.5 rounded-xl text-sm font-medium bg-[#252A35] text-white hover:bg-[#2F3645] flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <SlidersHorizontal className="w-4 h-4" />
              <span>Ses ayarları</span>
            </button>

            <button
              type="button"
              onClick={onLeave}
              className="px-3.5 sm:px-4 py-2.5 rounded-xl text-sm font-medium bg-red-600 hover:bg-red-500 text-white flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <PhoneOff className="w-4 h-4" />
              <span>Ayrıl</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
