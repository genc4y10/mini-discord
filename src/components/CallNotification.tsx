import { useEffect } from 'react';
import { Phone, PhoneOff, Volume2, MessageSquare, X } from 'lucide-react';
import { Avatar } from './Avatar';
import type { CallInvite } from '../types';

export interface MessageToastItem {
  id: string;
  channelId: string;
  isDm: boolean;
  authorName: string;
  authorColor: string;
  channelLabel: string;
  preview: string;
}

interface IncomingCallToastProps {
  call: CallInvite;
  onAccept: (call: CallInvite) => void;
  onReject: (call: CallInvite) => void;
}

export function IncomingCallToast({ call, onAccept, onReject }: IncomingCallToastProps) {
  // Subtle synthesized ring chime while incoming call toast is visible
  useEffect(() => {
    let ctx: AudioContext | null = null;
    let stopped = false;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

    const playChime = () => {
      if (stopped || !AudioCtx) return;
      try {
        if (!ctx || ctx.state === 'closed') {
          ctx = new AudioCtx();
        }
        if (ctx.state === 'suspended') {
          void ctx.resume().catch(() => undefined);
        }
        const now = ctx.currentTime;
        const notes = [587.33, 880]; // D5 -> A5 soft chime
        notes.forEach((freq, idx) => {
          if (!ctx) return;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now + idx * 0.16);
          gain.gain.setValueAtTime(0.0001, now + idx * 0.16);
          gain.gain.exponentialRampToValueAtTime(0.07, now + idx * 0.16 + 0.03);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.16 + 0.36);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + idx * 0.16);
          osc.stop(now + idx * 0.16 + 0.38);
        });
      } catch {
        // Ignore autoplay restrictions
      }
    };

    playChime();
    const timer = window.setInterval(playChime, 2600);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      if (ctx) {
        void ctx.close().catch(() => undefined);
      }
    };
  }, [call.callId]);

  return (
    <div
      role="alertdialog"
      aria-live="assertive"
      aria-label={`${call.callerDisplayName} seni arıyor`}
      className="fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] right-[max(0.75rem,env(safe-area-inset-right))] z-[60] w-[288px] max-w-[calc(100vw-1.5rem)] bg-[#2D3341] border border-emerald-400/50 rounded-xl shadow-2xl p-3 space-y-2.5"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="relative shrink-0">
          <Avatar name={call.callerDisplayName} color={call.callerColor} size="sm" online showPresence />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-semibold text-white truncate">
            {call.callerDisplayName}
          </div>
          <div className="text-[11px] text-[#B0BACB] mt-0.5 flex items-center gap-1 min-w-0">
            <Volume2 className="w-3 h-3 text-emerald-400 shrink-0 animate-pulse" />
            <span className="truncate">{call.channelName}</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() => onAccept(call)}
          className="flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium transition-colors"
        >
          <Phone className="w-3.5 h-3.5" />
          <span>Kabul et</span>
        </button>
        <button
          type="button"
          onClick={() => onReject(call)}
          className="flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg bg-red-600/90 hover:bg-red-500 text-white text-xs font-medium transition-colors"
        >
          <PhoneOff className="w-3.5 h-3.5" />
          <span>Reddet</span>
        </button>
      </div>
    </div>
  );
}

interface OutgoingCallToastProps {
  call: CallInvite;
  onCancel: (call: CallInvite) => void;
}

export function OutgoingCallToast({ call, onCancel }: OutgoingCallToastProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] right-[max(0.75rem,env(safe-area-inset-right))] z-[60] w-[276px] max-w-[calc(100vw-1.5rem)] bg-[#2D3341] border border-[#444D61] rounded-xl shadow-2xl p-3 flex items-center gap-2.5"
    >
      <Avatar name={call.calleeDisplayName} color={call.calleeColor} size="sm" online showPresence />
      <div className="min-w-0 flex-1">
        <div className="text-xs font-medium text-white truncate">{call.calleeDisplayName}</div>
        <div className="text-[11px] text-emerald-300 truncate">Aranıyor · {call.channelName}</div>
      </div>
      <button
        type="button"
        onClick={() => onCancel(call)}
        className="px-2.5 py-1 rounded-lg bg-red-600/90 hover:bg-red-500 text-white text-[11px] font-medium transition-colors shrink-0"
      >
        İptal
      </button>
    </div>
  );
}

export function CallStatusToast({ message }: { message: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] right-[max(0.75rem,env(safe-area-inset-right))] z-[60] max-w-[calc(100vw-1.5rem)] bg-[#2D3341] border border-[#444D61] rounded-xl shadow-2xl px-3.5 py-2 text-xs text-[#EEF2F7]"
    >
      {message}
    </div>
  );
}

export function MessageNotificationStack({
  items,
  hasBottomCallToast,
  onOpen,
  onDismiss,
}: {
  items: MessageToastItem[];
  hasBottomCallToast: boolean;
  onOpen: (item: MessageToastItem) => void;
  onDismiss: (id: string) => void;
}) {
  if (items.length === 0) return null;

  return (
    <div
      className={`fixed right-[max(0.75rem,env(safe-area-inset-right))] z-[59] flex flex-col gap-2 w-[288px] max-w-[calc(100vw-1.5rem)] ${
        hasBottomCallToast
          ? 'bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))+6.75rem)]'
          : 'bottom-[max(0.75rem,env(safe-area-inset-bottom))]'
      }`}
      aria-live="polite"
      aria-label="Yeni mesaj bildirimleri"
    >
      {items.map((item) => (
        <div
          key={item.id}
          role="status"
          className="bg-[#2D3341] border border-[#5B73E8]/45 rounded-xl shadow-2xl p-2.5 flex items-start gap-2.5 transition-transform"
        >
          <button
            type="button"
            onClick={() => onOpen(item)}
            className="flex-1 min-w-0 flex items-start gap-2.5 text-left group"
          >
            <Avatar name={item.authorName} color={item.authorColor} size="sm" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-xs font-semibold text-white truncate group-hover:text-[#A8B8FF] transition-colors">
                  {item.authorName}
                </span>
                <span className="text-[10px] text-[#94A0B5] shrink-0 truncate max-w-[100px] flex items-center gap-0.5">
                  <MessageSquare className="w-2.5 h-2.5 shrink-0" />
                  <span className="truncate">{item.channelLabel}</span>
                </span>
              </div>
              <p className="text-[11px] text-[#D1D8E5] mt-0.5 line-clamp-2 break-words leading-snug">
                {item.preview}
              </p>
            </div>
          </button>
          <button
            type="button"
            onClick={() => onDismiss(item.id)}
            aria-label="Bildirimi kapat"
            className="p-1 text-[#94A0B5] hover:text-white hover:bg-[#3D4557] rounded-md transition-colors shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
