import { Mic, MicOff, Headphones, HeadphoneOff, PhoneOff, Volume2, Menu } from 'lucide-react';
import { Avatar } from './Avatar';
import type { VoiceParticipant } from '../types';

interface VoicePanelProps {
  channelName: string;
  participants: VoiceParticipant[];
  muted: boolean;
  deafened: boolean;
  micError: string;
  livekitConfigured: boolean;
  onToggleMute: () => void;
  onToggleDeafen: () => void;
  onLeave: () => void;
  onOpenMobileNav: () => void;
}

export function VoiceBar({
  channelName,
  muted,
  deafened,
  onToggleMute,
  onToggleDeafen,
  onLeave,
}: {
  channelName: string;
  muted: boolean;
  deafened: boolean;
  onToggleMute: () => void;
  onToggleDeafen: () => void;
  onLeave: () => void;
}) {
  return (
    <div className="px-3 py-2.5 bg-[#12151B] border-t border-[#2B313E]">
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-400">
            <Volume2 className="w-3.5 h-3.5 shrink-0" />
            <span>Ses bağlı</span>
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
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={onToggleMute}
          className={`flex items-center justify-center gap-1.5 py-1.5 text-xs rounded-md transition-colors ${
            muted
              ? 'bg-red-500/15 text-red-300 border border-red-500/30'
              : 'bg-[#1D212B] text-[#CBD3E1] hover:bg-[#252A35]'
          }`}
        >
          {muted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
          <span>{muted ? 'Kapalı' : 'Mikrofon'}</span>
        </button>
        <button
          type="button"
          onClick={onToggleDeafen}
          className={`flex items-center justify-center gap-1.5 py-1.5 text-xs rounded-md transition-colors ${
            deafened
              ? 'bg-red-500/15 text-red-300 border border-red-500/30'
              : 'bg-[#1D212B] text-[#CBD3E1] hover:bg-[#252A35]'
          }`}
        >
          {deafened ? <HeadphoneOff className="w-3.5 h-3.5" /> : <Headphones className="w-3.5 h-3.5" />}
          <span>{deafened ? 'Sağır' : 'Kulaklık'}</span>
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
  micError,
  livekitConfigured,
  onToggleMute,
  onToggleDeafen,
  onLeave,
  onOpenMobileNav,
}: VoicePanelProps) {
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
        <span className="sm:hidden text-xs text-[#7F8B9F] whitespace-nowrap shrink-0">
          {participants.length} kişi
        </span>
      </header>

      <div className="flex-1 overflow-y-auto px-4 sm:px-6 pt-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] flex flex-col items-center justify-center">
        {micError && (
          <div className="mb-6 max-w-md w-full px-4 py-3 text-xs text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded-xl text-center">
            {micError}
          </div>
        )}

        <div className="w-full max-w-3xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {participants.map((p) => (
            <div
              key={p.socketId}
              className="flex flex-col items-center justify-center gap-3 p-6 bg-[#171A21] border border-[#2B313E] rounded-2xl"
            >
              <Avatar name={p.displayName} color={p.color} size="lg" />
              <div className="text-center">
                <div className="text-sm font-medium text-white">{p.displayName}</div>
                <div className="text-xs text-[#8F9BB2] mt-0.5 flex items-center justify-center gap-1.5">
                  {p.deafened ? (
                    <>
                      <HeadphoneOff className="w-3.5 h-3.5 text-red-400" />
                      <span>Sağırlaştırıldı</span>
                    </>
                  ) : p.muted ? (
                    <>
                      <MicOff className="w-3.5 h-3.5 text-amber-400" />
                      <span>Mikrofon kapalı</span>
                    </>
                  ) : (
                    <>
                      <Mic className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Bağlı</span>
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-6 sm:mt-8 flex flex-wrap items-center justify-center gap-2.5 sm:gap-3">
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
