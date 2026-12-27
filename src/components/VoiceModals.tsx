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

interface ShareScreenModalProps {
  onCancel: () => void;
  onStartShare: (includeAudio: boolean) => void;
}

export function ShareScreenModal({ onCancel, onStartShare }: ShareScreenModalProps) {
  const [includeAudio, setIncludeAudio] = useState(true);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs"
      onClick={onCancel}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-screen-modal-title"
        className="w-full max-w-md bg-[#171A21] border border-[#2B313E] rounded-2xl p-6 shadow-2xl space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#4F6BF6]/20 flex items-center justify-center shrink-0">
              <MonitorUp className="w-4 h-4 text-[#6F86FF]" />
            </div>
            <h2 id="share-screen-modal-title" className="text-base font-semibold text-white">
              Ekran veya Uygulama Paylaş
            </h2>
          </div>
          <button
            type="button"
            aria-label="Kapat"
            onClick={onCancel}
            className="p-1.5 text-[#9AA4B8] hover:text-white rounded-lg hover:bg-[#252A35] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-sm text-[#9AA4B8] leading-relaxed">
          Devam ettiğinizde birden fazla <strong className="text-white">ekran</strong> arasından seçim yapabilir veya yalnızca tek bir <strong className="text-white">uygulama penceresi</strong> / sekme paylaşabilirsiniz.
        </p>

        <label className="flex items-start gap-3 p-3.5 rounded-xl bg-[#111318] border border-[#2B313E] cursor-pointer hover:border-[#3A4356] transition-colors">
          <input
            type="checkbox"
            checked={includeAudio}
            onChange={(e) => setIncludeAudio(e.target.checked)}
            className="mt-0.5 w-4 h-4 accent-[#4F6BF6] shrink-0"
          />
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-1.5 text-sm font-medium text-white">
              {includeAudio ? (
                <Volume2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <VolumeX className="w-4 h-4 text-[#8F9BB2] shrink-0" />
              )}
              <span>Ekran / uygulama sesini paylaş</span>
            </div>
            <p className="text-xs text-[#8F9BB2] leading-relaxed">
              Açık olduğunda izleyenler ekranda çalan sesi duyar; biri konuşurken ekran sesi konuşmaları bastırmamak için otomatik kısılır.
            </p>
          </div>
        </label>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-sm font-medium text-[#CBD3E1] bg-[#1E222B] hover:bg-[#272D3A] border border-[#2B313E] rounded-lg transition-colors"
          >
            Vazgeç
          </button>
          <button
            type="button"
            onClick={() => onStartShare(includeAudio)}
            className="px-4 py-2 text-sm font-medium text-white bg-[#4F6BF6] hover:bg-[#425CE0] rounded-lg transition-colors flex items-center gap-2"
          >
            <MonitorUp className="w-4 h-4" />
            <span>Ekran / Uygulama Seç</span>
          </button>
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

  // Mic test state
  const [micTesting, setMicTesting] = useState(false);
  const [micLevel, setMicLevel] = useState(0); // 0 to 100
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

        // Refresh device labels now that permission was granted
        void loadDevices();
      } catch {
        stopMicTest();
        setDeviceError('Mikrofon testi başlatılamadı. Seçili cihazı ve izinleri kontrol edin.');
      }
    },
    [loadDevices, settings.outgoingVolume, settings.outputDeviceId, stopMicTest]
  );

  // Sync loopback monitor element when user toggles "Kendini dinle" or changes output device during mic test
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
      osc.frequency.setValueAtTime(523.25, now); // C5
      osc.frequency.setValueAtTime(659.25, now + 0.18); // E5
      osc.frequency.setValueAtTime(783.99, now + 0.36); // G5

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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="audio-settings-modal-title"
        className="w-full max-w-md max-h-[90dvh] flex flex-col bg-[#171A21] border border-[#2B313E] rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-6 pt-5 pb-4 shrink-0 border-b border-[#232834]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#4F6BF6]/20 flex items-center justify-center shrink-0">
              <SlidersHorizontal className="w-4 h-4 text-[#6F86FF]" />
            </div>
            <h2 id="audio-settings-modal-title" className="text-base font-semibold text-white">
              Ses Ayarları
            </h2>
          </div>
          <button
            type="button"
            aria-label="Kapat"
            onClick={onClose}
            className="p-1.5 text-[#9AA4B8] hover:text-white rounded-lg hover:bg-[#252A35] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-5 overflow-y-auto flex-1">
          {/* Device selection section */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-[#8F9BB2]">
                Ses Cihazları
              </span>
              <button
                type="button"
                onClick={() => void loadDevices()}
                disabled={devicesLoading}
                className="inline-flex items-center gap-1 text-[11px] text-[#8F9BB2] hover:text-white transition-colors"
              >
                <RefreshCw className={`w-3 h-3 ${devicesLoading ? 'animate-spin' : ''}`} />
                <span>Yenile</span>
              </button>
            </div>

            {needsLabelsPermission && (
              <button
                type="button"
                onClick={() => void handleRequestLabels()}
                className="w-full px-3 py-2 text-xs text-[#DCE3FF] bg-[#4F6BF6]/15 hover:bg-[#4F6BF6]/25 border border-[#4F6BF6]/30 rounded-lg transition-colors text-left"
              >
                Cihaz isimlerini görmek için mikrofon izni verin
              </button>
            )}

            {/* Input device */}
            <div className="space-y-1.5">
              <label
                htmlFor="audio-input-select"
                className="flex items-center gap-1.5 text-xs font-medium text-[#CBD3E1]"
              >
                <Mic className="w-3.5 h-3.5 text-emerald-400" />
                <span>Giriş cihazı (Mikrofon)</span>
              </label>
              <select
                id="audio-input-select"
                value={settings.inputDeviceId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  onChange({ ...settings, inputDeviceId: nextId });
                  if (micTesting) {
                    void startMicTest(nextId, monitorMic);
                  }
                }}
                className="w-full px-3 py-2 text-xs bg-[#111318] border border-[#2B313E] rounded-lg text-white focus:outline-none focus:border-[#4F6BF6]"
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

              {/* Mic test bar & controls */}
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    if (micTesting) stopMicTest();
                    else void startMicTest(settings.inputDeviceId, monitorMic);
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium rounded-lg border transition-colors shrink-0 ${
                    micTesting
                      ? 'bg-red-500/15 border-red-500/40 text-red-200 hover:bg-red-500/25'
                      : 'bg-[#1E222B] border-[#2B313E] text-[#E6E9F0] hover:bg-[#272D3A]'
                  }`}
                >
                  {micTesting ? (
                    <>
                      <Square className="w-3 h-3" />
                      <span>Durdur</span>
                    </>
                  ) : (
                    <>
                      <Mic className="w-3 h-3 text-emerald-400" />
                      <span>Mikrofonu test et</span>
                    </>
                  )}
                </button>
                <div className="flex-1 h-2.5 bg-[#111318] border border-[#232834] rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-[width] duration-75 ${
                      micLevel > 75
                        ? 'bg-amber-400'
                        : micLevel > 5
                        ? 'bg-emerald-400'
                        : 'bg-[#2B313E]'
                    }`}
                    style={{ width: `${micLevel}%` }}
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 pt-0.5 text-[11px] text-[#9AA4B8] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={monitorMic}
                  onChange={(e) => setMonitorMic(e.target.checked)}
                  className="w-3.5 h-3.5 accent-emerald-500"
                />
                <span>Test sırasında kendi sesimi duy (kulaklık önerilir)</span>
              </label>
            </div>

            {/* Output device */}
            <div className="space-y-1.5 pt-2">
              <label
                htmlFor="audio-output-select"
                className="flex items-center gap-1.5 text-xs font-medium text-[#CBD3E1]"
              >
                <Headphones className="w-3.5 h-3.5 text-[#6F86FF]" />
                <span>Çıkış cihazı (Hoparlör / Kulaklık)</span>
              </label>
              <select
                id="audio-output-select"
                value={settings.outputDeviceId}
                disabled={!supportsOutputSelect}
                onChange={(e) => onChange({ ...settings, outputDeviceId: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-[#111318] border border-[#2B313E] rounded-lg text-white disabled:opacity-60 focus:outline-none focus:border-[#4F6BF6]"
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
              {!supportsOutputSelect && (
                <p className="text-[11px] text-[#8F9BB2]">
                  Bu tarayıcı çıkış cihazı değiştirmeyi desteklemiyor; sistem varsayılanı kullanılır.
                </p>
              )}

              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => void handleTestSpeaker()}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium rounded-lg border transition-colors ${
                    speakerTesting
                      ? 'bg-[#4F6BF6]/20 border-[#4F6BF6]/50 text-[#DCE3FF]'
                      : 'bg-[#1E222B] border-[#2B313E] text-[#E6E9F0] hover:bg-[#272D3A]'
                  }`}
                >
                  {speakerTesting ? (
                    <>
                      <Volume2 className="w-3 h-3 text-[#8BA0FF] animate-pulse" />
                      <span>Test sesi çalıyor...</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3 h-3 text-[#6F86FF]" />
                      <span>Çıkış cihazını test et</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {deviceError && (
              <div className="px-3 py-2 text-[11px] text-red-200 bg-red-500/15 border border-red-500/30 rounded-lg">
                {deviceError}
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-[#232834] space-y-4">
            {/* Outgoing Mic Volume */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-sm">
                <span className="flex items-center gap-2 text-[#E6E9F0] font-medium">
                  <Mic className="w-4 h-4 text-emerald-400" />
                  <span>Giden ses (Mikrofon)</span>
                </span>
                <span className="font-mono-tabular text-xs text-[#9AA4B8]">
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
                className="w-full accent-[#4F6BF6]"
              />
            </div>

            {/* Incoming Voice Volume */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-sm">
                <span className="flex items-center gap-2 text-[#E6E9F0] font-medium">
                  <Headphones className="w-4 h-4 text-[#6F86FF]" />
                  <span>Gelen ses (Konuşma)</span>
                </span>
                <span className="font-mono-tabular text-xs text-[#9AA4B8]">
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
                className="w-full accent-[#4F6BF6]"
              />
            </div>

            {/* Screen Share Audio Volume */}
            <div className="space-y-2 pt-3 border-t border-[#232834]">
              <div className="flex items-center justify-between text-sm">
                <span className="flex items-center gap-2 text-[#E6E9F0] font-medium">
                  <MonitorUp className="w-4 h-4 text-emerald-400" />
                  <span>Paylaşılan ekran sesi</span>
                </span>
                <span className="font-mono-tabular text-xs text-[#9AA4B8]">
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
                className="w-full accent-emerald-500"
              />
            </div>

            {/* Auto-duck toggle */}
            <label className="flex items-start gap-3 p-3 rounded-xl bg-[#111318] border border-[#2B313E] cursor-pointer">
              <input
                type="checkbox"
                checked={settings.duckScreenAudio}
                onChange={(e) => onChange({ ...settings, duckScreenAudio: e.target.checked })}
                className="mt-0.5 w-4 h-4 accent-[#4F6BF6] shrink-0"
              />
              <div className="space-y-0.5 min-w-0">
                <div className="text-xs font-medium text-white">
                  Konuşma sırasında ekran sesini otomatik kıs
                </div>
                <div className="text-[11px] text-[#8F9BB2] leading-relaxed">
                  Sesli odada biri konuştuğunda ekran/oyun/video sesi geçici olarak düşürülür.
                </div>
              </div>
            </label>

            {/* Shortcut info */}
            <div className="px-3 py-2.5 rounded-lg bg-[#111318] border border-[#232834] flex items-center justify-between text-xs text-[#9AA4B8]">
              <span>Mikrofon aç / kapat kısayolu</span>
              <kbd className="px-2 py-0.5 rounded bg-[#232834] text-white font-mono-tabular border border-[#323A4A]">
                .
              </kbd>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between px-6 py-4 border-t border-[#232834] bg-[#14171E] shrink-0">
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
            className="text-xs text-[#8F9BB2] hover:text-white transition-colors"
          >
            Varsayılana dön
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-white bg-[#4F6BF6] hover:bg-[#425CE0] rounded-lg transition-colors"
          >
            Tamam
          </button>
        </div>
      </div>
    </div>
  );
}
