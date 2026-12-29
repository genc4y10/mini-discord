import { useCallback, useEffect, useRef, useState } from 'react';
import {
  MonitorUp,
  Volume2,
  VolumeX,
  Mic,
  Headphones,
  SlidersHorizontal,
  X,
  RefreshCw,
  Square,
  Play,
  Camera,
  Smartphone,
} from 'lucide-react';

export interface AudioSettings {
  outgoingVolume: number; // 0 to 2 (1 = 100%)
  incomingVolume: number; // 0 to 2 (1 = 100%)
  screenShareVolume: number; // 0 to 1 (0.45 = 45%)
  duckScreenAudio: boolean;
  inputDeviceId: string; // '' = system default
  outputDeviceId: string; // '' = system default
}

type SinkAudioElement = HTMLAudioElement & {
  setSinkId?: (sinkId: string) => Promise<void>;
};

async function applySinkIdSafe(el: HTMLAudioElement, deviceId: string): Promise<void> {
  const sinkEl = el as SinkAudioElement;
  if (typeof sinkEl.setSinkId !== 'function') return;
  try {
    await sinkEl.setSinkId(deviceId || 'default');
  } catch {
    try {
      await sinkEl.setSinkId('');
    } catch {
      // Device no longer available or browser blocked sink change
    }
  }
}

export type ShareSourceMode = 'screen' | 'camera-rear' | 'camera-front';

interface ShareScreenModalProps {
  onCancel: () => void;
  onStartShare: (options: { includeAudio: boolean; source: ShareSourceMode }) => void;
}

