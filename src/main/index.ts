import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { app, BrowserWindow, Menu, session, shell, type IpcMainInvokeEvent } from 'electron';
import { IPC_EVENT_PREFIX, type IpcEventName, type IpcEvents } from '@shared/ipc';
import { registerIpc } from './ipc/handlers';
import { electronCipher } from './security/vault';
import { createServices, type Services } from './services';

const isDev = !app.isPackaged && !!process.env.ELECTRON_RENDERER_URL;
const RENDERER_URL = process.env.ELECTRON_RENDERER_URL ?? null;
const rendererFile = join(__dirname, '../renderer/index.html');

// Isolated data directory for automated tests and portable use.
if (process.env.SEANCE_USER_DATA) app.setPath('userData', process.env.SEANCE_USER_DATA);
// One instance owns the database.
if (!app.requestSingleInstanceLock()) app.quit();
app.setAppUserModelId('app.seance.desktop');

let mainWindow: BrowserWindow | null = null;
let services: Services | null = null;

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'", // Monaco, KaTeX and Mermaid inject styles
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "media-src 'self'", // bundled Haunting footage only; nothing remote

  "worker-src 'self' blob:",
  "connect-src 'self'" + (isDev ? ' ws://localhost:* http://localhost:*' : ''),
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

function emit<K extends IpcEventName>(event: K, payload: IpcEvents[K]): void {
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send(`${IPC_EVENT_PREFIX}${event}`, payload);
}

function isTrustedSender(e: IpcMainInvokeEvent): boolean {
  const url = e.senderFrame?.url ?? '';
  if (RENDERER_URL && isDev && url.startsWith(RENDERER_URL)) return true;
  return url.startsWith(pathToFileURL(rendererFile).href.replace(/index\.html$/, ''));
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1024, minHeight: 640, show: false, backgroundColor: '#030205', title: 'SÉANCE',
    autoHideMenuBar: true, frame: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.cjs'),
      contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true, spellcheck: false,
      allowRunningInsecureContent: false, experimentalFeatures: false, navigateOnDragDrop: false,
    },
  });
  mainWindow.once('ready-to-show', () => mainWindow?.show());
  // No navigation away from the app and no new windows; external https links open in the system browser.
  mainWindow.webContents.on('will-navigate', (e, url) => {
    if (!(RENDERER_URL && url.startsWith(RENDERER_URL)) && !url.startsWith('file://')) e.preventDefault();
  });
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-attach-webview', (e) => e.preventDefault());
  if (RENDERER_URL && isDev) void mainWindow.loadURL(RENDERER_URL);
  else void mainWindow.loadFile(rendererFile);
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  ses.setPermissionCheckHandler(() => false);
  ses.webRequest.onHeadersReceived((details, cb) => {
    cb({ responseHeaders: { ...details.responseHeaders, 'Content-Security-Policy': [CSP], 'X-Content-Type-Options': ['nosniff'] } });
  });
  // The renderer never talks to the network directly: every model/runtime call goes through the main process.
  ses.webRequest.onBeforeRequest((details, cb) => {
    const u = details.url;
    const allowed = u.startsWith('file://') || u.startsWith('data:') || u.startsWith('blob:') || u.startsWith('devtools://') || (RENDERER_URL && isDev && (u.startsWith(RENDERER_URL) || u.startsWith('ws://localhost')));
    cb({ cancel: !allowed });
  });

  services = createServices(app.getPath('userData'), electronCipher(), emit);
  const demo = [join(process.resourcesPath ?? '', 'examples'), join(__dirname, '../../examples')].find((p) => existsSync(p)) ?? null;
  registerIpc(services, emit, isTrustedSender, demo);
  createWindow();
});

app.on('second-instance', () => {
  if (mainWindow) { if (mainWindow.isMinimized()) mainWindow.restore(); mainWindow.focus(); }
});
app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => { void services?.dispose(); services = null; });
app.on('web-contents-created', (_e, contents) => {
  contents.on('will-attach-webview', (ev) => ev.preventDefault());
});
