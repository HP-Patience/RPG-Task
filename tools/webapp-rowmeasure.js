// 精确测量官方任务行内：勾选框、标题、tips 相对 li 的偏移
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const CHROME = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright', 'chromium-1223', 'chrome-win64', 'chrome.exe');
const PROF = path.join(process.env.TEMP || '/tmp', 'dida-webapp-prof');
const PORT = 9700 + Math.floor(Math.random() * 150);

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

  // 进欢迎清单
  await ev(`(()=>{const el=[...document.querySelectorAll('*')].find(e=>e.children.length<=1&&(e.textContent||'').trim()==='欢迎');el&&el.click();return 1})()`);
  await sleep(3000);

  const out = await ev(`(()=>{
    const li=document.querySelector('li.task'); if(!li) return {err:1};
    const lr=li.getBoundingClientRect();
    const rel=(el)=>{if(!el)return null;const r=el.getBoundingClientRect();return [Math.round(r.left-lr.left),Math.round(r.width),Math.round(r.height)]};
    const chk=li.querySelector('.t-check');
    const checker=li.querySelector('.checker');
    const title=li.querySelector('.title');
    const titleSpan=li.querySelector('.tasklist-static-title-editor');
    const tips=li.querySelector('.tips');
    const tin=li.querySelector('.t-inner');
    return {li:[Math.round(lr.left),Math.round(lr.width),Math.round(lr.height)],
      chk:rel(chk), checker:rel(checker), title:rel(title), titleSpan:rel(titleSpan), tips:rel(tips), tin:rel(tin),
      tinPad:getComputedStyle(tin).padding, tinML:getComputedStyle(tin).marginLeft};
  })()`);
  console.log(JSON.stringify(out, null, 1));

  await send('Browser.close').catch(() => {});
  process.exit(0);
})().catch((e) => { console.error('ERR', e.message); process.exit(1); });
