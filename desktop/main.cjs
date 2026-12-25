const { app, BrowserWindow, globalShortcut, session } = require('electron');
const fs = require('fs');
const http = require('http');
const path = require('path');

// Allow immediate horror audio autoplay inside the desktop game window
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
};

const DIST_DIR = path.resolve(__dirname, 'dist');
const PREFERRED_PORT = 47921;

let server = null;
let mainWindow = null;

function startStaticServer() {
  return new Promise((resolve, reject) => {
    const srv = http.createServer((req, res) => {
      try {
        const rawUrl = (req.url || '/').split('?')[0];
        let decodedPath;
        try {
          decodedPath = decodeURIComponent(rawUrl);
        } catch {
          res.writeHead(400);
          res.end('Bad Request');
          return;
        }

        // Prevent service worker interference inside the offline desktop bundle
        if (decodedPath === '/sw.js' || decodedPath === '/registerSW.js') {
          res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' });
          res.end('// Desktop offline bundle');
          return;
        }

        const relPath = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '');
        let filePath = path.resolve(DIST_DIR, relPath);

        if (!filePath.startsWith(DIST_DIR)) {
          res.writeHead(403);
          res.end('Forbidden');
          return;
        }

        if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
          filePath = path.join(DIST_DIR, 'index.html');
        }

        const stat = fs.statSync(filePath);
        const ext = path.extname(filePath).toLowerCase();
        const contentType = MIME_TYPES[ext] || 'application/octet-stream';
        const range = req.headers.range;

        if (range && stat.size > 0) {
          const match = /bytes=(\d*)-(\d*)/.exec(range);
          if (match) {
            const start = match[1] ? parseInt(match[1], 10) : 0;
            const end = match[2] ? Math.min(parseInt(match[2], 10), stat.size - 1) : stat.size - 1;
            if (start >= 0 && start <= end && start < stat.size) {
              res.writeHead(206, {
                'Content-Range': `bytes ${start}-${end}/${stat.size}`,
                'Accept-Ranges': 'bytes',
                'Content-Length': end - start + 1,
                'Content-Type': contentType,
              });
              fs.createReadStream(filePath, { start, end }).pipe(res);
              return;
            }
          }
        }

        res.writeHead(200, {
          'Content-Type': contentType,
          'Content-Length': stat.size,
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'no-cache',
        });
        fs.createReadStream(filePath).pipe(res);
      } catch (err) {
        res.writeHead(500);
        res.end('Internal Error');
      }
    });

    srv.once('error', () => {
      // Fallback to an ephemeral port if preferred port is occupied
      srv.listen(0, '127.0.0.1', () => resolve(srv));
    });

    srv.listen(PREFERRED_PORT, '127.0.0.1', () => resolve(srv));
  });
}

async function createWindow() {
  server = await startStaticServer();
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : PREFERRED_PORT;
  const url = `http://127.0.0.1:${port}/`;

  // Auto-grant pointer lock for smooth first-person mouse look
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
    if (permission === 'pointerLock' || permission === 'fullscreen' || permission === 'audioCapture') {
      callback(true);
      return;
    }
    callback(true);
  });

  mainWindow = new BrowserWindow({
    title: 'سوء التربية 2: وقت النوم الأخير',
    width: 1280,
    height: 720,
    minWidth: 960,
    minHeight: 540,
    backgroundColor: '#0a100a',
    icon: path.join(__dirname, 'icon.ico'),
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      backgroundThrottling: false,
    },
  });

  mainWindow.setMenu(null);

  mainWindow.once('ready-to-show', () => {
    if (!mainWindow) return;
    mainWindow.maximize();
    mainWindow.show();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // Allow F11 fullscreen toggle
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F11' && mainWindow) {
      event.preventDefault();
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
    }
  });

  await mainWindow.loadURL(url);
}

app.whenReady().then(createWindow).catch((err) => {
  console.error('Failed to launch game:', err);
  app.quit();
});

app.on('window-all-closed', () => {
  globalShortcut.unregisterAll();
  if (server) {
    try {
      server.close();
    } catch {
      // Ignore close error
    }
    server = null;
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
