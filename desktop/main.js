const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  desktopCapturer,
  ipcMain,
  nativeImage,
  Notification,
  session,
  shell,
} = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const https = require('https');
const path = require('path');

const DEFAULT_SERVER_URL = 'https://mini-discord-byvz.onrender.com';

function validateServerUrl(raw) {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === 'https:') return parsed.toString();
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function resolveServerUrl() {
  const fromEnv = validateServerUrl(process.env.DUMAN_URL || process.env.MINI_DISCORD_URL);
  if (fromEnv) return fromEnv;

  try {
    const cfgPath = path.join(__dirname, 'build-config.json');
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    const fromCfg = validateServerUrl(cfg && cfg.serverUrl);
    if (fromCfg) return fromCfg;
  } catch {
    // Fallback to default below
  }

  return DEFAULT_SERVER_URL;
}

function isSameOrigin(targetUrl, baseOrigin) {
  try {
    const u = new URL(targetUrl);
    return u.origin === baseOrigin;
  } catch {
    return false;
  }
}

function isAllowedExternalUrl(targetUrl) {
  try {
    const u = new URL(targetUrl);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

const SERVER_URL = resolveServerUrl();
const SERVER_ORIGIN = new URL(SERVER_URL).origin;
const ICON_PNG_PATH = path.join(__dirname, 'icon.png');
const ICON_ICO_PATH = path.join(__dirname, 'icon.ico');
const ICON_PATH =
  process.platform === 'win32' && fs.existsSync(ICON_ICO_PATH) ? ICON_ICO_PATH : ICON_PNG_PATH;
const MAIN_PRELOAD = path.join(__dirname, 'main-preload.js');
const PICKER_HTML = path.join(__dirname, 'picker.html');
const PICKER_PRELOAD = path.join(__dirname, 'picker-preload.js');

let mainWindow = null;
let tray = null;
let isQuitting = false;
let activePickerWindow = null;
let updateDownloadInProgress = false;

const MAX_EVENT_LOG_BYTES = 256 * 1024;
const ALLOWED_SETTINGS_KEYS = new Set([
  'themeId',
  'audioSettings',
  'voiceCardScale',
  'showMembers',
  'lastServerId',
  'lastChannelId',
  'lastViewMode',
  'pendingVoice',
]);

function getStatePaths() {
  const dir = path.join(app.getPath('userData'), 'logs');
  return {
    dir,
    settingsFile: path.join(dir, 'duman-settings.log'),
    backupFile: path.join(dir, 'duman-settings.backup.log'),
    eventsFile: path.join(dir, 'duman-events.log'),
  };
}

function ensureLogDir() {
  const { dir } = getStatePaths();
  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch {
    // Ignore mkdir race errors
  }
}

function appendEventLog(category, message, level = 'INFO') {
  try {
    ensureLogDir();
    const { eventsFile } = getStatePaths();
    const safeLevel = ['INFO', 'WARN', 'ERROR'].includes(String(level).toUpperCase())
      ? String(level).toUpperCase()
      : 'INFO';
    const safeCat = String(category || 'app').replace(/[\r\n\t]+/g, ' ').slice(0, 40);
    const safeMsg = String(message || '').replace(/[\r\n]+/g, ' ').slice(0, 400);
    const line = `[${new Date().toISOString()}] [v${app.getVersion()}] [${safeLevel}] [${safeCat}] ${safeMsg}\n`;
    fs.appendFileSync(eventsFile, line, 'utf8');

    // Trim oldest entries when file grows past MAX_EVENT_LOG_BYTES
    const stat = fs.statSync(eventsFile);
    if (stat.size > MAX_EVENT_LOG_BYTES) {
      const content = fs.readFileSync(eventsFile, 'utf8');
      const lines = content.split('\n').filter(Boolean);
      const kept = lines.slice(Math.max(0, lines.length - 300)).join('\n') + '\n';
      fs.writeFileSync(eventsFile, kept, 'utf8');
    }
  } catch {
    // Never crash app on log write failures
  }
}

function readJsonFileSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function readPersistedSettings() {
  ensureLogDir();
  const { settingsFile, backupFile } = getStatePaths();
  const primary = readJsonFileSafe(settingsFile);
  if (primary) return primary;
  const backup = readJsonFileSafe(backupFile);
  if (backup) {
    try {
      fs.writeFileSync(settingsFile, JSON.stringify(backup, null, 2), 'utf8');
      appendEventLog('settings', 'Bozulan ayar dosyası yedekten geri yüklendi.', 'WARN');
    } catch {
      // Keep returning backup even if restore write fails
    }
    return backup;
  }
  return {};
}

function sanitizePartialSettings(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {};
  const out = {};
  for (const key of Object.keys(input)) {
    if (!ALLOWED_SETTINGS_KEYS.has(key)) continue;
    const val = input[key];
    if (key === 'themeId' && typeof val === 'string') {
      out.themeId = val.slice(0, 40);
    } else if (key === 'voiceCardScale' && typeof val === 'number' && Number.isFinite(val)) {
      out.voiceCardScale = Math.max(60, Math.min(170, Math.round(val)));
    } else if (key === 'showMembers' && typeof val === 'boolean') {
      out.showMembers = val;
    } else if (key === 'lastServerId' && (typeof val === 'string' || val === null)) {
      out.lastServerId = val ? val.slice(0, 120) : null;
    } else if (key === 'lastChannelId' && (typeof val === 'string' || val === null)) {
      out.lastChannelId = val ? val.slice(0, 120) : null;
    } else if (key === 'lastViewMode' && (val === 'server' || val === 'dm')) {
      out.lastViewMode = val;
    } else if (key === 'audioSettings' && val && typeof val === 'object') {
      out.audioSettings = {
        outgoingVolume:
          typeof val.outgoingVolume === 'number' ? Math.max(0, Math.min(2, val.outgoingVolume)) : 1,
        incomingVolume:
          typeof val.incomingVolume === 'number' ? Math.max(0, Math.min(2, val.incomingVolume)) : 1,
        screenShareVolume:
          typeof val.screenShareVolume === 'number' ? Math.max(0, Math.min(1, val.screenShareVolume)) : 0.45,
        duckScreenAudio: typeof val.duckScreenAudio === 'boolean' ? val.duckScreenAudio : true,
        inputDeviceId: typeof val.inputDeviceId === 'string' ? val.inputDeviceId.slice(0, 160) : '',
        outputDeviceId: typeof val.outputDeviceId === 'string' ? val.outputDeviceId.slice(0, 160) : '',
      };
    } else if (key === 'pendingVoice') {
      if (val === null) {
        out.pendingVoice = null;
      } else if (val && typeof val === 'object' && typeof val.channelId === 'string') {
        out.pendingVoice = {
          channelId: val.channelId.slice(0, 120),
          serverId: typeof val.serverId === 'string' ? val.serverId.slice(0, 120) : null,
          muted: Boolean(val.muted),
          deafened: Boolean(val.deafened),
          savedAt: typeof val.savedAt === 'number' && Number.isFinite(val.savedAt) ? val.savedAt : Date.now(),
        };
      }
    }
  }
  return out;
}

function writePersistedSettings(nextFull) {
  ensureLogDir();
  const { settingsFile, backupFile } = getStatePaths();
  const tmpFile = `${settingsFile}.tmp`;
  const payload = JSON.stringify(
    {
      ...nextFull,
      lastKnownVersion: app.getVersion(),
      updatedAt: new Date().toISOString(),
    },
    null,
    2
  );
  fs.writeFileSync(tmpFile, payload, 'utf8');
  if (fs.existsSync(settingsFile)) {
    try {
      fs.copyFileSync(settingsFile, backupFile);
    } catch {
      // Non-fatal backup copy error
    }
  }
  fs.renameSync(tmpFile, settingsFile);
}

function mergePersistedSettings(partial) {
  const current = readPersistedSettings();
  const clean = sanitizePartialSettings(partial);
  const next = { ...current, ...clean };
  writePersistedSettings(next);
  return next;
}

function normalizeVersion(raw) {
  if (!raw || typeof raw !== 'string') return '0.0.0';
  return raw.trim().replace(/^(desktop-)?v/i, '').split('-')[0] || '0.0.0';
}

function isNewerVersion(latest, current) {
  const a = normalizeVersion(latest).split('.').map((n) => parseInt(n, 10) || 0);
  const b = normalizeVersion(current).split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(a.length, b.length, 3);
  for (let i = 0; i < len; i += 1) {
    const x = a[i] || 0;
    const y = b[i] || 0;
    if (x > y) return true;
    if (x < y) return false;
  }
  return false;
}

function fetchJson(urlStr, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(urlStr);
    } catch (err) {
      reject(err);
      return;
    }
    const client = parsed.protocol === 'https:' ? https : http;
    const req = client.get(
      parsed,
      { timeout: timeoutMs, headers: { 'User-Agent': 'Duman-Desktop' } },
      (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        const nextUrl = validateServerUrl(new URL(res.headers.location, parsed).toString());
        if (!nextUrl) {
          reject(new Error('Güvenli olmayan yönlendirme adresi.'));
          return;
        }
        resolve(fetchJson(nextUrl, timeoutMs));
        return;
      }
      if (res.statusCode < 200 || res.statusCode >= 300) {
        res.resume();
        reject(new Error(`Sunucu yanıtı: HTTP ${res.statusCode}`));
        return;
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
        } catch (err) {
          reject(err);
        }
      });
    });
    req.on('timeout', () => req.destroy(new Error('Bağlantı zaman aşımına uğradı.')));
    req.on('error', reject);
  });
}

