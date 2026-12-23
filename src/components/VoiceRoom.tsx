import { Mic, MicOff, Headphones, HeadphoneOff, PhoneOff, Volume2 } from 'lucide-react';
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
}: VoicePanelProps) {
  return (
    <div className="flex flex-col h-full flex-1 bg-[#1E222B]">
      <header className="h-14 shrink-0 px-5 border-b border-[#2B313E] flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <Volume2 className="w-5 h-5 text-emerald-400" />
          <h1 className="text-[15px] font-semibold text-white">{channelName}</h1>
          <span className="text-xs text-[#7F8B9F] border-l border-[#2B313E] pl-3">
            {participants.length} kişi · {livekitConfigured ? 'LiveKit' : 'WebRTC P2P'}
          </span>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-6 flex flex-col items-center justify-center">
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

        <div className="mt-8 flex items-center gap-3">
          <button
            type="button"
            onClick={onToggleMute}
            className={`px-4 py-2.5 rounded-xl text-sm font-medium flex items-center gap-2 transition-colors ${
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
            className={`px-4 py-2.5 rounded-xl text-sm font-medium flex items-center gap-2 transition-colors ${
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
            className="px-4 py-2.5 rounded-xl text-sm font-medium bg-red-600 hover:bg-red-500 text-white flex items-center gap-2 transition-colors"
          >
            <PhoneOff className="w-4 h-4" />
            <span>Ayrıl</span>
          </button>
        </div>
      </div>
    </div>
  );
}
