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
  onToggleMute: () => void;
  onToggleDeafen: () => void;
  onToggleScreenShare: () => void;
  onLeave: () => void;
  onOpenMobileNav: () => void;
}

function ScreenVideoTile({
  entry,
  deafened,
}: {
  entry: ScreenShareEntry;
  deafened: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.srcObject = entry.stream;
    void el.play().catch(() => undefined);
    return () => {
      el.srcObject = null;
    };
  }, [entry.stream]);

  useEffect(() => {
    function handleFsChange() {
      setIsFullscreen(document.fullscreenElement === containerRef.current);
    }
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  function toggleFullscreen() {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement === el) {
      void document.exitFullscreen?.().catch(() => undefined);
    } else {
      void el.requestFullscreen?.().catch(() => undefined);
    }
  }

  return (
    <div
      ref={containerRef}
      className="relative w-full bg-[#0D0F14] border border-[#2B313E] rounded-2xl overflow-hidden shadow-xl flex items-center justify-center"
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={entry.isLocal || deafened}
        className="w-full max-h-[56dvh] aspect-video object-contain bg-black"
      />
      <div className="absolute top-3 left-3 flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/70 backdrop-blur-sm border border-white/10 text-xs font-medium text-white">
        <MonitorUp className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        <span className="truncate max-w-[200px]">
          {entry.isLocal ? 'Ekranın paylaşılıyor' : `${entry.displayName} ekran paylaşıyor`}
        </span>
      </div>
      <button
        type="button"
        onClick={toggleFullscreen}
        title={isFullscreen ? 'Tam ekrandan çık' : 'Tam ekran'}
        aria-label={isFullscreen ? 'Tam ekrandan çık' : 'Tam ekran'}
        className="absolute top-3 right-3 p-2 rounded-lg bg-black/70 hover:bg-black/90 text-white border border-white/10 transition-colors"
      >
        {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
      </button>
    </div>
  );
}

export function VoiceBar({
  channelName,
  muted,
  deafened,
  isScreenSharing,
  onToggleMute,
  onToggleDeafen,
  onToggleScreenShare,
  onLeave,
}: {
  channelName: string;
  muted: boolean;
  deafened: boolean;
  isScreenSharing: boolean;
  onToggleMute: () => void;
  onToggleDeafen: () => void;
  onToggleScreenShare: () => void;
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
      <div className="grid grid-cols-3 gap-1.5">
        <button
          type="button"
          onClick={onToggleMute}
          title={muted ? 'Mikrofonu aç' : 'Mikrofonu kapat'}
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
  onToggleMute,
  onToggleDeafen,
  onToggleScreenShare,
  onLeave,
  onOpenMobileNav,
}: VoicePanelProps) {
  const [selectedShareId, setSelectedShareId] = useState<string | null>(null);

  const activeShare =
    screenShares.find((s) => s.socketId === selectedShareId) ?? screenShares[0] ?? null;

  useEffect(() => {
    if (screenShares.length === 0) {
      setSelectedShareId(null);
    } else if (!selectedShareId || !screenShares.some((s) => s.socketId === selectedShareId)) {
      setSelectedShareId(screenShares[0].socketId);
    }
  }, [screenShares, selectedShareId]);

  return (
    <div className="flex flex-col h-full min-w-0 flex-1 bg-[#1E222B]">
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
            {participants.length} kişi · {livekitConfigured ? 'LiveKit' : 'WebRTC P2P'}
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
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-4 sm:px-6 pt-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] flex flex-col items-center justify-center gap-5">
        {micError && (
          <div className="max-w-lg w-full px-4 py-3 text-xs text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded-xl text-center">
            {micError}
          </div>
        )}

        {/* Active Screen Share Stage */}
        {activeShare && (
          <div className="w-full max-w-5xl space-y-2.5">
            <ScreenVideoTile entry={activeShare} deafened={deafened} />
            {screenShares.length > 1 && (
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {screenShares.map((entry) => (
                  <button
                    key={entry.socketId}
                    type="button"
                    onClick={() => setSelectedShareId(entry.socketId)}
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
          </div>
        )}

        {/* Participants Grid */}
        <div
          className={`w-full ${
            activeShare
              ? 'max-w-5xl grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5'
              : 'max-w-3xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4'
          }`}
        >
          {participants.map((p) => (
            <div
              key={p.socketId}
              className={`flex items-center justify-center bg-[#171A21] border rounded-2xl ${
                p.screenSharing ? 'border-emerald-500/40' : 'border-[#2B313E]'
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
                  {p.screenSharing ? (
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
          ))}
        </div>

        {/* Voice & Screen Share Controls */}
        <div className="mt-2 sm:mt-4 flex flex-wrap items-center justify-center gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={onToggleMute}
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

          <button
            type="button"
            onClick={onLeave}
            className="px-3.5 sm:px-4 py-2.5 rounded-xl text-sm font-medium bg-red-600 hover:bg-red-500 text-white flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <PhoneOff className="w-4 h-4" />
            <span>Ayrıl</span>
          </button>
        </div>
      </div>
    </div>
  );
}
