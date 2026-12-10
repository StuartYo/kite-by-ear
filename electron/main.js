// Kite by Ear - Electron main process (live camera mode).
//
// Starts the local server in live mode, opens one window on it, and wires the
// SmartSpectra renderer bridge the way Presage's Electron quickstart does.

'use strict';

const { app, BrowserWindow, session, shell } = require('electron');
const { bindSmartSpectraIpc } = require('@smartspectra/node-sdk/main');
const { startServer } = require('../src/server');

let srv;

async function createWindow() {
  if (!process.env.SMARTSPECTRA_API_KEY) {
    console.warn('SMARTSPECTRA_API_KEY is not set. The game will open, but the camera cannot start. Try `npm run demo` for the simulated version.');
  }
  srv = await startServer({ mode: 'live' });

  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 620,
    backgroundColor: '#0d141c',
    title: 'Kite by Ear',
    webPreferences: {
      preload: require.resolve('@smartspectra/node-sdk/preload'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  bindSmartSpectraIpc(win);

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(srv.url + '/')) e.preventDefault(); });

  // The token rides in the URL fragment: it never goes to the server in a request line or a log.
  win.loadURL(`${srv.url}/#t=${srv.token}`);
}

app.whenReady().then(() => {
  // Camera only, never the microphone, and only for our own local page.
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback, details) => {
    const url = (details && details.requestingUrl) || (wc && wc.getURL()) || '';
    const media = (details && details.mediaTypes) || [];
    const cameraOnly = media.length === 1 && media[0] === 'video';
    callback(permission === 'media' && cameraOnly && !!srv && url.startsWith(srv.url + '/'));
  });
  session.defaultSession.setPermissionCheckHandler((wc, permission, origin) => permission === 'media' && !!srv && origin === srv.url);
  createWindow().catch((e) => {
    console.error(e.code === 'EADDRINUSE' ? 'Kite by Ear: port 4860 is in use. Close the other copy, or set KITE_PORT.' : e);
    app.quit();
  });
});

app.on('window-all-closed', () => {
  if (srv) srv.server.close();
  app.quit();
});