function downloadFileWithProgress(urlStr, destPath, onProgress, redirectCount = 0) {
  return new Promise((resolve, reject) => {
    if (redirectCount > 5) {
      reject(new Error('Çok fazla yönlendirme.'));
      return;
    }
    let parsed;
    try {
      parsed = new URL(urlStr);
    } catch (err) {
      reject(err);
      return;
    }
    const isLocalHttp =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    if (parsed.protocol !== 'https:' && !isLocalHttp) {
      reject(new Error('Yalnızca güvenli HTTPS bağlantılarından indirmeye izin verilir.'));
      return;
    }

    const client = parsed.protocol === 'https:' ? https : http;
    const req = client.get(
      parsed,
      { timeout: 60000, headers: { 'User-Agent': 'Duman-Desktop' } },
      (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        const nextUrl = new URL(res.headers.location, parsed).toString();
        resolve(downloadFileWithProgress(nextUrl, destPath, onProgress, redirectCount + 1));
        return;
      }
      if (res.statusCode < 200 || res.statusCode >= 300) {
        res.resume();
        reject(new Error(`İndirme başarısız (HTTP ${res.statusCode}).`));
        return;
      }

      const totalBytes = parseInt(res.headers['content-length'] || '0', 10) || 0;
      let downloadedBytes = 0;
      let lastReport = 0;
      const fileStream = fs.createWriteStream(destPath);

      res.on('data', (chunk) => {
        downloadedBytes += chunk.length;
        const now = Date.now();
        if (now - lastReport > 120 || (totalBytes > 0 && downloadedBytes >= totalBytes)) {
          lastReport = now;
          const percent = totalBytes > 0 ? Math.min(100, Math.round((downloadedBytes / totalBytes) * 100)) : 0;
          onProgress({ phase: 'downloading', percent, downloadedBytes, totalBytes });
        }
      });

      res.pipe(fileStream);

      fileStream.on('finish', () => {
        fileStream.close(() => resolve({ downloadedBytes, totalBytes }));
      });
      fileStream.on('error', (err) => {
        fs.unlink(destPath, () => {});
        reject(err);
      });
      res.on('error', (err) => {
        fileStream.destroy();
        fs.unlink(destPath, () => {});
        reject(err);
      });
    });

    req.on('timeout', () => req.destroy(new Error('İndirme zaman aşımına uğradı.')));
    req.on('error', reject);
  });
}

