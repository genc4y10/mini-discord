import type { AudioSettings } from '../components/VoiceModals';

export interface PendingVoiceResume {
  channelId: string;
  serverId: string | null;
  muted: boolean;
  deafened: boolean;
  savedAt: number;
}

export interface PersistedAppSettings {
  themeId?: string;
  audioSettings?: AudioSettings;
  voiceCardScale?: number;
  showMembers?: boolean;
  lastServerId?: string | null;
  lastChannelId?: string | null;
  lastViewMode?: 'server' | 'dm';
  pendingVoice?: PendingVoiceResume | null;
  lastKnownVersion?: string;
  lastUpdatedFromVersion?: string;
  updatedAt?: string;
}

export interface LogSummary {
  source: 'desktop-log' | 'local-storage';
  settingsPath: string;
  eventsPath: string;
  recentLines: string[];
}

export interface DesktopUpdateProgress {
  phase: 'downloading' | 'installing' | 'error';
  percent?: number;
  downloadedBytes?: number;
  totalBytes?: number;
  message?: string;
}

export interface DesktopUpdateCheckResult {
  currentVersion?: string;
  latestVersion?: string;
  updateAvailable?: boolean;
  downloadAvailable?: boolean;
  notes?: string;
  source?: string;
  error?: string;
}

export interface DesktopAppBridge {
  isElectron?: boolean;
  reloadApp?: () => void;
  getVersion?: () => Promise<string>;
  checkForUpdates?: () => Promise<DesktopUpdateCheckResult>;
  downloadAndInstallUpdate?: (
    resumeState?: PendingVoiceResume | null
  ) => Promise<{ ok: boolean; error?: string }>;
  onUpdateProgress?: (cb: (data: DesktopUpdateProgress) => void) => () => void;
  loadSettings?: () => Promise<{
    settings?: PersistedAppSettings;
    settingsPath?: string;
    eventsPath?: string;
  }>;
  saveSettings?: (
    partial: Partial<PersistedAppSettings>
  ) => Promise<{ ok: boolean; settings?: PersistedAppSettings }>;
  appendLog?: (entry: {
    category: string;
    message: string;
    level?: 'INFO' | 'WARN' | 'ERROR';
  }) => Promise<{ ok: boolean }>;
  getLogSummary?: () => Promise<{
    settingsPath?: string;
    eventsPath?: string;
    recentLines?: string[];
  }>;
}

const SETTINGS_LOG_KEY = 'duman_settings_log';
const EVENTS_LOG_KEY = 'duman_events_log';
const MAX_LOCAL_EVENT_LINES = 120;
const SETTINGS_RESTORED_EVENT = 'duman:settings-restored';

export function getDesktopAppBridge(): DesktopAppBridge | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as Window & { desktopApp?: DesktopAppBridge }).desktopApp;
}

function readLocalJson(): PersistedAppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_LOG_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as PersistedAppSettings)
      : {};
  } catch {
    return {};
  }
}

function readLegacyLocalSettings(): PersistedAppSettings {
  const out: PersistedAppSettings = {};
  try {
    const legacyTheme = localStorage.getItem('duman_theme');
    if (legacyTheme) out.themeId = legacyTheme;

    const legacyAudio =
      localStorage.getItem('duman_audio_settings') || localStorage.getItem('md_audio_settings');
    if (legacyAudio) {
      const parsed = JSON.parse(legacyAudio) as Partial<AudioSettings>;
      if (parsed && typeof parsed === 'object') {
        out.audioSettings = {
          outgoingVolume:
            typeof parsed.outgoingVolume === 'number'
              ? Math.max(0, Math.min(2, parsed.outgoingVolume))
              : 1,
          incomingVolume:
            typeof parsed.incomingVolume === 'number'
              ? Math.max(0, Math.min(2, parsed.incomingVolume))
              : 1,
          screenShareVolume:
            typeof parsed.screenShareVolume === 'number'
              ? Math.max(0, Math.min(1, parsed.screenShareVolume))
              : 0.45,
          duckScreenAudio: typeof parsed.duckScreenAudio === 'boolean' ? parsed.duckScreenAudio : true,
          inputDeviceId: typeof parsed.inputDeviceId === 'string' ? parsed.inputDeviceId : '',
          outputDeviceId: typeof parsed.outputDeviceId === 'string' ? parsed.outputDeviceId : '',
        };
      }
    }

    const legacyScale = localStorage.getItem('duman_voice_card_scale');
    if (legacyScale) {
      const n = Number(legacyScale);
      if (Number.isFinite(n)) out.voiceCardScale = Math.max(60, Math.min(170, Math.round(n)));
    }
  } catch {
    // Ignore storage access errors
  }
  return out;
}

function mirrorToLocalStorage(settings: PersistedAppSettings): void {
  try {
    localStorage.setItem(
      SETTINGS_LOG_KEY,
      JSON.stringify({
        ...settings,
        updatedAt: settings.updatedAt || new Date().toISOString(),
      })
    );
    if (typeof settings.themeId === 'string' && settings.themeId) {
      localStorage.setItem('duman_theme', settings.themeId);
    }
    if (settings.audioSettings) {
      localStorage.setItem('duman_audio_settings', JSON.stringify(settings.audioSettings));
    }
    if (typeof settings.voiceCardScale === 'number' && Number.isFinite(settings.voiceCardScale)) {
      localStorage.setItem('duman_voice_card_scale', String(settings.voiceCardScale));
    }
  } catch {
    // Ignore quota or private-browsing storage errors
  }
}

