import { useEffect } from 'react';
import { Phone, PhoneOff, Volume2 } from 'lucide-react';
import { Avatar } from './Avatar';
import type { CallInvite } from '../types';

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
      className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-[max(1rem,env(safe-area-inset-right))] z-[60] w-[320px] max-w-[calc(100vw-2rem)] bg-[#171A21] border border-emerald-500/40 rounded-2xl shadow-2xl p-4 space-y-3.5"
    >
      <div className="flex items-center gap-3 min-w-0">
        <div className="relative shrink-0">
          <Avatar name={call.callerDisplayName} color={call.callerColor} size="md" online showPresence />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold text-white truncate">
            {call.callerDisplayName}
          </div>
          <div className="text-xs text-[#9AA4B8] mt-0.5 flex items-center gap-1.5 min-w-0">
            <Volume2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 animate-pulse" />
            <span className="truncate">{call.channelName}</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => onAccept(call)}
          className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium transition-colors"
        >
          <Phone className="w-3.5 h-3.5" />
          <span>Kabul et</span>
        </button>
        <button
          type="button"
          onClick={() => onReject(call)}
          className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-red-600/90 hover:bg-red-500 text-white text-xs font-medium transition-colors"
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
      className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-[max(1rem,env(safe-area-inset-right))] z-[60] w-[300px] max-w-[calc(100vw-2rem)] bg-[#171A21] border border-[#2B313E] rounded-2xl shadow-2xl p-3.5 flex items-center gap-3"
    >
      <Avatar name={call.calleeDisplayName} color={call.calleeColor} size="sm" online showPresence />
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium text-white truncate">{call.calleeDisplayName}</div>
        <div className="text-[11px] text-emerald-400 truncate">Aranıyor · {call.channelName}</div>
      </div>
      <button
        type="button"
        onClick={() => onCancel(call)}
        className="px-2.5 py-1.5 rounded-lg bg-red-600/90 hover:bg-red-500 text-white text-xs font-medium transition-colors shrink-0"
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
      className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-[max(1rem,env(safe-area-inset-right))] z-[60] max-w-[calc(100vw-2rem)] bg-[#171A21] border border-[#2B313E] rounded-xl shadow-2xl px-4 py-2.5 text-xs text-[#E6E9F0]"
    >
      {message}
    </div>
  );
}
