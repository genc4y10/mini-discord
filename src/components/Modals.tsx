import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { X, Copy, Check, RefreshCw, Hash, Volume2, Download } from 'lucide-react';
import type { ServerSummary, UserProfile } from '../types';

interface DesktopUpdateProgress {
  phase: 'downloading' | 'installing' | 'error';
  percent?: number;
  downloadedBytes?: number;
  totalBytes?: number;
  message?: string;
}

interface DesktopUpdateCheckResult {
  currentVersion?: string;
  latestVersion?: string;
  updateAvailable?: boolean;
  downloadAvailable?: boolean;
  notes?: string;
  source?: string;
  error?: string;
}

interface DesktopAppBridge {
  isElectron?: boolean;
  reloadApp?: () => void;
  getVersion?: () => Promise<string>;
  checkForUpdates?: () => Promise<DesktopUpdateCheckResult>;
  downloadAndInstallUpdate?: () => Promise<{ ok: boolean; error?: string }>;
  onUpdateProgress?: (cb: (data: DesktopUpdateProgress) => void) => () => void;
}

function getDesktopAppBridge(): DesktopAppBridge | undefined {
  return (window as Window & { desktopApp?: DesktopAppBridge }).desktopApp;
}

function ModalFrame({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md max-h-[90dvh] flex flex-col bg-[#171A21] border border-[#2B313E] rounded-2xl shadow-2xl overflow-hidden">
        <div className="flex items-start justify-between gap-4 px-5 sm:px-6 pt-5 sm:pt-6 pb-4 shrink-0">
          <div>
            <h2 className="text-lg font-semibold text-white">{title}</h2>
            {subtitle && <p className="text-sm text-[#9AA4B8] mt-1">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="p-1.5 text-[#9AA4B8] hover:text-white hover:bg-[#252A35] rounded-lg transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-5 sm:px-6 pb-5 sm:pb-6 overflow-y-auto flex-1">{children}</div>
      </div>
    </div>
  );
}

export function ServerActionModal({
  onClose,
  onCreate,
  onJoin,
}: {
  onClose: () => void;
  onCreate: (name: string) => Promise<void>;
  onJoin: (inviteCode: string) => Promise<void>;
}) {
  const [tab, setTab] = useState<'create' | 'join'>('create');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (tab === 'create') {
        await onCreate(name.trim());
      } else {
        await onJoin(code.trim().toUpperCase());
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'İşlem başarısız.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <ModalFrame
      title={tab === 'create' ? 'Yeni sunucu oluştur' : 'Bir sunucuya katıl'}
      subtitle={
        tab === 'create'
          ? 'Kendi metin ve ses kanallarını barındıran bir alan aç.'
          : 'Arkadaşından aldığın 6–7 haneli davet kodunu gir.'
      }
      onClose={onClose}
    >
      <div className="flex items-center gap-1 p-1 bg-[#111318] border border-[#2B313E] rounded-lg mb-5">
        <button
          type="button"
          onClick={() => {
            setTab('create');
            setError('');
          }}
          className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
            tab === 'create' ? 'bg-[#252A35] text-white' : 'text-[#9AA4B8] hover:text-white'
          }`}
        >
          Sunucu oluştur
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('join');
            setError('');
          }}
          className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
            tab === 'join' ? 'bg-[#252A35] text-white' : 'text-[#9AA4B8] hover:text-white'
          }`}
        >
          Davet kodu ile katıl
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {tab === 'create' ? (
          <div>
            <label className="block text-xs font-medium text-[#B7C0D1] mb-1.5">Sunucu adı</label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={40}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Örn: Hafta Sonu Ekibi"
              className="w-full px-3.5 py-2.5 text-sm bg-[#111318] border border-[#2B313E] rounded-lg text-white placeholder-[#5F697D] focus:outline-none focus:border-[#4F6BF6]"
            />
          </div>
        ) : (
          <div>
            <label className="block text-xs font-medium text-[#B7C0D1] mb-1.5">Davet kodu</label>
            <input
              type="text"
              required
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="Örn: MERKEZ1"
              className="w-full px-3.5 py-2.5 text-sm font-mono-tabular uppercase bg-[#111318] border border-[#2B313E] rounded-lg text-white placeholder-[#5F697D] focus:outline-none focus:border-[#4F6BF6]"
            />
          </div>
        )}

        {error && (
          <div className="px-3.5 py-2 text-xs text-red-200 bg-red-500/15 border border-red-500/30 rounded-lg">
            {error}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm text-[#B7C0D1] hover:text-white hover:bg-[#252A35] rounded-lg transition-colors"
          >
            Vazgeç
          </button>
          <button
            type="submit"
            disabled={busy}
            className="px-4 py-2 text-sm font-medium bg-[#4F6BF6] hover:bg-[#425CE0] disabled:opacity-60 text-white rounded-lg transition-colors"
          >
            {busy ? 'Bekleyin...' : tab === 'create' ? 'Oluştur' : 'Katıl'}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

export function CreateChannelModal({
  defaultType = 'text',
  onClose,
  onCreate,
}: {
  defaultType?: 'text' | 'voice';
  onClose: () => void;
  onCreate: (data: { name: string; type: 'text' | 'voice'; topic: string }) => Promise<void>;
}) {
  const [type, setType] = useState<'text' | 'voice'>(defaultType);
  const [name, setName] = useState('');
  const [topic, setTopic] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await onCreate({ name: name.trim(), type, topic: topic.trim() });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kanal oluşturulamadı.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <ModalFrame
      title="Yeni kanal oluştur"
      subtitle="Metin yazışması veya sesli görüşme için kanal ekle."
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setType('text')}
            className={`flex items-center gap-2.5 p-3 rounded-lg border text-left transition-colors ${
              type === 'text'
                ? 'bg-[#252A35] border-[#4F6BF6] text-white'
                : 'bg-[#111318] border-[#2B313E] text-[#9AA4B8] hover:text-white'
            }`}
          >
            <Hash className="w-4 h-4 shrink-0" />
            <div>
              <div className="text-sm font-medium">Metin</div>
              <div className="text-[11px] text-[#8490A7]">Mesaj ve dosya</div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setType('voice')}
            className={`flex items-center gap-2.5 p-3 rounded-lg border text-left transition-colors ${
              type === 'voice'
                ? 'bg-[#252A35] border-[#4F6BF6] text-white'
                : 'bg-[#111318] border-[#2B313E] text-[#9AA4B8] hover:text-white'
            }`}
          >
            <Volume2 className="w-4 h-4 shrink-0" />
            <div>
              <div className="text-sm font-medium">Sesli</div>
              <div className="text-[11px] text-[#8490A7]">Anlık görüşme</div>
            </div>
          </button>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#B7C0D1] mb-1.5">Kanal adı</label>
          <input
            type="text"
            required
            minLength={2}
            maxLength={40}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={type === 'text' ? 'ornek-kanal' : 'Toplantı Odası'}
            className="w-full px-3.5 py-2.5 text-sm bg-[#111318] border border-[#2B313E] rounded-lg text-white placeholder-[#5F697D] focus:outline-none focus:border-[#4F6BF6]"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-[#B7C0D1] mb-1.5">Konu (isteğe bağlı)</label>
          <input
            type="text"
            maxLength={120}
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Bu kanalda neler konuşuluyor?"
            className="w-full px-3.5 py-2.5 text-sm bg-[#111318] border border-[#2B313E] rounded-lg text-white placeholder-[#5F697D] focus:outline-none focus:border-[#4F6BF6]"
          />
        </div>

        {error && (
          <div className="px-3.5 py-2 text-xs text-red-200 bg-red-500/15 border border-red-500/30 rounded-lg">
            {error}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm text-[#B7C0D1] hover:text-white hover:bg-[#252A35] rounded-lg transition-colors"
          >
            Vazgeç
          </button>
          <button
            type="submit"
            disabled={busy}
            className="px-4 py-2 text-sm font-medium bg-[#4F6BF6] hover:bg-[#425CE0] disabled:opacity-60 text-white rounded-lg transition-colors"
          >
            {busy ? 'Oluşturuluyor...' : 'Kanalı ekle'}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

export function InviteModal({
  server,
  isOwner,
  onClose,
  onRegenerate,
}: {
  server: ServerSummary;
  isOwner: boolean;
  onClose: () => void;
  onRegenerate: () => Promise<void>;
}) {
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(server.inviteCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <ModalFrame
      title={`${server.name} davet kodu`}
      subtitle="Bu kodu paylaşarak arkadaşlarını sunucuya davet edebilirsin."
      onClose={onClose}
    >
      <div className="flex items-center gap-2 p-2 pl-4 bg-[#111318] border border-[#2B313E] rounded-lg">
        <span className="flex-1 text-lg font-mono-tabular font-semibold tracking-widest text-white">
          {server.inviteCode}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="px-3 py-2 text-xs font-medium bg-[#4F6BF6] hover:bg-[#425CE0] text-white rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap"
        >
          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Kopyalandı' : 'Kopyala'}</span>
        </button>
      </div>

      {isOwner && (
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await onRegenerate();
            } finally {
              setBusy(false);
            }
          }}
          className="mt-4 inline-flex items-center gap-2 text-xs text-[#9AA4B8] hover:text-white transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
          <span>Yeni davet kodu oluştur</span>
        </button>
      )}
    </ModalFrame>
  );
}

const PROFILE_COLORS = [
  '#4F6BF6',
  '#10B981',
  '#F59E0B',
  '#EC4899',
  '#06B6D4',
  '#8B5CF6',
  '#EF4444',
  '#14B8A6',
];

export function ProfileModal({
  user,
  onClose,
  onSave,
}: {
  user: UserProfile;
  onClose: () => void;
  onSave: (patch: { displayName: string; statusText: string; bio: string; color: string }) => Promise<void>;
}) {
  const [displayName, setDisplayName] = useState(user.displayName);
  const [statusText, setStatusText] = useState(user.statusText);
  const [bio, setBio] = useState(user.bio);
  const [color, setColor] = useState(user.color);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const desktopApp = getDesktopAppBridge();
  const isElectron = Boolean(desktopApp?.isElectron && desktopApp?.checkForUpdates);

  const [currentVersion, setCurrentVersion] = useState<string>('');
  const [latestServerVersion, setLatestServerVersion] = useState<string>('');
  const [latestSource, setLatestSource] = useState<string>('');
  const [updateState, setUpdateState] = useState<
    'idle' | 'checking' | 'up-to-date' | 'available' | 'downloading' | 'installing' | 'error'
  >('idle');
  const [updateInfo, setUpdateInfo] = useState<{
    latestVersion: string;
    downloadAvailable: boolean;
    notes?: string;
  } | null>(null);
  const [updateProgress, setUpdateProgress] = useState(0);
  const [updateMessage, setUpdateMessage] = useState('');

  useEffect(() => {
    let active = true;
    if (isElectron && desktopApp?.getVersion) {
      desktopApp
        .getVersion()
        .then((v) => {
          if (active && typeof v === 'string') setCurrentVersion(v);
        })
        .catch(() => {});
    }

    fetch('/api/desktop/latest-version', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { version?: string; downloadAvailable?: boolean; notes?: string; source?: string } | null) => {
        if (!active || !data || typeof data.version !== 'string') return;
        setLatestServerVersion(data.version);
        if (typeof data.source === 'string') setLatestSource(data.source);
        setUpdateInfo({
          latestVersion: data.version,
          downloadAvailable: Boolean(data.downloadAvailable),
          notes: data.notes,
        });
      })
      .catch(() => {});

    if (!isElectron || !desktopApp?.onUpdateProgress) return () => { active = false; };

    const unsubscribe = desktopApp.onUpdateProgress((data) => {
      if (!active || !data) return;
      if (data.phase === 'downloading') {
        setUpdateState('downloading');
        setUpdateProgress(typeof data.percent === 'number' ? Math.max(0, Math.min(100, data.percent)) : 0);
        setUpdateMessage('Yeni sürüm indiriliyor...');
      } else if (data.phase === 'installing') {
        setUpdateState('installing');
        setUpdateProgress(100);
        setUpdateMessage('Kurulum başlatılıyor, uygulama yeniden açılacak...');
      } else if (data.phase === 'error') {
        setUpdateState('error');
        setUpdateMessage(data.message || 'Güncelleme indirilemedi.');
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [isElectron]);

  async function handleCheckUpdates() {
    setUpdateState('checking');
    setUpdateMessage('');
    setUpdateProgress(0);

    if (isElectron && desktopApp?.checkForUpdates) {
      try {
        const res = await desktopApp.checkForUpdates();
        if (res.currentVersion) setCurrentVersion(res.currentVersion);
        if (res.latestVersion) setLatestServerVersion(res.latestVersion);
        if (typeof res.source === 'string') setLatestSource(res.source);
        if (res.error) {
          setUpdateState('error');
          setUpdateMessage(res.error);
          return;
        }
        const latestVersion = res.latestVersion || res.currentVersion || '1.0.0';
        const downloadAvailable = Boolean(res.downloadAvailable);
        setUpdateInfo({
          latestVersion,
          downloadAvailable,
          notes: res.notes,
        });
        if (res.updateAvailable) {
          setUpdateState('available');
          setUpdateMessage(
            downloadAvailable
              ? `Yeni sürüm hazır: v${latestVersion} (yüklü: v${res.currentVersion || currentVersion || '1.0.0'})`
              : `v${latestVersion} yayınlandı ancak indirme dosyası henüz tanımlanmamış.`
          );
        } else {
          setUpdateState('up-to-date');
          setUpdateMessage(`Güncel sürümü kullanıyorsunuz (v${res.currentVersion || latestVersion}).`);
        }
      } catch (err) {
        setUpdateState('error');
        setUpdateMessage(err instanceof Error ? err.message : 'Güncelleme kontrol edilemedi.');
      }
      return;
    }

    // Web / PWA: trigger service worker update check and query latest desktop release
    try {
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker
          .getRegistration()
          .then((reg) => reg?.update())
          .catch(() => {});
      }
      const res = await fetch('/api/desktop/latest-version?refresh=1', { cache: 'no-store' });
      if (!res.ok) {
        throw new Error('Sürüm bilgisi alınamadı.');
      }
      const data = (await res.json()) as {
        version?: string;
        downloadAvailable?: boolean;
        notes?: string;
      };
      const latestVersion = data.version || '1.0.0';
      const downloadAvailable = Boolean(data.downloadAvailable);
      setLatestServerVersion(latestVersion);
      setUpdateInfo({
        latestVersion,
        downloadAvailable,
        notes: data.notes,
      });
      if (downloadAvailable) {
        setUpdateState('up-to-date');
        setUpdateMessage(`Web uygulaması güncel. Masaüstü sürüm: v${latestVersion}`);
      } else {
        setUpdateState('up-to-date');
        setUpdateMessage(`Web uygulaması güncel. Masaüstü sürüm: v${latestVersion}`);
      }
    } catch (err) {
      setUpdateState('error');
      setUpdateMessage(err instanceof Error ? err.message : 'Güncelleme kontrol edilemedi.');
    }
  }

  async function handleInstallUpdate() {
    if (!desktopApp?.downloadAndInstallUpdate) return;
    setUpdateState('downloading');
    setUpdateProgress(0);
    setUpdateMessage('Yeni sürüm indiriliyor...');
    const res = await desktopApp.downloadAndInstallUpdate();
    if (!res.ok) {
      setUpdateState('error');
      setUpdateMessage(res.error || 'Güncelleme kurulumu başlatılamadı.');
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await onSave({
        displayName: displayName.trim(),
        statusText: statusText.trim(),
        bio: bio.trim(),
        color,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Profil kaydedilemedi.');
    } finally {
      setBusy(false);
    }
  }

  const isCheckingOrBusy =
    updateState === 'checking' || updateState === 'downloading' || updateState === 'installing';

  return (
    <ModalFrame title="Profil ayarları" subtitle={`@${user.username}`} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-[#B7C0D1] mb-1.5">Görünen ad</label>
          <input
            type="text"
            required
            minLength={2}
            maxLength={32}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="w-full px-3.5 py-2.5 text-sm bg-[#111318] border border-[#2B313E] rounded-lg text-white focus:outline-none focus:border-[#4F6BF6]"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-[#B7C0D1] mb-1.5">Durum notu</label>
          <input
            type="text"
            maxLength={60}
            value={statusText}
            onChange={(e) => setStatusText(e.target.value)}
            placeholder="Örn: Kod yazıyorum"
            className="w-full px-3.5 py-2.5 text-sm bg-[#111318] border border-[#2B313E] rounded-lg text-white placeholder-[#5F697D] focus:outline-none focus:border-[#4F6BF6]"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-[#B7C0D1] mb-1.5">Hakkımda</label>
          <textarea
            rows={2}
            maxLength={160}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="Kısa bir açıklama..."
            className="w-full px-3.5 py-2.5 text-sm bg-[#111318] border border-[#2B313E] rounded-lg text-white placeholder-[#5F697D] focus:outline-none focus:border-[#4F6BF6] resize-none"
          />
        </div>

        <div>
          <span className="block text-xs font-medium text-[#B7C0D1] mb-2">Profil rengi</span>
          <div className="flex items-center gap-2 flex-wrap">
            {PROFILE_COLORS.map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => setColor(hex)}
                className={`w-7 h-7 rounded-full transition-transform ${
                  color === hex ? 'ring-2 ring-white ring-offset-2 ring-offset-[#171A21] scale-110' : 'hover:scale-105'
                }`}
                style={{ backgroundColor: hex }}
                aria-label={`Renk ${hex}`}
              />
            ))}
          </div>
        </div>

        {error && (
          <div className="px-3.5 py-2 text-xs text-red-200 bg-red-500/15 border border-red-500/30 rounded-lg">
            {error}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm text-[#B7C0D1] hover:text-white hover:bg-[#252A35] rounded-lg transition-colors"
          >
            Vazgeç
          </button>
          <button
            type="submit"
            disabled={busy}
            className="px-4 py-2 text-sm font-medium bg-[#4F6BF6] hover:bg-[#425CE0] disabled:opacity-60 text-white rounded-lg transition-colors"
          >
            {busy ? 'Kaydediliyor...' : 'Kaydet'}
          </button>
        </div>
      </form>

      <div className="mt-5 pt-5 border-t border-[#2B313E] space-y-3">
        {isElectron ? (
          <>
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div className="min-w-0">
                <h3 className="text-sm font-medium text-white">Uygulama &amp; Güncellemeler</h3>
                <p className="text-xs text-[#8D96A8]">
                  {`Yüklü: v${currentVersion || '...'}${latestServerVersion ? ` • Güncel: v${latestServerVersion}` : ''}`}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0 flex-wrap">
                {desktopApp?.reloadApp && (
                  <button
                    type="button"
                    onClick={() => desktopApp.reloadApp?.()}
                    disabled={isCheckingOrBusy}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-[#1B1F29] hover:bg-[#252B39] disabled:opacity-60 text-[#CBD3E1] border border-[#2C3344] rounded-lg transition-colors"
                  >
                    <span>Arayüzü yenile</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleCheckUpdates}
                  disabled={isCheckingOrBusy}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#222733] hover:bg-[#2C3242] disabled:opacity-60 text-white border border-[#323A4B] rounded-lg transition-colors shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${updateState === 'checking' ? 'animate-spin' : ''}`} />
                  <span>{updateState === 'checking' ? 'Kontrol ediliyor...' : 'Güncellemeleri kontrol et'}</span>
                </button>
              </div>
            </div>
            <p className="text-[11px] text-[#7D879C] leading-relaxed">
              Sohbet ve ses yenilikleri sunucudan otomatik gelir. Yeni masaüstü sürümü çıktığında kurulum penceresi açmadan mevcut Duman’ın üzerine sessizce kurulur ve uygulama yeniden açılır.
            </p>
            {latestSource === 'desktop-package' && (
              <div className="px-3 py-2 text-[11px] text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded-lg leading-relaxed">
                Sunucu şu an GitHub’daki en son sürüm bilgisini alamadı (yedek sürüm gösteriliyor). Render ortamında <span className="font-mono">DESKTOP_EXE_URL</span> ve varsa eski <span className="font-mono">GITHUB_TOKEN</span> ayarlarını kontrol edin.
              </div>
            )}

            {updateState !== 'idle' && updateState !== 'checking' && (
              <div
                className={`p-3 rounded-lg border text-xs space-y-2.5 ${
                  updateState === 'error'
                    ? 'bg-red-500/10 border-red-500/30 text-red-200'
                    : updateState === 'available' || updateState === 'downloading' || updateState === 'installing'
                    ? 'bg-[#4F6BF6]/10 border-[#4F6BF6]/30 text-[#DCE3FF]'
                    : 'bg-[#111318] border-[#2B313E] text-[#B7C0D1]'
                }`}
              >
                {updateMessage && <p className="leading-relaxed">{updateMessage}</p>}

                {updateInfo?.notes && updateState === 'available' && (
                  <p className="text-[11px] text-[#B7C0D1] whitespace-pre-line line-clamp-4">
                    {updateInfo.notes}
                  </p>
                )}

                {(updateState === 'downloading' || updateState === 'installing') && (
                  <div className="space-y-1">
                    <div className="w-full h-1.5 bg-[#1E232F] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#4F6BF6] transition-all duration-200"
                        style={{ width: `${updateProgress}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-[11px] text-[#8D96A8]">
                      <span>{updateState === 'installing' ? 'Kuruluyor...' : 'İndiriliyor'}</span>
                      <span>%{updateProgress}</span>
                    </div>
                  </div>
                )}

                {updateState === 'available' && updateInfo?.downloadAvailable && (
                  <button
                    type="button"
                    onClick={handleInstallUpdate}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#4F6BF6] hover:bg-[#425CE0] text-white rounded-lg transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>İndir ve otomatik kur</span>
                  </button>
                )}
              </div>
            )}
          </>
        ) : (
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-sm font-medium text-white">Uygulama sürümü</h3>
              <p className="text-xs text-[#8D96A8]">
                {latestServerVersion
                  ? `Duman Web • Güncel sürüm v${latestServerVersion}`
                  : 'Duman Web • Güncel sürüm'}
              </p>
            </div>
            <span className="text-xs font-medium text-emerald-400 shrink-0">Güncel</span>
          </div>
        )}
      </div>
    </ModalFrame>
  );
}
