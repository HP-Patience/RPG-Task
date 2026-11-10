// 用真实鼠标点击侧栏图标切换视图（官方是 SPA，hash 路由不可猜）
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const CHROME = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright', 'chromium-1223', 'chrome-win64', 'chrome.exe');
const PROF = path.join(process.env.TEMP || '/tmp', 'dida-webapp-prof');
const PORT = 9477;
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
      const v = await get('/json/version');
      if (/Chrome/.test(v)) { ok = true; break; }
    } catch (_) {}
    await sleep(400);
  }
  if (!ok) throw new Error('DevTools 未就绪');
  await sleep(6000);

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
  const clickAt = async (x, y) => {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  };

  // 采集侧栏 8 个图标的坐标（含番茄那个非 sprite 圆环）
  const targets = await ev(`(()=>{
    const out=[];
    document.querySelectorAll('svg').forEach(s=>{
      const r=s.getBoundingClientRect();
      if(r.left>56||r.width<18||r.width>34||r.top<40||r.top>520) return;
      const href=(s.outerHTML.match(/xlink:href="#([^"]+)"/)||[])[1]||'';
      const cls=(s.getAttribute('class')||'');
      let name=href;
      if(!name && /fakeCircle|pomo/i.test(cls)) name='pomodoro(fakeCircle)';
      if(!name) name='#'+Math.round(r.top);
      out.push({name, x:Math.round(r.left+r.width/2), y:Math.round(r.top+r.height/2)});
    });
    return out;
  })()`);
  console.log('图标坐标:', JSON.stringify(targets));

  const report = [];
  for (const t of targets || []) {
    await clickAt(t.x, t.y);
    await sleep(3000);
    const info = await ev(`(()=>({url:location.href, text:document.body.innerText.replace(/\\n+/g,' | ').slice(0,200)}))()`);
    const safe = t.name.replace(/[^a-z0-9]/gi, '_');
    await shot('v_' + safe);
    report.push({ icon: t.name, url: info.url, text: info.text });
    console.log(String(t.name).padEnd(26), '|', String(info.url || '').split('#')[1] || '-', '|', String(info.text || '').slice(0, 55));
  }

  fs.writeFileSync(path.join(OUT, '_click-index.json'), JSON.stringify(report, null, 1));
  console.log('DONE', report.length);

  await send('Browser.close').catch(() => {});
  process.exit(0);
})().catch((e) => {
  console.error('ERR', e.message);
  process.exit(1);
});
