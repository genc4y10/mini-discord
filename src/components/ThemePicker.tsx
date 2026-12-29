import { useEffect } from 'react';
import { Check, Palette, Sun, Moon, X } from 'lucide-react';
import { THEMES, type ThemeId } from '../lib/themes';

export function ThemePickerGrid({
  activeTheme,
  onSelect,
  compact = false,
}: {
  activeTheme: ThemeId;
  onSelect: (id: ThemeId) => void;
  compact?: boolean;
}) {
  return (
    <div className={`grid gap-1.5 ${compact ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2'}`}>
      {THEMES.map((theme) => {
        const selected = theme.id === activeTheme;
        return (
          <button
            key={theme.id}
            type="button"
            onClick={() => onSelect(theme.id)}
            className={`group flex flex-col gap-1.5 p-2 rounded-lg border text-left transition-all ${
              selected
                ? 'bg-[#3D4557] border-[#5B73E8] ring-1 ring-[#5B73E8]/50'
                : 'bg-[#232732] border-[#444D61] hover:border-[#5B667F] hover:bg-[#343B4A]'
            }`}
          >
            {/* Mini preview bar (rail + sidebar + main + accent) */}
            <div className="flex items-center justify-between gap-1.5 w-full">
              <div className="flex h-4 w-full rounded overflow-hidden border border-black/15">
                <span className="h-full w-1/5" style={{ backgroundColor: theme.swatches[0] }} />
                <span className="h-full w-1/4" style={{ backgroundColor: theme.swatches[1] }} />
                <span className="h-full flex-1" style={{ backgroundColor: theme.swatches[2] }} />
                <span className="h-full w-2.5" style={{ backgroundColor: theme.swatches[3] }} />
              </div>
              {selected && (
                <span
                  className="w-4 h-4 rounded-full flex items-center justify-center shrink-0 keep-white text-white"
                  style={{ backgroundColor: theme.swatches[3] }}
                >
                  <Check className="w-2.5 h-2.5" />
                </span>
              )}
            </div>

            <div className="flex items-center justify-between gap-1 min-w-0">
              <span className="text-[11px] font-medium text-[#EEF2F7] truncate">
                {theme.name}
              </span>
              <span className="text-[9.5px] text-[#94A0B5] flex items-center gap-0.5 shrink-0">
                {theme.mode === 'light' ? (
                  <>
                    <Sun className="w-2.5 h-2.5" />
                    <span>Açık</span>
                  </>
                ) : (
                  <>
                    <Moon className="w-2.5 h-2.5" />
                    <span>Koyu</span>
                  </>
                )}
              </span>
            </div>
          </button>
        );
      })}
    </div>
  );
}

export function ThemeModal({
  activeTheme,
  onSelect,
  onClose,
}: {
  activeTheme: ThemeId;
  onSelect: (id: ThemeId) => void;
  onClose: () => void;
}) {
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-950/55 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-[360px] bg-[#2D3341] border border-[#444D61] rounded-xl shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between gap-3 px-4 pt-3.5 pb-3 border-b border-[#3D4557] bg-[#272C38]/80">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#5B73E8]/20 border border-[#5B73E8]/35 text-[#A8B8FF] flex items-center justify-center shrink-0">
              <Palette className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-white truncate">Tema seçimi</h2>
              <p className="text-[11px] text-[#B0BACB] truncate mt-0.5">
                Açık ve koyu 7 renk seçeneği
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat (ESC)"
            title="Kapat (ESC)"
            className="p-1 text-[#B0BACB] hover:text-white hover:bg-[#3D4557] rounded-md transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5">
          <ThemePickerGrid activeTheme={activeTheme} onSelect={onSelect} />
        </div>
      </div>
    </div>
  );
}
