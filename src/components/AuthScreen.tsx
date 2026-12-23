import { useState, type FormEvent } from 'react';
import { MessageSquare, ArrowRight, Loader2, Hash, Mic, ShieldCheck, Download } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { UserProfile } from '../types';

interface AuthScreenProps {
  onAuthenticated: (token: string, user: UserProfile) => void;
}

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('register');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [downloading, setDownloading] = useState<'zip' | 'targz' | null>(null);
  const [downloadError, setDownloadError] = useState('');

  async function handleDownload(format: 'zip' | 'targz') {
    setDownloadError('');
    setDownloading(format);
    const fileName = format === 'targz' ? 'mini-discord.tar.gz' : 'mini-discord.zip';
    const urls =
      format === 'targz'
        ? ['/api/download-project?format=targz', '/mini-discord.tar.gz']
        : ['/api/download-project?format=zip', '/mini-discord.zip'];

    try {
      let validBlob: Blob | null = null;
      for (const url of urls) {
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) continue;
        const buf = await res.arrayBuffer();
        const bytes = new Uint8Array(buf);
        const isZip = bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
        const isGzip = bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
        if ((format === 'zip' && isZip) || (format === 'targz' && isGzip)) {
          validBlob = new Blob([buf], { type: format === 'zip' ? 'application/zip' : 'application/gzip' });
          break;
        }
      }
      if (!validBlob) {
        throw new Error('Geçerli arşiv dosyası alınamadı. Lütfen sayfayı yenileyip tekrar deneyin.');
      }
      const objectUrl = URL.createObjectURL(validBlob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : 'İndirme sırasında hata oluştu.');
    } finally {
      setDownloading(null);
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
    <div className="min-h-dvh h-dvh w-full bg-[#111318] text-[#E6E9F0] flex items-start sm:items-center justify-center px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6 overflow-y-auto">
      <div className="w-full max-w-[960px] grid grid-cols-1 lg:grid-cols-12 bg-[#171A21] border border-[#2B313E] rounded-2xl overflow-hidden shadow-2xl my-auto">
        {/* Left info panel */}
        <div className="order-2 lg:order-1 lg:col-span-6 p-6 sm:p-8 lg:p-10 flex flex-col justify-between bg-[#14171E] border-t lg:border-t-0 lg:border-r border-[#2B313E]">
          <div>
            <div className="flex items-center gap-3 mb-6 lg:mb-10">
              <div className="w-9 h-9 rounded-xl bg-[#4F6BF6] flex items-center justify-center shrink-0">
                <MessageSquare className="w-5 h-5 text-white" />
              </div>
              <span className="text-lg font-semibold tracking-tight text-white">Mini Discord</span>
            </div>

            <h1 className="text-2xl lg:text-3xl font-semibold tracking-tight text-white leading-tight mb-4 [text-wrap:balance]">
              Ekibin ve arkadaşların için sade, hızlı sohbet alanı.
            </h1>
            <p className="text-sm leading-relaxed text-[#9AA4B8] max-w-[44ch]">
              Metin kanallarında anlık yazış, dosya ve görsel paylaş, özel mesajlaş ve sesli odalara doğrudan tarayıcıdan katıl.
            </p>
          </div>

          <div className="mt-10 pt-6 border-t border-[#232834] space-y-3 text-sm text-[#B7C0D1]">
            <div className="flex items-center gap-3">
              <Hash className="w-4 h-4 text-[#6F86FF] shrink-0" />
              <span>Sunucu, kanal ve davet kodu sistemi</span>
            </div>
            <div className="flex items-center gap-3">
              <Mic className="w-4 h-4 text-[#6F86FF] shrink-0" />
              <span>WebRTC ve LiveKit uyumlu sesli odalar</span>
            </div>
            <div className="flex items-center gap-3">
              <ShieldCheck className="w-4 h-4 text-[#6F86FF] shrink-0" />
              <span>Şifrelenmiş parola ve oturum doğrulaması</span>
            </div>

            <div className="pt-4 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={downloading !== null}
                  onClick={() => void handleDownload('zip')}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#E6E9F0] bg-[#1E222B] hover:bg-[#272D3A] disabled:opacity-60 border border-[#2B313E] rounded-lg transition-colors whitespace-nowrap"
                >
                  {downloading === 'zip' ? (
                    <Loader2 className="w-3.5 h-3.5 text-[#6F86FF] animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5 text-[#6F86FF]" />
                  )}
                  <span>{downloading === 'zip' ? 'Hazırlanıyor...' : 'Projeyi ZIP indir'}</span>
                </button>
                <button
                  type="button"
                  disabled={downloading !== null}
                  onClick={() => void handleDownload('targz')}
                  className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-[#9AA4B8] hover:text-white bg-transparent hover:bg-[#1E222B] disabled:opacity-60 border border-[#2B313E] rounded-lg transition-colors whitespace-nowrap"
                >
                  <span>{downloading === 'targz' ? 'Hazırlanıyor...' : 'TAR.GZ indir'}</span>
                </button>
              </div>
              {downloadError && (
                <p className="text-xs text-red-300">{downloadError}</p>
              )}
            </div>
          </div>
        </div>

        {/* Right auth form */}
        <div className="order-1 lg:order-2 lg:col-span-6 p-6 sm:p-8 lg:p-10 flex flex-col justify-center">
          <div className="flex items-center gap-2.5 mb-5 lg:hidden">
            <div className="w-8 h-8 rounded-lg bg-[#4F6BF6] flex items-center justify-center shrink-0">
              <MessageSquare className="w-4 h-4 text-white" />
            </div>
            <span className="text-base font-semibold tracking-tight text-white">Mini Discord</span>
          </div>
          <div className="flex items-center gap-1 p-1 bg-[#111318] border border-[#2B313E] rounded-lg mb-6 lg:mb-7">
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
              }}
              className={`flex-1 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'register'
                  ? 'bg-[#252A35] text-white'
                  : 'text-[#9AA4B8] hover:text-white'
              }`}
            >
              Hesap oluştur
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`flex-1 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'login'
                  ? 'bg-[#252A35] text-white'
                  : 'text-[#9AA4B8] hover:text-white'
              }`}
            >
              Giriş yap
            </button>
          </div>

          <h2 className="text-xl font-semibold text-white mb-1">
            {mode === 'login' ? 'Tekrar hoş geldin' : 'Aramıza katıl'}
          </h2>
          <p className="text-sm text-[#9AA4B8] mb-6">
            {mode === 'login'
              ? 'Devam etmek için kullanıcı bilgilerini gir.'
              : 'Kayıt olunca otomatik olarak Genel Merkez sunucusuna eklenirsin.'}
          </p>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="auth-username" className="block text-xs font-medium text-[#B7C0D1] mb-1.5">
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
                className="w-full px-3.5 py-2.5 text-base sm:text-sm bg-[#111318] border border-[#2B313E] rounded-lg text-white placeholder-[#5F697D] focus:outline-none focus:border-[#4F6BF6] transition-colors"
              />
            </div>

            {mode === 'register' && (
              <div>
                <label htmlFor="auth-displayname" className="block text-xs font-medium text-[#B7C0D1] mb-1.5">
                  Görünen ad
                </label>
                <input
                  id="auth-displayname"
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Sohbette görünecek adın"
                  className="w-full px-3.5 py-2.5 text-base sm:text-sm bg-[#111318] border border-[#2B313E] rounded-lg text-white placeholder-[#5F697D] focus:outline-none focus:border-[#4F6BF6] transition-colors"
                />
              </div>
            )}

            <div>
              <label htmlFor="auth-password" className="block text-xs font-medium text-[#B7C0D1] mb-1.5">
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
                className="w-full px-3.5 py-2.5 text-base sm:text-sm bg-[#111318] border border-[#2B313E] rounded-lg text-white placeholder-[#5F697D] focus:outline-none focus:border-[#4F6BF6] transition-colors"
              />
            </div>

            {error && (
              <div className="px-3.5 py-2.5 text-xs text-red-200 bg-red-500/15 border border-red-500/30 rounded-lg">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 bg-[#4F6BF6] hover:bg-[#425CE0] disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors flex items-center justify-center gap-2"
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
    </div>
  );
}
