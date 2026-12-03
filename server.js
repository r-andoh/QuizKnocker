/**
 * QuizKnocker - Zero-Dependency Lightweight Node.js Server
 * Runs with pure Node.js standard modules (http, fs, path, url, os).
 * Listens on 0.0.0.0 to allow access from any device on the local network.
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execSync } = require('child_process');

const PORT = process.env.PORT || 3000;
const BACKUP_DIR = path.resolve(__dirname, 'backup');
if (!fs.existsSync(BACKUP_DIR)) {
  try {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
  } catch (e) {}
}

function getAppVersion() {
  let commitCount = '0';
  let uncommittedCount = 0;

  try {
    // 1. Total Git commit count
    const count = execSync('git rev-list --count HEAD', { cwd: __dirname, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    if (count && !isNaN(Number(count))) {
      commitCount = count;
    }

    // 2. Count uncommitted modified/untracked files within QuizKnocker (ignoring .DS_Store)
    const statusOutput = execSync('git status --porcelain .', { cwd: __dirname, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    if (statusOutput) {
      const lines = statusOutput.split('\n').filter(line => {
        const file = line.slice(3).trim();
        return file && !file.includes('.DS_Store');
      });
      uncommittedCount = lines.length;
    }
  } catch (e) {}

  return `1.${commitCount}.${uncommittedCount}`;
}

// Common MIME types
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf'
};

// Connected SSE clients for real-time broadcast
let sseClients = [];
let globalState = null;

// Get local IPv4 addresses for network sharing
function getLocalIPAddresses() {
  const interfaces = os.networkInterfaces();
  const addresses = [];
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) {
        addresses.push(iface.address);
      }
    }
  }
  return addresses;
}

const server = http.createServer((req, res) => {
  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  let pathname = parsedUrl.pathname || '/';

  // Enable CORS for all devices
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  // --- Network & App Info API (GET /api/network-info) ---
  if (pathname === '/api/network-info' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      version: getAppVersion(),
      port: PORT,
      localIps: getLocalIPAddresses()
    }));
    return;
  }

  // --- Real-time SSE Endpoint (Server-Sent Events) ---
  if (pathname === '/api/events' && req.method === 'GET') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive'
    });

    res.write(':\n\n'); // SSE keep-alive comment

    // Send initial state immediately if available
    if (globalState) {
      res.write(`data: ${JSON.stringify(globalState)}\n\n`);
    }

    // Keep connection alive every 25 seconds
    const heartbeatTimer = setInterval(() => {
      try {
        res.write(': keepalive\n\n');
      } catch (e) {
        clearInterval(heartbeatTimer);
      }
    }, 25000);

    sseClients.push(res);

    req.on('close', () => {
      clearInterval(heartbeatTimer);
      sseClients = sseClients.filter(client => client !== res);
    });
    return;
  }

  // --- State Broadcast API (POST /api/state) ---
  if (pathname === '/api/state' && req.method === 'POST') {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 5 * 1024 * 1024) {
        req.destroy();
      }
    });

    req.on('end', () => {
      try {
        const payload = JSON.parse(body);
        globalState = payload;

        // Broadcast to all connected devices / tabs
        const message = `data: ${JSON.stringify(payload)}\n\n`;
        sseClients.forEach(client => {
          try {
            client.write(message);
          } catch (e) {}
        });

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true }));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Invalid JSON payload' }));
      }
    });
    return;
  }

  // --- Get State API (GET /api/state) ---
  if (pathname === '/api/state' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(globalState || {}));
    return;
  }

  // --- Save Backup File to Local QuizKnocker/backup/ Folder (POST /api/backup/save) ---
  if (pathname === '/api/backup/save' && req.method === 'POST') {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 20 * 1024 * 1024) req.destroy();
    });
    req.on('end', () => {
      try {
        const { filename, content } = JSON.parse(body);
        if (!filename || typeof content !== 'string') {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Missing filename or content' }));
          return;
        }
        // Sanitize filename to prevent directory traversal
        const safeName = path.basename(filename).replace(/[^a-zA-Z0-9._-]/g, '_');
        const targetPath = path.join(BACKUP_DIR, safeName);
        fs.writeFileSync(targetPath, content, 'utf8');
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, filename: safeName, relativePath: 'backup/' + safeName }));
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  // --- List Backup Files in QuizKnocker/backup/ (GET /api/backup/list) ---
  if (pathname === '/api/backup/list' && req.method === 'GET') {
    try {
      const files = fs.readdirSync(BACKUP_DIR).filter(f => !f.startsWith('.')).map(f => {
        const fullPath = path.join(BACKUP_DIR, f);
        const stat = fs.statSync(fullPath);
        return {
          filename: f,
          size: stat.size,
          updatedAt: stat.mtimeMs
        };
      });
      // Sort newest first
      files.sort((a, b) => b.updatedAt - a.updatedAt);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ files }));
    } catch (err) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ files: [] }));
    }
    return;
  }

  // --- Get Backup File Content (GET /api/backup/get?file=...) ---
  if (pathname === '/api/backup/get' && req.method === 'GET') {
    const filename = parsedUrl.searchParams.get('file');
    if (!filename) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Missing file parameter' }));
      return;
    }
    const safeName = path.basename(filename).replace(/[^a-zA-Z0-9._-]/g, '_');
    const targetPath = path.join(BACKUP_DIR, safeName);
    if (!fs.existsSync(targetPath)) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'File not found' }));
      return;
    }
    const content = fs.readFileSync(targetPath, 'utf8');
    const contentType = safeName.endsWith('.json') ? 'application/json; charset=utf-8' : 'text/csv; charset=utf-8';
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(content);
    return;
  }

  // --- Static File Routing ---
  if (pathname === '/' || pathname === '') {
    pathname = '/admin.html';
  } else if (pathname === '/obs') {
    pathname = '/index.html';
  } else if (pathname === '/scores' || pathname === '/score') {
    pathname = '/scores.html';
  }

  // Strict path containment to prevent directory traversal
  const normalizedPath = path.normalize(pathname).replace(/^(\.\.[\/\\])+/, '');
  const filePath = path.resolve(__dirname, '.' + (normalizedPath.startsWith('/') ? normalizedPath : '/' + normalizedPath));

  if (!filePath.startsWith(__dirname)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('403 Forbidden');
    return;
  }

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 Not Found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';

    res.writeHead(200, { 'Content-Type': contentType });
    const readStream = fs.createReadStream(filePath);
    readStream.pipe(res);
  });
});

// Helper for clickable terminal hyperlinks (OSC 8 escape code + Cyan Underline styling)
function formatTerminalLink(url) {
  // \x1b]8;;URL\x1b\ displays URL as clickable link in modern terminals (iTerm2, macOS Terminal, VSCode, Windows Terminal)
  return `\x1b[36m\x1b[4m\x1b]8;;${url}\x1b\\${url}\x1b]8;;\x1b\\\x1b[0m`;
}

// Explicitly bind to 0.0.0.0 to accept connections from any IP on local network
server.listen(PORT, '0.0.0.0', () => {
  const localIps = getLocalIPAddresses();
  console.log(`\n==================================================`);
  console.log(`🚀 QuizKnocker Server Running!`);
  console.log(`--------------------------------------------------`);
  console.log(`[ローカルPC (この端末)]`);
  console.log(`📊 管理ダッシュボード: ${formatTerminalLink(`http://localhost:${PORT}/admin.html`)}`);
  console.log(`📈 点数表示画面:       ${formatTerminalLink(`http://localhost:${PORT}/scores.html`)}`);
  console.log(`🖥️ OBS表示画面:       ${formatTerminalLink(`http://localhost:${PORT}/index.html`)}`);
  
  if (localIps.length > 0) {
    console.log(`--------------------------------------------------`);
    console.log(`[同一Wi-Fi・LAN内の別端末 / 配信PCからアクセス]`);
    localIps.forEach(ip => {
      console.log(`📊 管理ダッシュボード: ${formatTerminalLink(`http://${ip}:${PORT}/admin.html`)}`);
      console.log(`📈 点数表示画面:       ${formatTerminalLink(`http://${ip}:${PORT}/scores.html`)}`);
      console.log(`🖥️ OBS表示画面:       ${formatTerminalLink(`http://${ip}:${PORT}/index.html`)}`);
    });
  }
  console.log(`==================================================\n`);
});
