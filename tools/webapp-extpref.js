// 读官方四象限默认规则（localStorage extPreference.matrix）
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const CHROME = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright', 'chromium-1223', 'chrome-win64', 'chrome.exe');
const PROF = path.join(process.env.TEMP || '/tmp', 'dida-webapp-prof');
const PORT = 9750 + Math.floor(Math.random() * 120);

const get = (p) => new Promise((res, rej) => {
  const r = http.get({ host: '127.0.0.1', port: PORT, path: p }, (s) => { let d = ''; s.on('data', (c) => (d += c)); s.on('end', () => res(d)); });
  r.on('error', rej); r.setTimeout(5000, () => r.destroy(new Error('t')));
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const child = spawn(CHROME, [
    `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROF}`, '--no-first-run', '--no-default-browser-check',
    '--window-size=1500,1000', 'https://dida365.com/webapp/#q/all/tasks'
  ], { detached: true, stdio: 'ignore' });
  child.unref();
  let ok = false;
  for (let i = 0; i < 40; i++) { try { const v = await get('/json/version'); if (/Chrome/.test(v)) { ok = true; break; } } catch (_) {} await sleep(500); }
  if (!ok) throw new Error('DevTools 未就绪');
  await sleep(8000);
  const list = JSON.parse(await get('/json/list'));
  const page = list.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = () => j(new Error('ws')); });
  let id = 0; const pend = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { const { res, rej } = pend.get(m.id); pend.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); } };
  const send = (me, p = {}) => new Promise((res, rej) => { const mid = ++id; pend.set(mid, { res, rej }); ws.send(JSON.stringify({ id: mid, method: me, params: p })); });
  await send('Runtime.enable'); await send('Page.enable');
  const evRaw = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) return { __err: r.exceptionDetails.exception?.description || 'err' }; return r.result.value; };
  const ev = (expr, ms = 9000) => Promise.race([evRaw(expr), new Promise((r) => setTimeout(r, ms))]);

  const raw = await ev(`(()=>{const k=Object.keys(localStorage).find(k=>/extPreference/.test(k));return k?localStorage.getItem(k):'none'})()`);
  fs.writeFileSync(path.join(__dirname, '..', 'evidence', 'webapp-extpref.json'), String(raw));
  try {
    const j = JSON.parse(raw);
    console.log(JSON.stringify(j.matrix, null, 1).slice(0, 4000));
  } catch (e) {
    console.log('raw:', String(raw).slice(0, 2000));
  }

  await send('Browser.close').catch(() => {});
  process.exit(0);
})().catch((e) => { console.error('ERR', e.message); process.exit(1); });
