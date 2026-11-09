'use strict';
/**
 * 滴答清单 · 个人版 —— 本地服务
 * 只监听 127.0.0.1，数据保存在 data/store.json，每次写入做原子替换并保留历史备份。
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'data');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const STORE_FILE = path.join(DATA_DIR, 'store.json');
const MAX_BACKUPS = 40;

for (const dir of [DATA_DIR, BACKUP_DIR]) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.webmanifest': 'application/manifest+json',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav'
};

/* ---------------------------------- 存储 ---------------------------------- */

function emptyState() {
  const now = Date.now();
  return {
    schema: 1,
    rev: 0,
    updatedAt: now,
    settings: {
      theme: 'light',
      accent: '#4772FA',
      sidebarWidth: 245,
      showCompleted: true,
      showDetail: true,
      detailStyle: 'sidebar',
      dateFormat: 'task',
      weekStart: 1,
      userName: '我',
      sortMode: 'smart',
      hideEmptyLists: false,
      pomo: { focus: 25, short: 5, long: 15, longEvery: 4, dailyGoal: 4, autoStart: false, sound: true },
      shortcuts: { addTask: 'Alt+Shift+A', palette: 'Ctrl+K', today: 'T', search: 'Ctrl+F' }
    },
    projects: [
      { id: 'inbox', name: '收集箱', color: '', isInbox: true, viewMode: 'list', sortOrder: 0, closed: false }
    ],
    tasks: [],
    tags: [],
    habits: [],
    pomodoros: [],
    countdowns: [],
    filters: []
  };
}

function readStore() {
  try {
    const raw = fs.readFileSync(STORE_FILE, 'utf8');
    const data = JSON.parse(raw);
    return normalize(data);
  } catch (err) {
    if (err.code !== 'ENOENT') console.error('[store] 读取失败，使用空数据：', err.message);
    return emptyState();
  }
}

function normalize(data) {
  const base = emptyState();
  const out = Object.assign(base, data || {});
  out.settings = Object.assign(base.settings, (data && data.settings) || {});
  out.settings.pomo = Object.assign(base.settings.pomo, (data && data.settings && data.settings.pomo) || {});
  out.settings.shortcuts = Object.assign(base.settings.shortcuts, (data && data.settings && data.settings.shortcuts) || {});
  for (const key of ['projects', 'tasks', 'tags', 'habits', 'pomodoros', 'filters', 'countdowns']) {
    if (!Array.isArray(out[key])) out[key] = [];
  }
  if (!out.projects.some((p) => p.id === 'inbox')) out.projects.unshift(base.projects[0]);
  return out;
}

let writeChain = Promise.resolve();

function writeStore(state) {
  writeChain = writeChain.then(
    () =>
      new Promise((resolve, reject) => {
        try {
          state.rev = (Number(state.rev) || 0) + 1;
          state.updatedAt = Date.now();
          const tmp = STORE_FILE + '.tmp';
          fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8');
          if (fs.existsSync(STORE_FILE)) {
            const stamp = new Date().toISOString().replace(/[:.]/g, '-');
            try {
              fs.copyFileSync(STORE_FILE, path.join(BACKUP_DIR, `store-${stamp}.json`));
            } catch (_) {}
          }
          fs.renameSync(tmp, STORE_FILE);
          pruneBackups();
          resolve();
        } catch (err) {
          reject(err);
        }
      })
  );
  return writeChain;
}

function pruneBackups() {
  try {
    const files = fs
      .readdirSync(BACKUP_DIR)
      .filter((f) => f.startsWith('store-') && f.endsWith('.json'))
      .sort();
    while (files.length > MAX_BACKUPS) {
      const victim = files.shift();
      try {
        fs.unlinkSync(path.join(BACKUP_DIR, victim));
      } catch (_) {}
    }
  } catch (_) {}
}

/* --------------------------------- HTTP --------------------------------- */

