import { useState } from 'react';
import { MonitorUp, Volume2, VolumeX, Mic, Headphones, SlidersHorizontal, X } from 'lucide-react';

export interface AudioSettings {
  outgoingVolume: number; // 0 to 2 (1 = 100%)
  incomingVolume: number; // 0 to 2 (1 = 100%)
  screenShareVolume: number; // 0 to 1 (0.45 = 45%)
  duckScreenAudio: boolean;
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
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="audio-settings-modal-title"
        className="w-full max-w-md bg-[#171A21] border border-[#2B313E] rounded-2xl p-6 shadow-2xl space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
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

        <div className="space-y-4">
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

        <div className="flex items-center justify-between pt-1">
          <button
            type="button"
            onClick={() =>
              onChange({
                outgoingVolume: 1,
                incomingVolume: 1,
                screenShareVolume: 0.45,
                duckScreenAudio: true,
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
