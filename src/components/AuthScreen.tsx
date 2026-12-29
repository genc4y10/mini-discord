import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Loader2,
  Hash,
  Mic,
  ShieldCheck,
  Download,
  MonitorDown,
  X,
  Palette,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { ThemeId } from '../lib/themes';
import { ThemeModal } from './ThemePicker';
import type { UserProfile } from '../types';

interface AuthScreenProps {
  onAuthenticated: (token: string, user: UserProfile) => void;
  desktopExeAvailable?: boolean;
  activeTheme?: ThemeId;
  onChangeTheme?: (id: ThemeId) => void;
}

export function AuthScreen({
  onAuthenticated,
  desktopExeAvailable = false,
  activeTheme,
  onChangeTheme,
}: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState('');
  const [guideModal, setGuideModal] = useState<'exe' | null>(null);
  const [themeOpen, setThemeOpen] = useState(false);

  useEffect(() => {
    if (!guideModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setGuideModal(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [guideModal]);

  async function handleDownloadZip() {
    setDownloadError('');
    setDownloading(true);
    const urls = ['/api/download-project', '/duman.zip'];

    try {
      let validBlob: Blob | null = null;
      for (const url of urls) {
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) continue;
        const buf = await res.arrayBuffer();
        const bytes = new Uint8Array(buf);
        const isZip = bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
        if (isZip) {
          validBlob = new Blob([buf], { type: 'application/zip' });
          break;
        }
      }
      if (!validBlob) {
        throw new Error('Geçerli ZIP dosyası alınamadı. Lütfen sayfayı yenileyip tekrar deneyin.');
      }
      const objectUrl = URL.createObjectURL(validBlob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = 'duman.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : 'İndirme sırasında hata oluştu.');
    } finally {
      setDownloading(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const payload =
        mode === 'login'
          ? { username: username.trim(), password }
          : { username: username.trim(), displayName: displayName.trim(), password };
      const data = await apiFetch<{ token: string; user: UserProfile }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      onAuthenticated(data.token, data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'İşlem tamamlanamadı.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="relative min-h-dvh h-dvh w-full bg-[#343B4A] text-[#EEF2F7] flex items-start sm:items-center justify-center px-3 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-5 overflow-y-auto">
      {activeTheme && onChangeTheme && (
        <button
          type="button"
          onClick={() => setThemeOpen(true)}
          title="Tema değiştir"
          aria-label="Tema değiştir"
          className="fixed top-[max(0.75rem,env(safe-area-inset-top))] right-[max(0.75rem,env(safe-area-inset-right))] z-20 inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-[#2D3341] hover:bg-[#3D4557] text-[#EEF2F7] border border-[#444D61] rounded-lg shadow-lg transition-colors"
        >
          <Palette className="w-3.5 h-3.5 text-[#A8B8FF]" />
          <span className="hidden sm:inline">Tema</span>
        </button>
      )}
      <div className="w-full max-w-[900px] grid grid-cols-1 md:grid-cols-12 bg-[#2D3341] border border-[#444D61] rounded-2xl overflow-hidden shadow-2xl my-auto">
        {/* Left info panel */}
        <div className="order-2 md:order-1 md:col-span-6 p-5 sm:p-7 lg:p-9 flex flex-col justify-between bg-[#272C38] border-t md:border-t-0 md:border-r border-[#444D61]">
          <div>
            <div className="flex items-center gap-3 mb-5 md:mb-8">
              <img
                src="/duman-logo.png"
                alt="Duman"
                className="w-9 h-9 rounded-xl shadow-[0_0_16px_rgba(52,211,153,0.22)] shrink-0"
              />
              <span className="text-lg font-semibold tracking-tight text-white">Duman</span>
            </div>

            <h1 className="text-xl lg:text-2xl font-semibold tracking-tight text-white leading-tight mb-3 [text-wrap:balance]">
              Ekibin ve arkadaşların için sade, hızlı sohbet alanı.
            </h1>
            <p className="text-xs sm:text-sm leading-relaxed text-[#B0BACB] max-w-[44ch]">
              Metin kanallarında anlık yazış, dosya ve görsel paylaş, özel mesajlaş ve sesli odalara doğrudan tarayıcıdan katıl.
            </p>
          </div>

          <div className="mt-7 pt-5 border-t border-[#3D4557] space-y-2.5 text-xs sm:text-sm text-[#D1D8E5]">
            <div className="flex items-center gap-2.5">
              <Hash className="w-4 h-4 text-[#A8B8FF] shrink-0" />
              <span>Sunucu, kanal ve davet kodu sistemi</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Mic className="w-4 h-4 text-[#A8B8FF] shrink-0" />
              <span>Sesli odalar ve anlık ekran paylaşımı</span>
            </div>
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-4 h-4 text-[#A8B8FF] shrink-0" />
              <span>Şifrelenmiş parola ve kalıcı oturum doğrulaması</span>
            </div>

            <div className="pt-4 mt-2 border-t border-[#3D4557] space-y-2">
              <p className="text-xs font-medium text-[#B0BACB]">Masaüstü Uygulaması</p>
              <div className="flex flex-wrap items-center gap-2">
                {desktopExeAvailable ? (
                  <a
                    href="/api/download-desktop"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#5B73E8] hover:bg-[#4D64D8] rounded-lg transition-colors whitespace-nowrap"
                  >
                    <MonitorDown className="w-3.5 h-3.5" />
                    <span>Windows (.exe) indir</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => setGuideModal('exe')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#5B73E8] hover:bg-[#4D64D8] rounded-lg transition-colors whitespace-nowrap"
                  >
                    <MonitorDown className="w-3.5 h-3.5" />
                    <span>Windows (.exe) indir</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={downloading}
                  onClick={() => void handleDownloadZip()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#D1D8E5] hover:text-white bg-transparent hover:bg-[#343B4A] disabled:opacity-60 border border-[#444D61] rounded-lg transition-colors whitespace-nowrap"
                >
                  {downloading ? (
                    <Loader2 className="w-3.5 h-3.5 text-[#A8B8FF] animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5 text-[#A8B8FF]" />
                  )}
                  <span>{downloading ? 'Hazırlanıyor...' : 'Projeyi ZIP indir'}</span>
                </button>
              </div>
              {downloadError && (
                <p className="text-xs text-red-200">{downloadError}</p>
              )}
            </div>
          </div>
        </div>

        {/* Right auth form */}
        <div className="order-1 md:order-2 md:col-span-6 p-5 sm:p-7 lg:p-9 flex flex-col justify-center">
          <div className="flex items-center gap-2.5 mb-4 md:hidden">
            <img
              src="/duman-logo.png"
              alt="Duman"
              className="w-8 h-8 rounded-xl shadow-[0_0_14px_rgba(52,211,153,0.2)] shrink-0"
            />
            <span className="text-base font-semibold tracking-tight text-white">Duman</span>
          </div>
          <div className="flex items-center gap-1 p-1 bg-[#232732] border border-[#444D61] rounded-lg mb-5">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`flex-1 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'login'
                  ? 'bg-[#3D4557] text-white'
                  : 'text-[#B0BACB] hover:text-white'
              }`}
            >
              Giriş yap
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
              }}
              className={`flex-1 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'register'
                  ? 'bg-[#3D4557] text-white'
                  : 'text-[#B0BACB] hover:text-white'
              }`}
            >
              Hesap oluştur
            </button>
          </div>

          <h2 className="text-lg font-semibold text-white mb-1">
            {mode === 'login' ? 'Tekrar hoş geldin' : 'Aramıza katıl'}
          </h2>
          <p className="text-xs sm:text-sm text-[#B0BACB] mb-5">
            {mode === 'login'
              ? 'Devam etmek için kullanıcı bilgilerini gir.'
              : 'Kayıt olunca otomatik olarak Genel Merkez sunucusuna eklenirsin.'}
          </p>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label htmlFor="auth-username" className="block text-xs font-medium text-[#D1D8E5] mb-1">
                Kullanıcı adı
              </label>
              <input
                id="auth-username"
                type="text"
                required
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="ornek.kullanici"
                className="w-full px-3 py-2 text-sm bg-[#232732] border border-[#444D61] rounded-lg text-white placeholder-[#828FA6] focus:outline-none focus:border-[#5B73E8] transition-colors"
              />
            </div>

            {mode === 'register' && (
              <div>
                <label htmlFor="auth-displayname" className="block text-xs font-medium text-[#D1D8E5] mb-1">
                  Görünen ad
                </label>
                <input
                  id="auth-displayname"
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Sohbette görünecek adın"
                  className="w-full px-3 py-2 text-sm bg-[#232732] border border-[#444D61] rounded-lg text-white placeholder-[#828FA6] focus:outline-none focus:border-[#5B73E8] transition-colors"
                />
              </div>
            )}

            <div>
              <label htmlFor="auth-password" className="block text-xs font-medium text-[#D1D8E5] mb-1">
                Şifre
              </label>
              <input
                id="auth-password"
                type="password"
                required
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="En az 6 karakter"
                className="w-full px-3 py-2 text-sm bg-[#232732] border border-[#444D61] rounded-lg text-white placeholder-[#828FA6] focus:outline-none focus:border-[#5B73E8] transition-colors"
              />
            </div>

            {error && (
              <div className="px-3 py-2 text-xs text-red-100 bg-red-500/20 border border-red-400/35 rounded-lg">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2 px-4 bg-[#5B73E8] hover:bg-[#4D64D8] disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors flex items-center justify-center gap-2"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>İşleniyor...</span>
                </>
              ) : (
                <>
                  <span>{mode === 'login' ? 'Giriş yap' : 'Hesabı oluştur'}</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        </div>
      </div>

      {guideModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-950/55 backdrop-blur-[2px]"
          onClick={() => setGuideModal(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="desktop-guide-title"
            className="w-full max-w-[350px] bg-[#2D3341] border border-[#444D61] rounded-xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2.5 px-4 pt-3.5 pb-3 border-b border-[#3D4557] bg-[#272C38]/80">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-[#5B73E8]/20 border border-[#5B73E8]/35 flex items-center justify-center shrink-0">
                  <MonitorDown className="w-4 h-4 text-[#A8B8FF]" />
                </div>
                <h3 id="desktop-guide-title" className="text-sm font-semibold text-white truncate">
                  Windows Kurulumu (.exe)
                </h3>
              </div>
              <button
                type="button"
                aria-label="Kapat (ESC)"
                onClick={() => setGuideModal(null)}
                className="p-1 text-[#B0BACB] hover:text-white rounded-md hover:bg-[#3D4557] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-2.5 text-xs text-[#D1D8E5] leading-relaxed">
              <p>
                Gerçek <code className="px-1 py-0.5 rounded bg-[#232732] text-[#EEF2F7] text-[11px]">Duman-Setup.exe</code> henüz sunucuya bağlanmamış.
              </p>
              <ol className="space-y-1.5 list-decimal list-inside">
                <li><code className="px-1 py-0.5 rounded bg-[#232732] text-[#EEF2F7] text-[11px]">desktop/</code> içinde <code className="px-1 py-0.5 rounded bg-[#232732] text-[#EEF2F7] text-[11px]">npm install &amp;&amp; npm run dist</code> çalıştırın.</li>
                <li>Oluşan <strong className="text-white">.exe</strong> dosyasını GitHub Releases&apos;e yükleyin.</li>
                <li>Render&apos;a <code className="px-1 py-0.5 rounded bg-[#232732] text-[#EEF2F7] text-[11px]">DESKTOP_EXE_URL</code> adresini ekleyin.</li>
              </ol>

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => setGuideModal(null)}
                  className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#5B73E8] hover:bg-[#4D64D8] rounded-lg transition-colors"
                >
                  Tamam
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {themeOpen && activeTheme && onChangeTheme && (
        <ThemeModal
          activeTheme={activeTheme}
          onSelect={onChangeTheme}
          onClose={() => setThemeOpen(false)}
        />
      )}
    </div>
  );
}
