// 一次性完成：启动浏览器 → 复用登录态 → 逐个视图截图 + 抓 DOM
// 必须单进程执行（沙箱会在命令结束时回收子进程）
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const CHROME = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright', 'chromium-1223', 'chrome-win64', 'chrome.exe');
const PROF = path.join(process.env.TEMP || '/tmp', 'dida-webapp-prof');
const PORT = 9455;
const OUT = path.join(__dirname, '..', 'evidence', 'views');

const get = (p) =>
  new Promise((res, rej) => {
    const r = http.get({ host: '127.0.0.1', port: PORT, path: p }, (s) => {
      let d = '';
      s.on('data', (c) => (d += c));
      s.on('end', () => res(d));
    });
    r.on('error', rej);
    r.setTimeout(6000, () => r.destroy(new Error('t')));
  });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(OUT, { recursive: true });

  const child = spawn(
    CHROME,
    [
      `--remote-debugging-port=${PORT}`,
      `--user-data-dir=${PROF}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--window-size=1500,1000',
      'https://dida365.com/webapp/#q/all/tasks'
    ],
    { detached: true, stdio: 'ignore' }
  );
  child.unref();

  let ok = false;
  for (let i = 0; i < 30; i++) {
    try {
      await get('/json/version');
      ok = true;
      break;
    } catch (_) {
      await sleep(400);
    }
  }
  if (!ok) throw new Error('DevTools 未就绪');
  await sleep(5000);

  const list = JSON.parse(await get('/json/list'));
  const page = list.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => {
    ws.onopen = r;
    ws.onerror = () => j(new Error('ws'));
  });

  let id = 0;
  const pend = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) {
      const { res, rej } = pend.get(m.id);
      pend.delete(m.id);
      m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result);
    }
  };
  const send = (me, p = {}) =>
    new Promise((res, rej) => {
      const mid = ++id;
      pend.set(mid, { res, rej });
      ws.send(JSON.stringify({ id: mid, method: me, params: p }));
    });

  await send('Runtime.enable');
  await send('Page.enable');
  await send('Network.enable');

  const evRaw = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true });
    if (r.exceptionDetails) return { __err: r.exceptionDetails.exception?.description || 'err' };
    return r.result.value;
  };
  const ev = (expr, ms = 8000) => Promise.race([evRaw(expr), new Promise((r) => setTimeout(() => r({ __timeout: 1 }), ms))]);

  const shot = async (n) => {
    const s = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(OUT, n + '.png'), Buffer.from(s.data, 'base64'));
  };

  const nav = async (hash) => {
    await send('Page.navigate', { url: 'https://dida365.com/webapp/' + hash });
    await sleep(3600);
  };

  // 视图清单（官方 hash 路由）
  const VIEWS = [
    ['list', '#q/all/tasks'],
    ['inbox', '#p/inbox/tasks'],
    ['today', '#q/all/tasks'],
    ['calendar', '#c/'],
    ['matrix', '#m/'],
    ['habit', '#h/'],
    ['pomodoro', '#f/'],
    ['countdown', '#d/']
  ];

  const report = [];
  for (const [name, hash] of VIEWS) {
    await nav(hash);
    const info = await ev(`(()=>({
      url: location.href,
      text: document.body.innerText.replace(/\\n+/g,' | ').slice(0,220)
    }))()`);
    await shot(name);
    report.push({ name, hash, url: info.url, text: info.text });
    console.log(name.padEnd(10), '|', String(info.url || '').split('#')[1] || '-', '|', String(info.text || '').slice(0, 70));
  }

  fs.writeFileSync(path.join(OUT, '_index.json'), JSON.stringify(report, null, 1));
  console.log('DONE', report.length);

  await send('Browser.close').catch(() => {});
  process.exit(0);
})().catch((e) => {
  console.error('ERR', e.message);
  process.exit(1);
});