function sendJson(res, code, obj) {
  const body = Buffer.from(JSON.stringify(obj), 'utf8');
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readBody(req, limit = 32 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(new Error('请求体过大'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel === '/' || rel === '') rel = '/index.html';
  const target = path.join(PUBLIC_DIR, path.normalize(rel).replace(/^([/\\])+/, ''));
  if (!target.startsWith(PUBLIC_DIR)) {
    res.writeHead(403).end('Forbidden');
    return;
  }
  fs.stat(target, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('404 Not Found');
      return;
    }
    const ext = path.extname(target).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': stat.size,
      'Cache-Control': 'no-cache'
    });
    fs.createReadStream(target).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const p = url.pathname;

  try {
    if (p === '/api/state' && req.method === 'GET') {
      return sendJson(res, 200, readStore());
    }

    if (p === '/api/state' && (req.method === 'PUT' || req.method === 'POST')) {
      const body = JSON.parse(await readBody(req));
      const incoming = normalize(body);
      incoming.rev = readStore().rev;
      await writeStore(incoming);
      return sendJson(res, 200, { ok: true, rev: incoming.rev, updatedAt: incoming.updatedAt });
    }

    if (p === '/api/export' && req.method === 'GET') {
      const body = JSON.stringify(readStore(), null, 2);
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="dida-backup-${new Date().toISOString().slice(0, 10)}.json"`
      });
      return res.end(body);
    }

    if (p === '/api/backups' && req.method === 'GET') {
      const files = fs
        .readdirSync(BACKUP_DIR)
        .filter((f) => f.endsWith('.json'))
        .sort()
        .reverse()
        .slice(0, 30)
        .map((f) => {
          const st = fs.statSync(path.join(BACKUP_DIR, f));
          return { name: f, size: st.size, time: st.mtimeMs };
        });
      return sendJson(res, 200, { backups: files });
    }

    if (p === '/api/backups/restore' && req.method === 'POST') {
      const { name } = JSON.parse(await readBody(req));
      const safe = path.basename(String(name || ''));
      const file = path.join(BACKUP_DIR, safe);
      if (!fs.existsSync(file)) return sendJson(res, 404, { error: '备份不存在' });
      const data = normalize(JSON.parse(fs.readFileSync(file, 'utf8')));
      await writeStore(data);
      return sendJson(res, 200, { ok: true, state: readStore() });
    }

    if (p === '/api/health') {
      return sendJson(res, 200, { ok: true, pid: process.pid, data: STORE_FILE });
    }

    if (p.startsWith('/api/')) return sendJson(res, 404, { error: 'not found' });

    return serveStatic(req, res, p);
  } catch (err) {
    console.error('[http]', err);
    return sendJson(res, 500, { error: String(err && err.message ? err.message : err) });
  }
});

const PREFERRED_PORT = Number(process.env.DIDA_PORT || 7799);

function listen(port, attempt = 0) {
  server.once('error', (err) => {
    if (err.code === 'EADDRINUSE' && attempt < 20) {
      listen(port + 1, attempt + 1);
    } else {
      console.error('启动失败：', err.message);
      process.exit(1);
    }
  });
  server.listen(port, '127.0.0.1', () => {
    const addr = `http://127.0.0.1:${port}/`;
    console.log('');
    console.log('  滴答清单 · 个人版已启动');
    console.log('  ' + addr);
    console.log('  数据文件：' + STORE_FILE);
    console.log('  关闭此窗口即可退出');
    console.log('');
    try {
      fs.writeFileSync(path.join(DATA_DIR, 'port.txt'), String(port), 'utf8');
    } catch (_) {}
    if (process.env.DIDA_OPEN === '1') openBrowser(addr);
  });
}

function openBrowser(url) {
  const { spawn } = require('child_process');
  const candidates = [
    path.join(process.env['ProgramFiles(x86)'] || 'C:/Program Files (x86)', 'Microsoft/Edge/Application/msedge.exe'),
    path.join(process.env['ProgramFiles'] || 'C:/Program Files', 'Microsoft/Edge/Application/msedge.exe'),
    path.join(process.env['ProgramFiles'] || 'C:/Program Files', 'Google/Chrome/Application/chrome.exe')
  ];
  const exe = candidates.find((f) => fs.existsSync(f));
  if (exe) {
    spawn(exe, [`--app=${url}`, '--window-size=1180,820'], { detached: true, stdio: 'ignore' }).unref();
  } else {
    spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
  }
}

listen(PREFERRED_PORT);