export function ShareScreenModal({ onCancel, onStartShare }: ShareScreenModalProps) {
  const canScreenShare =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === 'function');
  const isMobileUa =
    typeof navigator !== 'undefined' &&
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);

  const [source, setSource] = useState<ShareSourceMode>(() =>
    canScreenShare && !isMobileUa ? 'screen' : canScreenShare ? 'screen' : 'camera-rear'
  );
  const [includeAudio, setIncludeAudio] = useState(() => !isMobileUa);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCancel]);

  const sources: Array<{
    id: ShareSourceMode;
    label: string;
    desc: string;
    disabled?: boolean;
    icon: typeof MonitorUp;
  }> = [
    {
      id: 'screen',
      label: 'Ekran',
      desc: canScreenShare ? 'Ekran veya pencere' : 'Bu cihazda desteklenmiyor',
      disabled: !canScreenShare,
      icon: MonitorUp,
    },
    {
      id: 'camera-rear',
      label: 'Arka Kamera',
      desc: 'Mobil / canlı görüntü',
      icon: Camera,
    },
    {
      id: 'camera-front',
      label: 'Ön Kamera',
      desc: 'Özçekim / yüz kamerası',
      icon: Smartphone,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-950/55 backdrop-blur-[2px]"
      onClick={onCancel}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-screen-modal-title"
        className="w-full max-w-[370px] bg-[#2D3341] border border-[#444D61] rounded-xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2.5 px-4 pt-3.5 pb-3 border-b border-[#3D4557] bg-[#272C38]/80">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#5B73E8]/20 border border-[#5B73E8]/35 flex items-center justify-center shrink-0">
              {source === 'screen' ? (
                <MonitorUp className="w-4 h-4 text-[#A8B8FF]" />
              ) : (
                <Camera className="w-4 h-4 text-[#A8B8FF]" />
              )}
            </div>
            <h2 id="share-screen-modal-title" className="text-sm font-semibold text-white truncate">
              {source === 'screen' ? 'Ekran Paylaşımı' : 'Kamera Paylaşımı'}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Kapat (ESC)"
            title="Kapat (ESC)"
            onClick={onCancel}
            className="p-1 text-[#B0BACB] hover:text-white rounded-md hover:bg-[#3D4557] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          {/* Source picker */}
          <div className="grid grid-cols-3 gap-1.5">
            {sources.map((opt) => {
              const Icon = opt.icon;
              const active = source === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={opt.disabled}
                  onClick={() => setSource(opt.id)}
                  className={`p-2 rounded-lg border text-center flex flex-col items-center gap-1 transition-colors ${
                    opt.disabled
                      ? 'opacity-45 cursor-not-allowed bg-[#232732] border-[#3D4557] text-[#94A0B5]'
                      : active
                        ? 'bg-[#5B73E8]/20 border-[#5B73E8] text-white'
                        : 'bg-[#232732] border-[#444D61] text-[#D1D8E5] hover:border-[#5B73E8]/60 hover:text-white'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${active ? 'text-[#A8B8FF]' : ''}`} />
                  <span className="text-[11px] font-medium leading-tight">{opt.label}</span>
                </button>
              );
            })}
          </div>

          {!canScreenShare && (
            <div className="px-2.5 py-2 rounded-lg bg-amber-500/15 border border-amber-400/35 text-[11px] text-amber-100 leading-snug">
              Bu mobil tarayıcı doğrudan ekran yakalamayı desteklemiyor. Arka veya ön kameranı paylaşarak odaya canlı görüntü aktarabilirsin.
            </div>
          )}

          {canScreenShare && isMobileUa && source === 'screen' && (
            <div className="px-2.5 py-2 rounded-lg bg-[#232732] border border-[#3D4557] text-[11px] text-[#B0BACB] leading-snug">
              Cihaz ekran paylaşımını kısıtlarsa <strong>Arka Kamera</strong> veya <strong>Ön Kamera</strong> seçeneğini kullanabilirsin.
            </div>
          )}

          <label className="flex items-start gap-2.5 p-2.5 rounded-lg bg-[#232732] border border-[#444D61] cursor-pointer hover:border-[#5B73E8]/60 transition-colors">
            <input
              type="checkbox"
              checked={includeAudio}
              onChange={(e) => setIncludeAudio(e.target.checked)}
              className="mt-0.5 w-3.5 h-3.5 accent-[#5B73E8] shrink-0"
            />
            <div className="space-y-0.5 min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-medium text-white">
                {includeAudio ? (
                  <Volume2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5 text-[#94A0B5] shrink-0" />
                )}
                <span>{source === 'screen' ? 'Ekran sesini paylaş' : 'Ortam sesini paylaş'}</span>
              </div>
              <p className="text-[10.5px] text-[#94A0B5] leading-snug">
                Biri konuşurken paylaşılan ses otomatik kısılır.
              </p>
            </div>
          </label>

          <div className="flex items-center justify-end gap-2 pt-0.5">
            <button
              type="button"
              onClick={onCancel}
              className="px-3 py-1.5 text-xs font-medium text-[#D1D8E5] bg-[#343B4A] hover:bg-[#3D4557] border border-[#444D61] rounded-lg transition-colors"
            >
              Vazgeç
            </button>
            <button
              type="button"
              onClick={() => onStartShare({ includeAudio, source })}
              className="px-3.5 py-1.5 text-xs font-medium text-white keep-white bg-[#5B73E8] hover:bg-[#4D64D8] rounded-lg transition-colors flex items-center gap-1.5"
            >
              {source === 'screen' ? (
                <MonitorUp className="w-3.5 h-3.5" />
              ) : (
                <Camera className="w-3.5 h-3.5" />
              )}
              <span>{source === 'screen' ? 'Ekranı paylaş' : 'Kamerayı paylaş'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface AudioSettingsModalProps {
  settings: AudioSettings;
  onChange: (next: AudioSettings) => void;
  onClose: () => void;
}

export function AudioSettingsModal({ settings, onChange, onClose }: AudioSettingsModalProps) {
  const [inputDevices, setInputDevices] = useState<MediaDeviceInfo[]>([]);
  const [outputDevices, setOutputDevices] = useState<MediaDeviceInfo[]>([]);
  const [devicesLoading, setDevicesLoading] = useState(false);
  const [needsLabelsPermission, setNeedsLabelsPermission] = useState(false);
  const [deviceError, setDeviceError] = useState('');

  const [micTesting, setMicTesting] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [monitorMic, setMonitorMic] = useState(false);
  const [speakerTesting, setSpeakerTesting] = useState(false);

  const micTestStreamRef = useRef<MediaStream | null>(null);
  const micTestCtxRef = useRef<AudioContext | null>(null);
  const micTestRafRef = useRef<number | null>(null);
  const micMonitorAudioRef = useRef<HTMLAudioElement | null>(null);
  const speakerTestTimerRef = useRef<number | null>(null);
  const speakerTestCtxRef = useRef<AudioContext | null>(null);
  const speakerTestAudioRef = useRef<HTMLAudioElement | null>(null);

  const supportsOutputSelect =
    typeof HTMLMediaElement !== 'undefined' &&
    typeof (HTMLMediaElement.prototype as SinkAudioElement).setSinkId === 'function';

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const loadDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    setDevicesLoading(true);
    setDeviceError('');
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      const inputs = all.filter((d) => d.kind === 'audioinput');
      const outputs = all.filter((d) => d.kind === 'audiooutput');
      setInputDevices(inputs);
      setOutputDevices(outputs);
      const missingLabels =
        (inputs.length > 0 && inputs.every((d) => !d.label)) ||
        (outputs.length > 0 && outputs.every((d) => !d.label));
      setNeedsLabelsPermission(missingLabels);
    } catch {
      setDeviceError('Ses cihazları listelenemedi.');
    } finally {
      setDevicesLoading(false);
    }
  }, []);

  const stopMicTest = useCallback(() => {
    if (micTestRafRef.current !== null) {
      cancelAnimationFrame(micTestRafRef.current);
      micTestRafRef.current = null;
    }
    if (micMonitorAudioRef.current) {
      micMonitorAudioRef.current.pause();
      micMonitorAudioRef.current.srcObject = null;
      micMonitorAudioRef.current = null;
    }
    if (micTestStreamRef.current) {
      for (const t of micTestStreamRef.current.getTracks()) t.stop();
      micTestStreamRef.current = null;
    }
    if (micTestCtxRef.current) {
      void micTestCtxRef.current.close().catch(() => undefined);
      micTestCtxRef.current = null;
    }
    setMicTesting(false);
    setMicLevel(0);
  }, []);

  const stopSpeakerTest = useCallback(() => {
    if (speakerTestTimerRef.current !== null) {
      window.clearTimeout(speakerTestTimerRef.current);
      speakerTestTimerRef.current = null;
    }
    if (speakerTestAudioRef.current) {
      speakerTestAudioRef.current.pause();
      speakerTestAudioRef.current.srcObject = null;
      speakerTestAudioRef.current = null;
    }
    if (speakerTestCtxRef.current) {
      void speakerTestCtxRef.current.close().catch(() => undefined);
      speakerTestCtxRef.current = null;
    }
    setSpeakerTesting(false);
  }, []);

  const startMicTest = useCallback(
    async (deviceId: string, withMonitor: boolean) => {
      stopMicTest();
      setDeviceError('');
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
            ...(deviceId ? { deviceId: { ideal: deviceId } } : {}),
          },
        });
        micTestStreamRef.current = stream;

        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        micTestCtxRef.current = ctx;
        if (ctx.state === 'suspended') {
          await ctx.resume().catch(() => undefined);
        }

        const source = ctx.createMediaStreamSource(stream);
        const gain = ctx.createGain();
        gain.gain.value = settings.outgoingVolume;
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(gain);
        gain.connect(analyser);

        if (withMonitor) {
          const monitorAudio = document.createElement('audio');
          monitorAudio.autoplay = true;
          monitorAudio.srcObject = stream;
          await applySinkIdSafe(monitorAudio, settings.outputDeviceId);
          void monitorAudio.play().catch(() => undefined);
          micMonitorAudioRef.current = monitorAudio;
        }

        const data = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          analyser.getByteTimeDomainData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i += 1) {
            const norm = (data[i] - 128) / 128;
            sum += norm * norm;
          }
          const rms = Math.sqrt(sum / data.length);
          const pct = Math.min(100, Math.round(rms * 360 * Math.max(0.25, settings.outgoingVolume)));
          setMicLevel(pct);
          micTestRafRef.current = requestAnimationFrame(tick);
        };
        setMicTesting(true);
        micTestRafRef.current = requestAnimationFrame(tick);

        void loadDevices();
      } catch {
        stopMicTest();
        setDeviceError('Mikrofon testi başlatılamadı. Seçili cihazı ve izinleri kontrol edin.');
      }
    },
    [loadDevices, settings.outgoingVolume, settings.outputDeviceId, stopMicTest]
  );

  useEffect(() => {
    if (!micTesting || !micTestStreamRef.current) return;
    if (monitorMic) {
      if (!micMonitorAudioRef.current) {
        const monitorAudio = document.createElement('audio');
        monitorAudio.autoplay = true;
        monitorAudio.srcObject = micTestStreamRef.current;
        monitorAudio.volume = Math.max(0, Math.min(1, settings.incomingVolume));
        void applySinkIdSafe(monitorAudio, settings.outputDeviceId);
        void monitorAudio.play().catch(() => undefined);
        micMonitorAudioRef.current = monitorAudio;
      } else {
        micMonitorAudioRef.current.volume = Math.max(0, Math.min(1, settings.incomingVolume));
        void applySinkIdSafe(micMonitorAudioRef.current, settings.outputDeviceId);
      }
    } else if (micMonitorAudioRef.current) {
      micMonitorAudioRef.current.pause();
      micMonitorAudioRef.current.srcObject = null;
      micMonitorAudioRef.current = null;
    }
  }, [micTesting, monitorMic, settings.incomingVolume, settings.outputDeviceId]);

  const handleTestSpeaker = useCallback(async () => {
    if (speakerTesting) {
      stopSpeakerTest();
      return;
    }
    setDeviceError('');
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      speakerTestCtxRef.current = ctx;
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => undefined);
      }

      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.setValueAtTime(659.25, now + 0.18);
      osc.frequency.setValueAtTime(783.99, now + 0.36);

      const peak = Math.max(0.05, Math.min(0.4, 0.18 * settings.incomingVolume));
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(peak, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.8);

      osc.connect(gain);

      if (supportsOutputSelect && settings.outputDeviceId) {
        const dest = ctx.createMediaStreamDestination();
        gain.connect(dest);
        const audioEl = document.createElement('audio');
        audioEl.autoplay = true;
        audioEl.srcObject = dest.stream;
        await applySinkIdSafe(audioEl, settings.outputDeviceId);
        await audioEl.play().catch(() => undefined);
        speakerTestAudioRef.current = audioEl;
      } else {
        gain.connect(ctx.destination);
      }

      osc.start(now);
      osc.stop(now + 0.82);
      setSpeakerTesting(true);
      speakerTestTimerRef.current = window.setTimeout(() => {
        stopSpeakerTest();
      }, 900);
    } catch {
      stopSpeakerTest();
      setDeviceError('Hoparlör testi oynatılamadı.');
    }
  }, [settings.incomingVolume, settings.outputDeviceId, speakerTesting, stopSpeakerTest, supportsOutputSelect]);

  const handleRequestLabels = useCallback(async () => {
    setDeviceError('');
    try {
      const temp = await navigator.mediaDevices.getUserMedia({ audio: true });
      for (const t of temp.getTracks()) t.stop();
      await loadDevices();
    } catch {
      setDeviceError('Cihaz adlarını görmek için mikrofon izni verilmelidir.');
    }
  }, [loadDevices]);

  useEffect(() => {
    void loadDevices();
    const md = navigator.mediaDevices;
    const onDeviceChange = () => void loadDevices();
    md?.addEventListener?.('devicechange', onDeviceChange);
    return () => {
      md?.removeEventListener?.('devicechange', onDeviceChange);
      stopMicTest();
      stopSpeakerTest();
    };
  }, [loadDevices, stopMicTest, stopSpeakerTest]);

  function formatDeviceLabel(device: MediaDeviceInfo, index: number, fallbackPrefix: string): string {
    if (device.label) return device.label;
    if (device.deviceId === 'default') return `${fallbackPrefix} (Sistem varsayılanı)`;
    return `${fallbackPrefix} ${index + 1}`;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-950/55 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="audio-settings-modal-title"
        className="w-full max-w-[390px] max-h-[88dvh] flex flex-col bg-[#2D3341] border border-[#444D61] rounded-xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2.5 px-4 pt-3.5 pb-3 shrink-0 border-b border-[#3D4557] bg-[#272C38]/80">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#5B73E8]/20 border border-[#5B73E8]/35 flex items-center justify-center shrink-0">
              <SlidersHorizontal className="w-4 h-4 text-[#A8B8FF]" />
            </div>
            <h2 id="audio-settings-modal-title" className="text-sm font-semibold text-white truncate">
              Ses Ayarları
            </h2>
          </div>
          <button
            type="button"
            aria-label="Kapat (ESC)"
            title="Kapat (ESC)"
            onClick={onClose}
            className="p-1 text-[#B0BACB] hover:text-white rounded-md hover:bg-[#3D4557] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 py-3.5 space-y-3.5 overflow-y-auto chat-scroll flex-1">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-[#B0BACB]">Ses Cihazları</span>
              <button
                type="button"
                onClick={() => void loadDevices()}
                disabled={devicesLoading}
                className="inline-flex items-center gap-1 text-[11px] text-[#B0BACB] hover:text-white transition-colors"
              >
                <RefreshCw className={`w-3 h-3 ${devicesLoading ? 'animate-spin' : ''}`} />
                <span>Yenile</span>
              </button>
            </div>

            {needsLabelsPermission && (
              <button
                type="button"
                onClick={() => void handleRequestLabels()}
                className="w-full px-2.5 py-1.5 text-[11px] text-[#E5EAFF] bg-[#5B73E8]/20 hover:bg-[#5B73E8]/30 border border-[#5B73E8]/40 rounded-lg transition-colors text-left"
              >
                Cihaz adlarını görmek için mikrofon izni verin
              </button>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="audio-input-select"
                className="flex items-center gap-1.5 text-[11px] font-medium text-[#E5EAF2]"
              >
                <Mic className="w-3.5 h-3.5 text-emerald-400" />
                <span>Mikrofon</span>
              </label>
              <select
                id="audio-input-select"
                value={settings.inputDeviceId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  onChange({ ...settings, inputDeviceId: nextId });
                  if (micTesting) void startMicTest(nextId, monitorMic);
                }}
                className="w-full px-2.5 py-1.5 text-xs bg-[#232732] border border-[#444D61] rounded-lg text-white focus:outline-none focus:border-[#5B73E8]"
              >
                <option value="">Sistem varsayılanı</option>
                {inputDevices
                  .filter((d) => d.deviceId && d.deviceId !== 'default')
                  .map((device, idx) => (
                    <option key={device.deviceId} value={device.deviceId}>
                      {formatDeviceLabel(device, idx, 'Mikrofon')}
                    </option>
                  ))}
              </select>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (micTesting) stopMicTest();
                    else void startMicTest(settings.inputDeviceId, monitorMic);
                  }}
                  className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border transition-colors shrink-0 ${
                    micTesting
                      ? 'bg-red-500/20 border-red-400/40 text-red-100 hover:bg-red-500/30'
                      : 'bg-[#343B4A] border-[#444D61] text-[#EEF2F7] hover:bg-[#3D4557]'
                  }`}
                >
                  {micTesting ? <Square className="w-3 h-3" /> : <Mic className="w-3 h-3 text-emerald-400" />}
                  <span>{micTesting ? 'Durdur' : 'Test et'}</span>
                </button>
                <div className="flex-1 h-2 bg-[#232732] border border-[#3D4557] rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-[width] duration-75 ${
                      micLevel > 75
                        ? 'bg-amber-400'
                        : micLevel > 5
                        ? 'bg-emerald-400'
                        : 'bg-[#444D61]'
                    }`}
                    style={{ width: `${micLevel}%` }}
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-1.5 text-[10.5px] text-[#B0BACB] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={monitorMic}
                  onChange={(e) => setMonitorMic(e.target.checked)}
                  className="w-3 h-3 accent-emerald-400"
                />
                <span>Kendimi dinle (kulaklık önerilir)</span>
              </label>
            </div>

            <div className="space-y-1.5 pt-1">
              <label
                htmlFor="audio-output-select"
                className="flex items-center gap-1.5 text-[11px] font-medium text-[#E5EAF2]"
              >
                <Headphones className="w-3.5 h-3.5 text-[#A8B8FF]" />
                <span>Hoparlör / Kulaklık</span>
              </label>
              <div className="flex items-center gap-1.5">
                <select
                  id="audio-output-select"
                  value={settings.outputDeviceId}
                  disabled={!supportsOutputSelect}
                  onChange={(e) => onChange({ ...settings, outputDeviceId: e.target.value })}
                  className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-[#232732] border border-[#444D61] rounded-lg text-white disabled:opacity-60 focus:outline-none focus:border-[#5B73E8]"
                >
                  <option value="">Sistem varsayılanı</option>
                  {outputDevices
                    .filter((d) => d.deviceId && d.deviceId !== 'default')
                    .map((device, idx) => (
                      <option key={device.deviceId} value={device.deviceId}>
                        {formatDeviceLabel(device, idx, 'Hoparlör')}
                      </option>
                    ))}
                </select>
                <button
                  type="button"
                  onClick={() => void handleTestSpeaker()}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-lg border transition-colors shrink-0 ${
                    speakerTesting
                      ? 'bg-[#5B73E8]/25 border-[#5B73E8]/60 text-white'
                      : 'bg-[#343B4A] border-[#444D61] text-[#EEF2F7] hover:bg-[#3D4557]'
                  }`}
                >
                  {speakerTesting ? (
                    <Volume2 className="w-3 h-3 text-[#A8B8FF] animate-pulse" />
                  ) : (
                    <Play className="w-3 h-3 text-[#A8B8FF]" />
                  )}
                  <span>{speakerTesting ? 'Çalıyor' : 'Test'}</span>
                </button>
              </div>
              {!supportsOutputSelect && (
                <p className="text-[10.5px] text-[#94A0B5]">
                  Bu tarayıcı çıkış cihazı seçimini desteklemiyor.
                </p>
              )}
            </div>

            {deviceError && (
              <div className="px-2.5 py-1.5 text-[11px] text-red-100 bg-red-500/20 border border-red-400/35 rounded-lg">
                {deviceError}
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-[#3D4557] space-y-2.5">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 text-[#EEF2F7] font-medium">
                  <Mic className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Giden ses</span>
                </span>
                <span className="font-mono-tabular text-[11px] text-[#B0BACB]">
                  %{Math.round(settings.outgoingVolume * 100)}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={200}
                step={5}
                value={Math.round(settings.outgoingVolume * 100)}
                onChange={(e) =>
                  onChange({ ...settings, outgoingVolume: Number(e.target.value) / 100 })
                }
                className="w-full accent-[#5B73E8]"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 text-[#EEF2F7] font-medium">
                  <Headphones className="w-3.5 h-3.5 text-[#A8B8FF]" />
                  <span>Gelen ses</span>
                </span>
                <span className="font-mono-tabular text-[11px] text-[#B0BACB]">
                  %{Math.round(settings.incomingVolume * 100)}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={200}
                step={5}
                value={Math.round(settings.incomingVolume * 100)}
                onChange={(e) =>
                  onChange({ ...settings, incomingVolume: Number(e.target.value) / 100 })
                }
                className="w-full accent-[#5B73E8]"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 text-[#EEF2F7] font-medium">
                  <MonitorUp className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Paylaşılan ekran sesi</span>
                </span>
                <span className="font-mono-tabular text-[11px] text-[#B0BACB]">
                  %{Math.round(settings.screenShareVolume * 100)}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={Math.round(settings.screenShareVolume * 100)}
                onChange={(e) =>
                  onChange({ ...settings, screenShareVolume: Number(e.target.value) / 100 })
                }
                className="w-full accent-emerald-400"
              />
            </div>

            <label className="flex items-center gap-2.5 p-2 rounded-lg bg-[#232732] border border-[#444D61] cursor-pointer">
              <input
                type="checkbox"
                checked={settings.duckScreenAudio}
                onChange={(e) => onChange({ ...settings, duckScreenAudio: e.target.checked })}
                className="w-3.5 h-3.5 accent-[#5B73E8] shrink-0"
              />
              <span className="text-[11px] text-[#E5EAF2]">
                Konuşma sırasında ekran sesini otomatik kıs
              </span>
            </label>

            <div className="px-2.5 py-1.5 rounded-lg bg-[#232732] border border-[#3D4557] flex items-center justify-between text-[11px] text-[#B0BACB]">
              <span>Mikrofon kısayolu</span>
              <kbd className="px-1.5 py-0.5 rounded bg-[#343B4A] text-white font-mono-tabular border border-[#444D61]">
                .
              </kbd>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between px-4 py-2.5 border-t border-[#3D4557] bg-[#272C38]/80 shrink-0">
          <button
            type="button"
            onClick={() =>
              onChange({
                outgoingVolume: 1,
                incomingVolume: 1,
                screenShareVolume: 0.45,
                duckScreenAudio: true,
                inputDeviceId: '',
                outputDeviceId: '',
              })
            }
            className="text-[11px] text-[#B0BACB] hover:text-white transition-colors"
          >
            Varsayılana dön
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#5B73E8] hover:bg-[#4D64D8] rounded-lg transition-colors"
          >
            Tamam
          </button>
        </div>
      </div>
    </div>
  );
}
