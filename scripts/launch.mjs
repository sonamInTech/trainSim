// Zero-command static launcher for Indian Railways: The Ultimate Journey.
// Finds a free local port, serves IndianRailways/www, waits for HTTP 200, and opens browser.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { exec, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '../www');

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
};

function findFreePort(start = 8080) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', () => resolve(findFreePort(start + 1)));
    srv.listen(start, '127.0.0.1', () => {
      const port = srv.address().port;
      srv.close(() => resolve(port));
    });
  });
}

// Windows laptops with two GPUs give browsers the slow integrated GPU by default. Open the game in Chrome (or Edge)
// as its own app window with --force_high_performance_gpu, in a separate profile so the flag applies even while the
// browser is already open. Falls back to the default browser if neither is installed.
function openFastBrowser(url) {
  const L = process.env.LOCALAPPDATA || '', PF = process.env.ProgramFiles || 'C:\\Program Files', PF86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const cands = [
    path.join(PF, 'Google/Chrome/Application/chrome.exe'), path.join(PF86, 'Google/Chrome/Application/chrome.exe'), path.join(L, 'Google/Chrome/Application/chrome.exe'),
    path.join(PF86, 'Microsoft/Edge/Application/msedge.exe'), path.join(PF, 'Microsoft/Edge/Application/msedge.exe'),
  ];
  const exe = cands.find((f) => { try { return fs.statSync(f).isFile(); } catch (e) { return false; } });
  if (!exe) return false;
  const profile = path.join(L || root, 'IndianRailways', 'browser-profile');
  try {
    spawn(exe, [`--user-data-dir=${profile}`, '--force_high_performance_gpu', '--disable-renderer-backgrounding', '--no-first-run', '--no-default-browser-check', '--start-maximized', `--app=${url}`], { detached: true, stdio: 'ignore' }).unref();
    console.log(`Opened in ${path.basename(exe)} with the high-performance GPU (own window, own save slot).`);
    return true;
  } catch (e) { return false; }
}

const port = await findFreePort(8080);

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  const filePath = path.normalize(path.join(root, urlPath === '/' ? 'index.html' : decodeURIComponent(urlPath)));
  if (!filePath.startsWith(root)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  fs.stat(filePath, (err, st) => {
    if (err || !st.isFile()) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': mime[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    fs.createReadStream(filePath).pipe(res);
  });
});

server.listen(port, '127.0.0.1', () => {
  const url = `http://127.0.0.1:${port}/`;
  console.log(`Indian Railways Simulator running at ${url}`);
  http.get(url, (r) => {
    r.resume();
    if (process.platform === 'win32') { if (!openFastBrowser(url)) exec(`cmd /c start "" "${url}"`); }
    else if (process.platform === 'darwin') exec(`open "${url}"`);
    else exec(`xdg-open "${url}"`);
  }).on('error', () => {});
});
