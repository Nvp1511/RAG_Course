const { app, BrowserWindow, protocol, net, session } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }]);
if (process.env.RAG_COURSE_USER_DATA) app.setPath('userData', path.resolve(process.env.RAG_COURSE_USER_DATA));
app.setAppUserModelId('vn.ragcourse.desktop');

app.whenReady().then(() => {
  const root = path.join(app.getAppPath(), 'dist');
  protocol.handle('app', request => {
    try {
      const url = new URL(request.url);
      const file = path.resolve(root, '.' + decodeURIComponent(url.pathname));
      if (request.method !== 'GET' || url.host !== 'local' || !file.startsWith(root + path.sep)) return new Response('Forbidden', { status: 403 });
      return net.fetch(pathToFileURL(file).href);
    } catch { return new Response('Not found', { status: 404 }); }
  });
  session.defaultSession.setPermissionRequestHandler((_contents, permission, callback) => callback(permission === 'clipboard-sanitized-write'));
  session.defaultSession.setPermissionCheckHandler((_contents, permission) => permission === 'clipboard-sanitized-write');
  const window = new BrowserWindow({
    width: 1380, height: 900, minWidth: 800, minHeight: 600,
    title: 'RAG Course', backgroundColor: '#f7f7f2',
    icon: path.join(__dirname, 'icon.ico'),
    show: true,
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true, spellcheck: false },
  });
  const address = process.env.RAG_COURSE_DEV === '1' ? 'http://127.0.0.1:5173' : 'app://local/index.html';
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  const allowNavigation = (event, navUrl) => {
    const target = navUrl || event?.url;
    if (!target) return;
    try {
      const url = new URL(target);
      const allowed = process.env.RAG_COURSE_DEV === '1'
        ? url.origin === 'http://127.0.0.1:5173'
        : (url.protocol === 'app:' && url.host === 'local');
      if (!allowed) event.preventDefault();
    } catch {
      event.preventDefault();
    }
  };
  window.webContents.on('will-navigate', allowNavigation);
  window.webContents.on('will-frame-navigate', allowNavigation);
  window.webContents.on('will-attach-webview', event => event.preventDefault());
  window.loadURL(address).catch(error => { console.error('Unable to open RAG Course:', error.message); app.quit(); });
});
app.on('window-all-closed', () => app.quit());