function isValidWindowsExecutable(filePath) {
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile() || stat.size < 100 * 1024) return false;
    const fd = fs.openSync(filePath, 'r');
    const header = Buffer.alloc(2);
    try {
      fs.readSync(fd, header, 0, 2, 0);
    } finally {
      fs.closeSync(fd);
    }
    return header[0] === 0x4d && header[1] === 0x5a;
  } catch {
    return false;
  }
}

const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) {
  app.quit();
  process.exit(0);
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (!mainWindow.isVisible()) mainWindow.show();
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

function createTray() {
  if (tray) return;
  const rawIcon = nativeImage.createFromPath(ICON_PNG_PATH);
  const icon =
    process.platform === 'win32'
      ? rawIcon.resize({ width: 16, height: 16, quality: 'best' })
      : rawIcon;
  tray = new Tray(icon.isEmpty() ? ICON_PATH : icon);
  tray.setToolTip('Duman');

  const contextMenu = Menu.buildFromTemplate([
    {
      label: "Duman'ı Aç",
      click: () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.focus();
        }
      },
    },
    { type: 'separator' },
    {
      label: 'Cikis Yap',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(contextMenu);
  tray.on('click', () => {
    if (!mainWindow) return;
    if (mainWindow.isVisible()) {
      mainWindow.focus();
    } else {
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

function openDisplayPicker(audioRequested) {
  return new Promise(async (resolve) => {
    if (activePickerWindow && !activePickerWindow.isDestroyed()) {
      activePickerWindow.close();
      activePickerWindow = null;
    }

    let rawSources = [];
    try {
      rawSources = await desktopCapturer.getSources({
        types: ['screen', 'window'],
        thumbnailSize: { width: 420, height: 240 },
        fetchWindowIcons: true,
      });
    } catch {
      resolve(null);
      return;
    }

    if (!rawSources.length) {
      resolve(null);
      return;
    }

    const serializedSources = rawSources.map((src) => ({
      id: src.id,
      name: src.name || (src.id.startsWith('screen:') ? 'Ekran' : 'Pencere'),
      thumbnailDataUrl: src.thumbnail.toDataURL(),
      appIconDataUrl:
        src.appIcon && !src.appIcon.isEmpty() ? src.appIcon.toDataURL() : null,
    }));

    const picker = new BrowserWindow({
      width: 640,
      height: 460,
      minWidth: 420,
      minHeight: 340,
      parent: mainWindow || undefined,
      modal: Boolean(mainWindow),
      title: 'Ekran veya Uygulama Seç',
      backgroundColor: '#2D3341',
      autoHideMenuBar: true,
      resizable: true,
      webPreferences: {
        preload: PICKER_PRELOAD,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false,
      },
    });
    activePickerWindow = picker;
    picker.setMenu(null);

    let settled = false;
    const cleanup = () => {
      ipcMain.removeHandler('picker:get-sources');
      ipcMain.removeListener('picker:select', onSelect);
      ipcMain.removeListener('picker:cancel', onCancel);
      if (activePickerWindow === picker) activePickerWindow = null;
    };

    const finish = (result) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (!picker.isDestroyed()) picker.close();
      resolve(result);
    };

    const onSelect = (event, payload) => {
      if (event.sender !== picker.webContents) return;
      if (!payload || typeof payload.id !== 'string') {
        finish(null);
        return;
      }
      const chosen = rawSources.find((s) => s.id === payload.id);
      if (!chosen) {
        finish(null);
        return;
      }
      finish({
        source: chosen,
        includeAudio: Boolean(payload.includeAudio),
      });
    };

    const onCancel = (event) => {
      if (event.sender !== picker.webContents) return;
      finish(null);
    };

    ipcMain.handle('picker:get-sources', (event) => {
      if (event.sender !== picker.webContents) return { sources: [], audioRequested: false };
      return {
        sources: serializedSources,
        audioRequested: Boolean(audioRequested),
      };
    });
    ipcMain.on('picker:select', onSelect);
    ipcMain.on('picker:cancel', onCancel);

    picker.on('closed', () => {
      if (!settled) {
        settled = true;
        cleanup();
        resolve(null);
      }
    });

    picker.loadFile(PICKER_HTML).catch(() => finish(null));
  });
}

function setupPermissions() {
  const ses = session.defaultSession;
  const allowedPermissions = new Set([
    'media',
    'audioCapture',
    'display-capture',
    'notifications',
    'clipboard-read',
    'clipboard-sanitized-write',
    'fullscreen',
  ]);

  ses.setPermissionCheckHandler((_webContents, permission, requestingOrigin) => {
    if (!allowedPermissions.has(permission)) return false;
    return requestingOrigin === '' || isSameOrigin(requestingOrigin, SERVER_ORIGIN);
  });

  ses.setPermissionRequestHandler((webContents, permission, callback) => {
    const currentUrl = webContents.getURL();
    if (allowedPermissions.has(permission) && isSameOrigin(currentUrl, SERVER_ORIGIN)) {
      callback(true);
      return;
    }
    callback(false);
  });

  if (typeof ses.setDisplayMediaRequestHandler === 'function') {
    ses.setDisplayMediaRequestHandler(async (request, callback) => {
      try {
        if (!isSameOrigin(request.securityOrigin || SERVER_ORIGIN, SERVER_ORIGIN)) {
          callback({});
          return;
        }
        const selection = await openDisplayPicker(Boolean(request.audioRequested));
        if (!selection || !selection.source) {
          callback({});
          return;
        }
        if (selection.includeAudio) {
          callback({
            video: selection.source,
            audio: 'loopback',
          });
        } else {
          callback({
            video: selection.source,
          });
        }
      } catch {
        callback({});
      }
    });
  }
}

function createWindow() {
  Menu.setApplicationMenu(null);

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 380,
    minHeight: 560,
    title: 'Duman',
    icon: ICON_PATH,
    backgroundColor: '#343B4A',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: MAIN_PRELOAD,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false,
    },
  });

  ipcMain.removeAllListeners('call:notify');
  ipcMain.removeAllListeners('message:notify');
  ipcMain.removeAllListeners('app:focus');
  ipcMain.removeAllListeners('app:reload');
  ipcMain.removeHandler('update:get-version');
  ipcMain.removeHandler('update:check');
  ipcMain.removeHandler('update:install');
  ipcMain.removeHandler('state:load-settings');
  ipcMain.removeHandler('state:save-settings');
  ipcMain.removeHandler('state:append-log');
  ipcMain.removeHandler('state:get-log-summary');

  ipcMain.handle('state:load-settings', (event) => {
    if (!mainWindow || event.sender !== mainWindow.webContents) {
      return { settings: {}, settingsPath: '', eventsPath: '' };
    }
    const { settingsFile, eventsFile } = getStatePaths();
    return {
      settings: readPersistedSettings(),
      settingsPath: settingsFile,
      eventsPath: eventsFile,
    };
  });

  ipcMain.handle('state:save-settings', (event, partial) => {
    if (!mainWindow || event.sender !== mainWindow.webContents) {
      return { ok: false };
    }
    try {
      const next = mergePersistedSettings(partial);
      if (partial && typeof partial === 'object') {
        const changed = Object.keys(sanitizePartialSettings(partial));
        if (changed.includes('themeId')) {
          appendEventLog('settings', `Tema güncellendi: ${next.themeId}`);
        } else if (changed.includes('voiceCardScale')) {
          appendEventLog('settings', `Ses kutusu boyutu güncellendi: %${next.voiceCardScale}`);
        } else if (changed.includes('pendingVoice')) {
          appendEventLog(
            'voice',
            next.pendingVoice
              ? `Güncelleme için sesli lobi kaydedildi: ${next.pendingVoice.channelId}`
              : 'Bekleyen sesli lobi kaydı temizlendi.'
          );
        }
      }
      return { ok: true, settings: next };
    } catch (err) {
      appendEventLog('settings', `Ayar kaydedilemedi: ${err?.message || err}`, 'ERROR');
      return { ok: false };
    }
  });

  ipcMain.handle('state:append-log', (event, entry) => {
    if (!mainWindow || event.sender !== mainWindow.webContents) return { ok: false };
    if (entry && typeof entry === 'object') {
      appendEventLog(entry.category, entry.message, entry.level);
    }
    return { ok: true };
  });

  ipcMain.handle('state:get-log-summary', (event) => {
    if (!mainWindow || event.sender !== mainWindow.webContents) {
      return { settingsPath: '', eventsPath: '', recentLines: [] };
    }
    const { settingsFile, eventsFile } = getStatePaths();
    let recentLines = [];
    try {
      if (fs.existsSync(eventsFile)) {
        const content = fs.readFileSync(eventsFile, 'utf8');
        recentLines = content.split('\n').filter(Boolean).slice(-60);
      }
    } catch {
      recentLines = [];
    }
    return { settingsPath: settingsFile, eventsPath: eventsFile, recentLines };
  });

  ipcMain.handle('update:get-version', (event) => {
    if (!mainWindow || event.sender !== mainWindow.webContents) return '0.0.0';
    return app.getVersion();
  });

  ipcMain.handle('update:check', async (event) => {
    if (!mainWindow || event.sender !== mainWindow.webContents) {
      return { error: 'Yetkisiz istek.' };
    }
    const currentVersion = app.getVersion();
    try {
      const data = await fetchJson(`${SERVER_ORIGIN}/api/desktop/latest-version?refresh=1`);
      const latestVersion =
        data && typeof data.version === 'string' ? normalizeVersion(data.version) : currentVersion;
      return {
        currentVersion,
        latestVersion,
        updateAvailable: isNewerVersion(latestVersion, currentVersion),
        downloadAvailable: Boolean(data && data.downloadAvailable),
        notes: data && typeof data.notes === 'string' ? data.notes : '',
        source: data && typeof data.source === 'string' ? data.source : '',
      };
    } catch (err) {
      return {
        currentVersion,
        latestVersion: currentVersion,
        updateAvailable: false,
        downloadAvailable: false,
        notes: '',
        error: err && err.message ? err.message : 'Güncelleme kontrol edilemedi.',
      };
    }
  });

  ipcMain.handle('update:install', async (event, resumeState) => {
    if (!mainWindow || event.sender !== mainWindow.webContents) {
      return { ok: false, error: 'Yetkisiz istek.' };
    }
    if (updateDownloadInProgress) {
      return { ok: false, error: 'Güncelleme zaten indiriliyor.' };
    }
    updateDownloadInProgress = true;
    const tempDir = app.getPath('temp');
    const destPath = path.join(tempDir, 'Duman-Setup-update.exe');
    const emitProgress = (payload) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('update:progress', payload);
      }
    };

    try {
      // Snapshot current settings & active voice lobby before installing update
      const pendingVoice =
        resumeState && typeof resumeState === 'object' && typeof resumeState.channelId === 'string'
          ? {
              channelId: resumeState.channelId.slice(0, 120),
              serverId:
                typeof resumeState.serverId === 'string' ? resumeState.serverId.slice(0, 120) : null,
              muted: Boolean(resumeState.muted),
              deafened: Boolean(resumeState.deafened),
              savedAt: Date.now(),
            }
          : null;
      const before = readPersistedSettings();
      writePersistedSettings({
        ...before,
        lastUpdatedFromVersion: app.getVersion(),
        pendingVoice,
      });
      appendEventLog(
        'update',
        `Güncelleme başlatıldı (mevcut: v${app.getVersion()}${pendingVoice ? `, aktif lobi: ${pendingVoice.channelId}` : ''}).`
      );

      emitProgress({ phase: 'downloading', percent: 0, downloadedBytes: 0, totalBytes: 0 });
      await downloadFileWithProgress(
        `${SERVER_ORIGIN}/api/download-desktop`,
        destPath,
        emitProgress
      );

      if (!isValidWindowsExecutable(destPath)) {
        fs.unlink(destPath, () => {});
        appendEventLog('update', 'İndirilen kurulum dosyası doğrulanamadı.', 'ERROR');
        emitProgress({ phase: 'error', percent: 0, message: 'İndirilen kurulum dosyası doğrulanamadı.' });
        return { ok: false, error: 'İndirilen kurulum dosyası doğrulanamadı.' };
      }

      emitProgress({ phase: 'installing', percent: 100 });
      appendEventLog('update', 'Yeni sürüm indirildi, sessiz kurulum ve yeniden başlatma tetikleniyor.');

      if (process.platform === 'win32') {
        const scriptPath = path.join(tempDir, 'duman-updater.cmd');
        const currentExePath = app.getPath('exe');
        // Pass file paths via environment variables to avoid shell escaping/injection risks
        const scriptLines = [
          '@echo off',
          'ping -n 4 127.0.0.1 >nul',
          'start /wait "" "%DUMAN_INSTALLER%" /S',
          'del /f /q "%DUMAN_INSTALLER%" >nul 2>&1',
          'if exist "%DUMAN_EXE%" start "" "%DUMAN_EXE%"',
          'del /f /q "%DUMAN_SCRIPT%" >nul 2>&1',
        ].join('\r\n');
        fs.writeFileSync(scriptPath, scriptLines, 'utf8');

        const child = spawn(process.env.COMSPEC || 'cmd.exe', ['/d', '/c', scriptPath], {
          detached: true,
          stdio: 'ignore',
          windowsHide: true,
          env: {
            ...process.env,
            DUMAN_INSTALLER: destPath,
            DUMAN_EXE: currentExePath,
            DUMAN_SCRIPT: scriptPath,
          },
        });
        child.unref();
      } else {
        const child = spawn(destPath, ['/S'], {
          detached: true,
          stdio: 'ignore',
        });
        child.unref();
      }

      setTimeout(() => {
        isQuitting = true;
        app.quit();
      }, 450);
      return { ok: true };
    } catch (err) {
      const msg = err && err.message ? err.message : 'Güncelleme indirilemedi.';
      emitProgress({ phase: 'error', percent: 0, message: msg });
      return { ok: false, error: msg };
    } finally {
      updateDownloadInProgress = false;
    }
  });

  ipcMain.on('app:focus', (event) => {
    if (!mainWindow || event.sender !== mainWindow.webContents) return;
    if (!mainWindow.isVisible()) mainWindow.show();
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  ipcMain.on('app:reload', (event) => {
    if (!mainWindow || event.sender !== mainWindow.webContents) return;
    mainWindow.webContents.reloadIgnoringCache();
  });

  ipcMain.on('call:notify', (event, payload) => {
    if (!mainWindow || event.sender !== mainWindow.webContents) return;
    const title =
      payload && typeof payload.title === 'string'
        ? payload.title.slice(0, 80)
        : 'Gelen arama';
    const body =
      payload && typeof payload.body === 'string'
        ? payload.body.slice(0, 160)
        : 'Duman üzerinden sesli arama';

    if (!mainWindow.isVisible()) mainWindow.show();
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.flashFrame(true);
    mainWindow.once('focus', () => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.flashFrame(false);
    });

    if (Notification.isSupported()) {
      const n = new Notification({
        title,
        body,
        icon: ICON_PATH,
        urgency: 'critical',
      });
      n.on('click', () => {
        if (!mainWindow || mainWindow.isDestroyed()) return;
        if (!mainWindow.isVisible()) mainWindow.show();
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.focus();
      });
      n.show();
    }
  });

  ipcMain.on('message:notify', (event, payload) => {
    if (!mainWindow || event.sender !== mainWindow.webContents) return;
    const title =
      payload && typeof payload.title === 'string'
        ? payload.title.slice(0, 80)
        : 'Yeni mesaj';
    const body =
      payload && typeof payload.body === 'string'
        ? payload.body.slice(0, 180)
        : '';
    const channelId = payload && typeof payload.channelId === 'string' ? payload.channelId : '';
    const isDm = Boolean(payload && payload.isDm);

    if (!mainWindow.isFocused()) {
      mainWindow.flashFrame(true);
      mainWindow.once('focus', () => {
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.flashFrame(false);
      });
    }

    if (Notification.isSupported()) {
      const n = new Notification({
        title,
        body,
        icon: ICON_PATH,
      });
      n.on('click', () => {
        if (!mainWindow || mainWindow.isDestroyed()) return;
        if (!mainWindow.isVisible()) mainWindow.show();
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.focus();
        if (channelId) {
          mainWindow.webContents.send('message:focus', { channelId, isDm });
        }
      });
      n.show();
    }
  });

  mainWindow.once('ready-to-show', () => {
    if (mainWindow) mainWindow.show();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isSameOrigin(url, SERVER_ORIGIN)) {
      return { action: 'allow' };
    }
    if (isAllowedExternalUrl(url)) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!isSameOrigin(url, SERVER_ORIGIN)) {
      event.preventDefault();
      if (isAllowedExternalUrl(url)) {
        shell.openExternal(url).catch(() => {});
      }
    }
  });

  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.loadURL(SERVER_URL).catch(() => {
    // Keep window alive for offline retry
  });
}

app.whenReady().then(() => {
  app.setAppUserModelId('com.duman.desktop');
  try {
    const existing = readPersistedSettings();
    const curVer = app.getVersion();
    if (existing.lastKnownVersion && existing.lastKnownVersion !== curVer) {
      appendEventLog(
        'update',
        `Sürüm güncellendi: v${existing.lastKnownVersion} -> v${curVer}. Kaydedilen ayarlar korundu.`
      );
    } else {
      appendEventLog('app', `Duman başlatıldı (v${curVer}).`);
    }
    writePersistedSettings(existing);
  } catch {
    // Non-fatal startup log
  }
  setupPermissions();
  createTray();
  createWindow();

  app.on('activate', () => {
    if (!mainWindow) {
      createWindow();
    } else {
      mainWindow.show();
      mainWindow.focus();
    }
  });
});

app.on('before-quit', () => {
  isQuitting = true;
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && isQuitting) {
    app.quit();
  }
});
