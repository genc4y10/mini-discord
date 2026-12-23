const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  desktopCapturer,
  nativeImage,
  session,
  shell,
} = require('electron');
const fs = require('fs');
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
  const fromEnv = validateServerUrl(process.env.MINI_DISCORD_URL);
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
const ICON_PATH = path.join(__dirname, 'icon.png');

let mainWindow = null;
let tray = null;
let isQuitting = false;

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
  const icon = nativeImage.createFromPath(ICON_PATH);
  tray = new Tray(icon);
  tray.setToolTip('Mini Discord');

  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Mini Discord\'u Ac',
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
    ses.setDisplayMediaRequestHandler(
      async (request, callback) => {
        try {
          if (!isSameOrigin(request.securityOrigin || SERVER_ORIGIN, SERVER_ORIGIN)) {
            callback({});
            return;
          }
          const sources = await desktopCapturer.getSources({
            types: ['screen', 'window'],
          });
          if (!sources.length) {
            callback({});
            return;
          }
          callback({
            video: sources[0],
            audio: 'loopback',
          });
        } catch {
          callback({});
        }
      },
      { useSystemPicker: true }
    );
  }
}

function createWindow() {
  Menu.setApplicationMenu(null);

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 380,
    minHeight: 560,
    title: 'Mini Discord',
    icon: ICON_PATH,
    backgroundColor: '#111318',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false,
    },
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
  app.setAppUserModelId('com.minidiscord.desktop');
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
