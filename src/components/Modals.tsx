import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import {
  X,
  Copy,
  Check,
  RefreshCw,
  Hash,
  Volume2,
  Download,
  Server,
  UserPlus,
  UserCog,
  Link2,
  Pencil,
  Trash2,
  FileText,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import type { Channel, ServerSummary, UserProfile } from '../types';
import type { ThemeId } from '../lib/themes';
import {
  downloadLogFile,
  getCombinedLogSummary,
  getDesktopAppBridge,
  type LogSummary,
  type PendingVoiceResume,
} from '../lib/settingsStore';
import { ThemePickerGrid } from './ThemePicker';

function ModalFrame({
  title,
  subtitle,
  icon,
  maxWidthClass = 'max-w-[360px]',
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  maxWidthClass?: string;
  onClose: () => void;
  children: ReactNode;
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
        className={`w-full ${maxWidthClass} max-h-[88dvh] flex flex-col bg-[#2D3341] border border-[#444D61] rounded-xl shadow-2xl overflow-hidden`}
      >
        <div className="flex items-start justify-between gap-3 px-4 pt-4 pb-3 border-b border-[#3D4557] bg-[#272C38]/80 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {icon && (
              <div className="w-8 h-8 rounded-lg bg-[#5B73E8]/20 border border-[#5B73E8]/35 text-[#A8B8FF] flex items-center justify-center shrink-0">
                {icon}
              </div>
            )}
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-white truncate">{title}</h2>
              {subtitle && <p className="text-[11px] text-[#B0BACB] truncate mt-0.5">{subtitle}</p>}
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
        <div className="px-4 py-3.5 overflow-y-auto chat-scroll flex-1">{children}</div>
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
      title={tab === 'create' ? 'Yeni sunucu' : 'Sunucuya katıl'}
      subtitle={
        tab === 'create'
          ? 'Metin ve ses kanalları için alan aç.'
          : 'Arkadaşının paylaştığı davet kodunu gir.'
      }
      icon={<Server className="w-4 h-4" />}
      onClose={onClose}
    >
      <div className="flex items-center gap-1 p-0.5 bg-[#232732] border border-[#444D61] rounded-lg mb-3.5">
        <button
          type="button"
          onClick={() => {
            setTab('create');
            setError('');
          }}
          className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
            tab === 'create' ? 'bg-[#3D4557] text-white' : 'text-[#B0BACB] hover:text-white'
          }`}
        >
          Oluştur
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('join');
            setError('');
          }}
          className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
            tab === 'join' ? 'bg-[#3D4557] text-white' : 'text-[#B0BACB] hover:text-white'
          }`}
        >
          Kod ile katıl
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        {tab === 'create' ? (
          <div>
            <label className="block text-[11px] font-medium text-[#D1D8E5] mb-1">Sunucu adı</label>
            <input
              type="text"
              required
              autoFocus
              minLength={2}
              maxLength={40}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Örn: Hafta Sonu Ekibi"
              className="w-full px-3 py-2 text-xs bg-[#232732] border border-[#444D61] rounded-lg text-white placeholder-[#828FA6] focus:outline-none focus:border-[#5B73E8]"
            />
          </div>
        ) : (
          <div>
            <label className="block text-[11px] font-medium text-[#D1D8E5] mb-1">Davet kodu</label>
            <input
              type="text"
              required
              autoFocus
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="Örn: MERKEZ1"
              className="w-full px-3 py-2 text-xs font-mono-tabular uppercase bg-[#232732] border border-[#444D61] rounded-lg text-white placeholder-[#828FA6] focus:outline-none focus:border-[#5B73E8]"
            />
          </div>
        )}

        {error && (
          <div className="px-3 py-1.5 text-[11px] text-red-100 bg-red-500/20 border border-red-400/35 rounded-lg">
            {error}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs text-[#D1D8E5] hover:text-white hover:bg-[#3D4557] rounded-lg transition-colors"
          >
            Vazgeç
          </button>
          <button
            type="submit"
            disabled={busy}
            className="px-3.5 py-1.5 text-xs font-medium bg-[#5B73E8] hover:bg-[#4D64D8] disabled:opacity-60 text-white rounded-lg transition-colors"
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
      title="Yeni kanal"
      subtitle="Metin veya sesli oda ekle."
      icon={type === 'voice' ? <Volume2 className="w-4 h-4" /> : <Hash className="w-4 h-4" />}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setType('text')}
            className={`flex items-center gap-2 p-2.5 rounded-lg border text-left transition-colors ${
              type === 'text'
                ? 'bg-[#3D4557] border-[#5B73E8] text-white'
                : 'bg-[#232732] border-[#444D61] text-[#B0BACB] hover:text-white'
            }`}
          >
            <Hash className="w-4 h-4 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-medium">Metin</div>
              <div className="text-[10px] text-[#94A0B5] truncate">Mesaj, dosya</div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setType('voice')}
            className={`flex items-center gap-2 p-2.5 rounded-lg border text-left transition-colors ${
              type === 'voice'
                ? 'bg-[#3D4557] border-[#5B73E8] text-white'
                : 'bg-[#232732] border-[#444D61] text-[#B0BACB] hover:text-white'
            }`}
          >
            <Volume2 className="w-4 h-4 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-medium">Sesli</div>
              <div className="text-[10px] text-[#94A0B5] truncate">Anlık görüşme</div>
            </div>
          </button>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-[#D1D8E5] mb-1">Kanal adı</label>
          <input
            type="text"
            required
            autoFocus
            minLength={2}
            maxLength={40}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={type === 'text' ? 'ornek-kanal' : 'Toplantı Odası'}
            className="w-full px-3 py-2 text-xs bg-[#232732] border border-[#444D61] rounded-lg text-white placeholder-[#828FA6] focus:outline-none focus:border-[#5B73E8]"
          />
        </div>

        <div>
          <label className="block text-[11px] font-medium text-[#D1D8E5] mb-1">Konu (opsiyonel)</label>
          <input
            type="text"
            maxLength={120}
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Kısa açıklama..."
            className="w-full px-3 py-2 text-xs bg-[#232732] border border-[#444D61] rounded-lg text-white placeholder-[#828FA6] focus:outline-none focus:border-[#5B73E8]"
          />
        </div>

        {error && (
          <div className="px-3 py-1.5 text-[11px] text-red-100 bg-red-500/20 border border-red-400/35 rounded-lg">
            {error}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs text-[#D1D8E5] hover:text-white hover:bg-[#3D4557] rounded-lg transition-colors"
          >
            Vazgeç
          </button>
          <button
            type="submit"
            disabled={busy}
            className="px-3.5 py-1.5 text-xs font-medium bg-[#5B73E8] hover:bg-[#4D64D8] disabled:opacity-60 text-white rounded-lg transition-colors"
          >
            {busy ? 'Ekleniyor...' : 'Oluştur'}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

export function EditChannelModal({
  channel,
  canDelete,
  onClose,
  onSave,
  onDelete,
}: {
  channel: Channel;
  canDelete: boolean;
  onClose: () => void;
  onSave: (channelId: string, patch: { name: string; topic: string }) => Promise<void>;
  onDelete: (channelId: string) => Promise<void>;
}) {
  const [name, setName] = useState(channel.name);
  const [topic, setTopic] = useState(channel.topic);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await onSave(channel.id, { name: name.trim(), topic: topic.trim() });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kanal güncellenemedi.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    setError('');
    setBusy(true);
    try {
      await onDelete(channel.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kanal silinemedi.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <ModalFrame
      title={channel.type === 'voice' ? 'Ses kanalını düzenle' : 'Metin kanalını düzenle'}
      subtitle={channel.type === 'voice' ? channel.name : `#${channel.name}`}
      icon={<Pencil className="w-4 h-4" />}
      maxWidthClass="max-w-[360px]"
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        <div>
          <label className="block text-[11px] font-medium text-[#D1D8E5] mb-1">Kanal adı</label>
          <input
            type="text"
            required
            autoFocus
            minLength={2}
            maxLength={40}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-[#232732] border border-[#444D61] rounded-lg text-white placeholder-[#828FA6] focus:outline-none focus:border-[#5B73E8]"
          />
        </div>

        <div>
          <label className="block text-[11px] font-medium text-[#D1D8E5] mb-1">Konu (opsiyonel)</label>
          <input
            type="text"
            maxLength={120}
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Kısa açıklama..."
            className="w-full px-3 py-2 text-xs bg-[#232732] border border-[#444D61] rounded-lg text-white placeholder-[#828FA6] focus:outline-none focus:border-[#5B73E8]"
          />
        </div>

        {error && (
          <div className="px-3 py-1.5 text-[11px] text-red-100 bg-red-500/20 border border-red-400/35 rounded-lg">
            {error}
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-1">
          {canDelete ? (
            confirmDelete ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDelete()}
                  className="px-2.5 py-1.5 text-[11px] font-medium bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white rounded-lg transition-colors"
                >
                  Silmeyi onayla
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmDelete(false)}
                  className="px-2 py-1.5 text-[11px] text-[#B0BACB] hover:text-white rounded-lg transition-colors"
                >
                  İptal
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-red-200 hover:text-white hover:bg-red-500/25 border border-red-400/30 rounded-lg transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Sil</span>
              </button>
            )
          ) : (
            <span />
          )}

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-xs text-[#D1D8E5] hover:text-white hover:bg-[#3D4557] rounded-lg transition-colors"
            >
              Vazgeç
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-3.5 py-1.5 text-xs font-medium bg-[#5B73E8] hover:bg-[#4D64D8] disabled:opacity-60 text-white rounded-lg transition-colors"
            >
              {busy ? 'Kaydediliyor...' : 'Kaydet'}
            </button>
          </div>
        </div>
      </form>
    </ModalFrame>
  );
}

const INVITE_BASE_URL = 'https://mini-discord-byvz.onrender.com/';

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
  const [copiedKey, setCopiedKey] = useState<'none' | 'code' | 'link'>('none');
  const [busy, setBusy] = useState(false);

  const inviteLink = `${INVITE_BASE_URL}?invite=${encodeURIComponent(server.inviteCode)}`;

  async function copyText(text: string, kind: 'code' | 'link') {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(kind);
      setTimeout(() => setCopiedKey('none'), 1800);
    } catch {
      setCopiedKey('none');
    }
  }

  return (
    <ModalFrame
      title={`${server.name} · Davet`}
      subtitle="Linki veya kodu paylaşarak direkt davet et."
      icon={<UserPlus className="w-4 h-4" />}
      maxWidthClass="max-w-[380px]"
      onClose={onClose}
    >
      <div className="space-y-3">
        <div>
          <label className="block text-[11px] font-medium text-[#D1D8E5] mb-1 flex items-center gap-1">
            <Link2 className="w-3.5 h-3.5 text-[#A8B8FF]" />
            <span>Direkt davet linki</span>
          </label>
          <div className="flex items-center gap-1.5 p-1.5 pl-2.5 bg-[#232732] border border-[#444D61] rounded-lg">
            <span className="flex-1 text-[11px] font-mono-tabular text-[#E5EAF2] truncate">
              {inviteLink}
            </span>
            <button
              type="button"
              onClick={() => void copyText(inviteLink, 'link')}
              className="px-2.5 py-1.5 text-[11px] font-medium bg-[#5B73E8] hover:bg-[#4D64D8] text-white rounded-md transition-colors flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              {copiedKey === 'link' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
              <span>{copiedKey === 'link' ? 'Kopyalandı' : 'Linki kopyala'}</span>
            </button>
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-[#D1D8E5] mb-1">Davet kodu</label>
          <div className="flex items-center gap-2 p-1.5 pl-3 bg-[#232732] border border-[#444D61] rounded-lg">
            <span className="flex-1 text-sm font-mono-tabular font-semibold tracking-widest text-white">
              {server.inviteCode}
            </span>
            <button
              type="button"
              onClick={() => void copyText(server.inviteCode, 'code')}
              className="px-2.5 py-1.5 text-[11px] font-medium bg-[#343B4A] hover:bg-[#3D4557] text-[#E5EAF2] border border-[#444D61] rounded-md transition-colors flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              {copiedKey === 'code' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
              <span>{copiedKey === 'code' ? 'Kopyalandı' : 'Kodu kopyala'}</span>
            </button>
          </div>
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
            className="inline-flex items-center gap-1.5 text-[11px] text-[#B0BACB] hover:text-white transition-colors"
          >
            <RefreshCw className={`w-3 h-3 ${busy ? 'animate-spin' : ''}`} />
            <span>Yeni kod üret</span>
          </button>
        )}
      </div>
    </ModalFrame>
  );
}

const PROFILE_COLORS = [
  '#5B73E8',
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
  activeTheme,
  onChangeTheme,
  onPrepareUpdate,
  onClose,
  onSave,
}: {
  user: UserProfile;
  activeTheme?: ThemeId;
  onChangeTheme?: (id: ThemeId) => void;
  onPrepareUpdate?: () => Promise<PendingVoiceResume | null>;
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
  const [logsOpen, setLogsOpen] = useState(false);
  const [logSummary, setLogSummary] = useState<LogSummary | null>(null);
  const [loadingLogs, setLoadingLogs] = useState(false);

  useEffect(() => {
    if (!logsOpen) return;
    let active = true;
    setLoadingLogs(true);
    getCombinedLogSummary()
      .then((summary) => {
        if (active) setLogSummary(summary);
      })
      .finally(() => {
        if (active) setLoadingLogs(false);
      });
    return () => {
      active = false;
    };
  }, [logsOpen]);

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

    try {
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker
          .getRegistration()
          .then((reg) => reg?.update())
          .catch(() => {});
      }
      const res = await fetch('/api/desktop/latest-version?refresh=1', { cache: 'no-store' });
      if (!res.ok) throw new Error('Sürüm bilgisi alınamadı.');
      const data = (await res.json()) as {
        version?: string;
        downloadAvailable?: boolean;
        notes?: string;
      };
      const latestVersion = data.version || '1.0.0';
      setLatestServerVersion(latestVersion);
      setUpdateInfo({
        latestVersion,
        downloadAvailable: Boolean(data.downloadAvailable),
        notes: data.notes,
      });
      setUpdateState('up-to-date');
      setUpdateMessage(`Web uygulaması güncel. Masaüstü sürüm: v${latestVersion}`);
    } catch (err) {
      setUpdateState('error');
      setUpdateMessage(err instanceof Error ? err.message : 'Güncelleme kontrol edilemedi.');
    }
  }

  async function handleInstallUpdate() {
    if (!desktopApp?.downloadAndInstallUpdate) return;
    setUpdateState('downloading');
    setUpdateProgress(0);
    setUpdateMessage('Ayarlar ve aktif sesli lobi kaydediliyor...');
    const resumeState = onPrepareUpdate ? await onPrepareUpdate() : null;
    setUpdateMessage('Yeni sürüm indiriliyor...');
    const res = await desktopApp.downloadAndInstallUpdate(resumeState);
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
    <ModalFrame
      title="Profil ayarları"
      subtitle={`@${user.username}`}
      icon={<UserCog className="w-4 h-4" />}
      maxWidthClass="max-w-[380px]"
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] font-medium text-[#D1D8E5] mb-1">Görünen ad</label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={32}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs bg-[#232732] border border-[#444D61] rounded-lg text-white focus:outline-none focus:border-[#5B73E8]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-[#D1D8E5] mb-1">Durum notu</label>
            <input
              type="text"
              maxLength={60}
              value={statusText}
              onChange={(e) => setStatusText(e.target.value)}
              placeholder="Örn: Müsait"
              className="w-full px-2.5 py-1.5 text-xs bg-[#232732] border border-[#444D61] rounded-lg text-white placeholder-[#828FA6] focus:outline-none focus:border-[#5B73E8]"
            />
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-[#D1D8E5] mb-1">Hakkımda</label>
          <textarea
            rows={2}
            maxLength={160}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="Kısa bir açıklama..."
            className="w-full px-2.5 py-1.5 text-xs bg-[#232732] border border-[#444D61] rounded-lg text-white placeholder-[#828FA6] focus:outline-none focus:border-[#5B73E8] resize-none"
          />
        </div>

        <div className="flex items-center justify-between gap-2 pt-0.5">
          <span className="text-[11px] font-medium text-[#D1D8E5]">Profil rengi</span>
          <div className="flex items-center gap-1.5 flex-wrap">
            {PROFILE_COLORS.map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => setColor(hex)}
                className={`w-5 h-5 rounded-full transition-transform ${
                  color === hex ? 'ring-2 ring-white ring-offset-2 ring-offset-[#2D3341] scale-110' : 'hover:scale-105'
                }`}
                style={{ backgroundColor: hex }}
                aria-label={`Renk ${hex}`}
              />
            ))}
          </div>
        </div>

        {error && (
          <div className="px-3 py-1.5 text-[11px] text-red-100 bg-red-500/20 border border-red-400/35 rounded-lg">
            {error}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs text-[#D1D8E5] hover:text-white hover:bg-[#3D4557] rounded-lg transition-colors"
          >
            Vazgeç
          </button>
          <button
            type="submit"
            disabled={busy}
            className="px-3.5 py-1.5 text-xs font-medium bg-[#5B73E8] hover:bg-[#4D64D8] disabled:opacity-60 text-white rounded-lg transition-colors"
          >
            {busy ? 'Kaydediliyor...' : 'Kaydet'}
          </button>
        </div>
      </form>

      {activeTheme && onChangeTheme && (
        <div className="mt-3.5 pt-3 border-t border-[#3D4557] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-white">Görünüm teması</h3>
            <span className="text-[10.5px] text-[#94A0B5]">13 tema (ara ton, koyu &amp; açık)</span>
          </div>
          <ThemePickerGrid activeTheme={activeTheme} onSelect={onChangeTheme} />
        </div>
      )}

      <div className="mt-3.5 pt-3 border-t border-[#3D4557] space-y-2.5">
        {isElectron ? (
          <>
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-xs font-semibold text-white">Uygulama &amp; Güncellemeler</h3>
                <p className="text-[11px] text-[#B0BACB] font-mono-tabular">
                  {`Yüklü: v${currentVersion || '...'}${latestServerVersion ? ` · Güncel: v${latestServerVersion}` : ''}`}
                </p>
              </div>
              {desktopApp?.reloadApp && (
                <button
                  type="button"
                  onClick={() => desktopApp.reloadApp?.()}
                  disabled={isCheckingOrBusy}
                  className="px-2 py-1 text-[11px] font-medium bg-[#343B4A] hover:bg-[#3D4557] disabled:opacity-60 text-[#E5EAF2] border border-[#444D61] rounded-md transition-colors shrink-0"
                >
                  Yenile
                </button>
              )}
            </div>

            <div className="space-y-1.5">
              <button
                type="button"
                onClick={handleCheckUpdates}
                disabled={isCheckingOrBusy}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#343B4A] hover:bg-[#3D4557] disabled:opacity-60 text-white border border-[#444D61] rounded-lg transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${updateState === 'checking' ? 'animate-spin' : ''}`} />
                <span>{updateState === 'checking' ? 'Kontrol ediliyor...' : 'Güncellemeleri kontrol et'}</span>
              </button>

              {updateState === 'available' && updateInfo?.downloadAvailable && (
                <button
                  type="button"
                  onClick={handleInstallUpdate}
                  disabled={isCheckingOrBusy}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#5B73E8] hover:bg-[#4D64D8] disabled:opacity-60 text-white rounded-lg transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{`Yeni sürüme güncelle (v${updateInfo.latestVersion})`}</span>
                </button>
              )}
            </div>

            <p className="text-[10.5px] text-[#94A0B5] leading-snug">
              Güncelleme sırasında ayarlarınız ve bulunduğunuz sesli lobi kayıt dosyasına alınır; uygulama açıldığında otomatik geri yüklenir.
            </p>

            {latestSource === 'desktop-package' && (
              <div className="px-2.5 py-1.5 text-[11px] text-amber-100 bg-amber-500/15 border border-amber-400/35 rounded-lg leading-snug">
                GitHub son sürüm bilgisi alınamadı (yedek sürüm gösteriliyor). Render ortamında <span className="font-mono">DESKTOP_EXE_URL</span> ve varsa eski <span className="font-mono">GITHUB_TOKEN</span> ayarlarını kontrol edin.
              </div>
            )}

            {updateState !== 'idle' && updateState !== 'checking' && (
              <div
                className={`p-2.5 rounded-lg border text-[11px] space-y-2 ${
                  updateState === 'error'
                    ? 'bg-red-500/15 border-red-400/35 text-red-100'
                    : updateState === 'available' || updateState === 'downloading' || updateState === 'installing'
                    ? 'bg-[#5B73E8]/15 border-[#5B73E8]/40 text-[#E5EAFF]'
                    : 'bg-[#232732] border-[#444D61] text-[#D1D8E5]'
                }`}
              >
                {updateMessage && <p className="leading-snug">{updateMessage}</p>}

                {updateInfo?.notes && updateState === 'available' && (
                  <p className="text-[10px] text-[#D1D8E5] whitespace-pre-line line-clamp-3">
                    {updateInfo.notes}
                  </p>
                )}

                {(updateState === 'downloading' || updateState === 'installing') && (
                  <div className="space-y-1">
                    <div className="w-full h-1.5 bg-[#343B4A] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#5B73E8] transition-all duration-200"
                        style={{ width: `${updateProgress}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-[10px] text-[#B0BACB] font-mono-tabular">
                      <span>{updateState === 'installing' ? 'Kuruluyor ve yeniden açılıyor...' : 'İndiriliyor'}</span>
                      <span>%{updateProgress}</span>
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-xs font-semibold text-white">Uygulama sürümü</h3>
                <p className="text-[11px] text-[#B0BACB]">
                  {latestServerVersion
                    ? `Duman Web · Güncel v${latestServerVersion}`
                    : 'Duman Web · Güncel sürüm'}
                </p>
              </div>
              <span className="text-[11px] font-medium text-emerald-300 shrink-0">Güncel</span>
            </div>
            <button
              type="button"
              onClick={handleCheckUpdates}
              disabled={isCheckingOrBusy}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#343B4A] hover:bg-[#3D4557] disabled:opacity-60 text-white border border-[#444D61] rounded-lg transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${updateState === 'checking' ? 'animate-spin' : ''}`} />
              <span>{updateState === 'checking' ? 'Kontrol ediliyor...' : 'Güncellemeleri kontrol et'}</span>
            </button>
            {updateMessage && (
              <p className="text-[11px] text-[#D1D8E5]">{updateMessage}</p>
            )}
          </div>
        )}

        <div className="pt-2 border-t border-[#3D4557]/80">
          <button
            type="button"
            onClick={() => setLogsOpen((v) => !v)}
            className="w-full flex items-center justify-between gap-2 text-[11px] font-medium text-[#D1D8E5] hover:text-white transition-colors"
          >
            <span className="inline-flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-[#A8B8FF]" />
              <span>Ayar ve kayıt dosyası</span>
            </span>
            {logsOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          {logsOpen && (
            <div className="mt-2 p-2.5 bg-[#232732] border border-[#444D61] rounded-lg space-y-2">
              {logSummary?.settingsPath && (
                <p className="text-[10px] text-[#94A0B5] font-mono break-all leading-snug">
                  {logSummary.settingsPath}
                </p>
              )}
              <div className="max-h-28 overflow-y-auto chat-scroll bg-[#1D212B] border border-[#343B4A] rounded-md p-2 text-[9.5px] font-mono text-[#CBD5E1] space-y-0.5 leading-snug">
                {loadingLogs ? (
                  <p className="text-[#94A0B5]">Kayıtlar okunuyor...</p>
                ) : logSummary && logSummary.recentLines.length > 0 ? (
                  logSummary.recentLines.slice(-12).map((line, idx) => (
                    <div key={`${idx}-${line.slice(0, 18)}`} className="break-words">
                      {line}
                    </div>
                  ))
                ) : (
                  <p className="text-[#94A0B5]">Henüz kayıt satırı yok.</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => void downloadLogFile()}
                className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium bg-[#343B4A] hover:bg-[#3D4557] text-[#E5EAF2] border border-[#444D61] rounded-md transition-colors"
              >
                <Download className="w-3 h-3" />
                <span>Kaydı indir</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </ModalFrame>
  );
}