export async function loadPersistedSettings(): Promise<{
  settings: PersistedAppSettings;
  source: 'desktop-log' | 'local-storage';
  settingsPath: string;
}> {
  const localMerged: PersistedAppSettings = {
    ...readLegacyLocalSettings(),
    ...readLocalJson(),
  };

  const bridge = getDesktopAppBridge();
  if (bridge?.loadSettings) {
    try {
      const res = await bridge.loadSettings();
      const desktopSettings =
        res?.settings && typeof res.settings === 'object' ? res.settings : {};
      const merged: PersistedAppSettings = {
        ...localMerged,
        ...desktopSettings,
      };
      // If desktop file was missing values that exist in localStorage, backfill them into the file
      if (Object.keys(desktopSettings).length === 0 && Object.keys(localMerged).length > 0) {
        void bridge.saveSettings?.(localMerged).catch(() => undefined);
      }
      mirrorToLocalStorage(merged);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(SETTINGS_RESTORED_EVENT, { detail: merged }));
      }
      return {
        settings: merged,
        source: 'desktop-log',
        settingsPath: res?.settingsPath || '',
      };
    } catch {
      // Fall back to localStorage below
    }
  }

  return {
    settings: localMerged,
    source: 'local-storage',
    settingsPath: '',
  };
}

export function savePersistedSettings(partial: Partial<PersistedAppSettings>): void {
  const current = { ...readLegacyLocalSettings(), ...readLocalJson() };
  const next: PersistedAppSettings = {
    ...current,
    ...partial,
    updatedAt: new Date().toISOString(),
  };
  mirrorToLocalStorage(next);

  const bridge = getDesktopAppBridge();
  if (bridge?.saveSettings) {
    void bridge.saveSettings(partial).catch(() => undefined);
  }
}

export async function savePersistedSettingsAsync(
  partial: Partial<PersistedAppSettings>
): Promise<void> {
  const current = { ...readLegacyLocalSettings(), ...readLocalJson() };
  const next: PersistedAppSettings = {
    ...current,
    ...partial,
    updatedAt: new Date().toISOString(),
  };
  mirrorToLocalStorage(next);

  const bridge = getDesktopAppBridge();
  if (bridge?.saveSettings) {
    try {
      await bridge.saveSettings(partial);
    } catch {
      // Non-fatal
    }
  }
}

export function appendAppLog(
  category: string,
  message: string,
  level: 'INFO' | 'WARN' | 'ERROR' = 'INFO'
): void {
  const safeCat = String(category || 'app').replace(/[\r\n\t]+/g, ' ').slice(0, 40);
  const safeMsg = String(message || '').replace(/[\r\n]+/g, ' ').slice(0, 400);
  const line = `[${new Date().toISOString()}] [${level}] [${safeCat}] ${safeMsg}`;

  try {
    const raw = localStorage.getItem(EVENTS_LOG_KEY);
    const lines = raw ? raw.split('\n').filter(Boolean) : [];
    lines.push(line);
    const kept = lines.slice(Math.max(0, lines.length - MAX_LOCAL_EVENT_LINES));
    localStorage.setItem(EVENTS_LOG_KEY, kept.join('\n'));
  } catch {
    // Ignore storage errors
  }

  const bridge = getDesktopAppBridge();
  if (bridge?.appendLog) {
    void bridge.appendLog({ category: safeCat, message: safeMsg, level }).catch(() => undefined);
  }
}

export async function getCombinedLogSummary(): Promise<LogSummary> {
  const bridge = getDesktopAppBridge();
  if (bridge?.getLogSummary) {
    try {
      const res = await bridge.getLogSummary();
      return {
        source: 'desktop-log',
        settingsPath: res?.settingsPath || '',
        eventsPath: res?.eventsPath || '',
        recentLines: Array.isArray(res?.recentLines) ? res.recentLines : [],
      };
    } catch {
      // Fall back to localStorage summary
    }
  }

  let recentLines: string[] = [];
  try {
    const raw = localStorage.getItem(EVENTS_LOG_KEY);
    recentLines = raw ? raw.split('\n').filter(Boolean).slice(-60) : [];
  } catch {
    recentLines = [];
  }

  return {
    source: 'local-storage',
    settingsPath: '',
    eventsPath: '',
    recentLines,
  };
}

export async function downloadLogFile(): Promise<void> {
  const summary = await getCombinedLogSummary();
  const settings = { ...readLegacyLocalSettings(), ...readLocalJson() };
  const parts: string[] = [
    '=== Duman Ayarlar Özeti ===',
    JSON.stringify(settings, null, 2),
    '',
    '=== Son Olay Kayıtları ===',
    ...(summary.recentLines.length > 0 ? summary.recentLines : ['(Henüz kayıt yok)']),
    '',
  ];
  const blob = new Blob([parts.join('\n')], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'duman-kayitlari.log';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export { SETTINGS_RESTORED_EVENT };
