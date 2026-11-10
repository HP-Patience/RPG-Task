// 采集四象限配色（浅/深）、卡片底色、hover 底色、分组头
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const CHROME = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright', 'chromium-1223', 'chrome-win64', 'chrome.exe');
const PROF = path.join(process.env.TEMP || '/tmp', 'dida-webapp-prof');
const PORT = 9491;
const OUT = path.join(__dirname, '..', 'evidence', 'views');

const get = (p) => new Promise((res, rej) => {
  const r = http.get({ host: '127.0.0.1', port: PORT, path: p }, (s) => { let d = ''; s.on('data', (c) => (d += c)); s.on('end', () => res(d)); });
  r.on('error', rej); r.setTimeout(6000, () => r.destroy(new Error('t')));
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const child = spawn(CHROME, [
    `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROF}`, '--no-first-run', '--no-default-browser-check',
    '--window-size=1500,1000', 'https://dida365.com/webapp/#q/all/tasks'
  ], { detached: true, stdio: 'ignore' });
  child.unref();
  let ok = false;
  for (let i = 0; i < 30; i++) { try { const v = await get('/json/version'); if (/Chrome/.test(v)) { ok = true; break; } } catch (_) {} await sleep(400); }
  if (!ok) throw new Error('DevTools 未就绪');
  await sleep(7000);
  const list = JSON.parse(await get('/json/list'));
  const page = list.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = () => j(new Error('ws')); });
  let id = 0; const pend = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { const { res, rej } = pend.get(m.id); pend.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); } };
  const send = (me, p = {}) => new Promise((res, rej) => { const mid = ++id; pend.set(mid, { res, rej }); ws.send(JSON.stringify({ id: mid, method: me, params: p })); });
  await send('Runtime.enable'); await send('Page.enable');
  const evRaw = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) return { __err: r.exceptionDetails.exception?.description || 'err' }; return r.result.value; };
  const ev = (expr, ms = 9000) => Promise.race([evRaw(expr), new Promise((r) => setTimeout(() => r({ __timeout: 1 }), ms))]);
  const clickAt = async (x, y) => {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  };
  const shot = async (n) => { const s = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(OUT, n + '.png'), Buffer.from(s.data, 'base64')); };

  await clickAt(25, 184);
  await sleep(4500);
  await shot('off_mx_light');

  const grab = `(()=>{
    const out={};
    const quads=[...document.querySelectorAll('.quadrant-sortable')];
    out.quads=quads.map(q=>{
      const svg=q.querySelector('svg');
      const h3=q.querySelector('h3');
      const cs=getComputedStyle(q);
      return {
        title:h3&&h3.textContent,
        titleColor:h3&&getComputedStyle(h3).color,
        iconColor:svg&&getComputedStyle(svg).color,
        iconId:svg?((svg.innerHTML.match(/href="#([^"]+)"/)||[])[1]||''):'',
        bg:cs.backgroundColor, radius:cs.borderRadius, shadow:cs.boxShadow, border:cs.border
      };
    });
    const mc=document.querySelector('.matrixContainer_2CJhl');
    out.containerBg=mc&&getComputedStyle(mc).backgroundColor;
    const w=document.querySelector('[class*="wrapperInner"]');
    out.wrapPad=w&&getComputedStyle(w).padding;
    out.wrapGap=w&&getComputedStyle(w).gap;
    out.wrapGrid=w&&getComputedStyle(w).gridTemplateColumns;
    out.bodyBg=getComputedStyle(document.body).backgroundColor;
    out.htmlClass=document.documentElement.className;
    // 分组头
    const sh=document.querySelector('.section-header');
    if(sh){const cs=getComputedStyle(sh);out.sectionHeader={h:cs.height,lh:cs.lineHeight,pad:cs.padding,color:cs.color,bg:cs.backgroundColor,
      html:sh.outerHTML.slice(0,500)};}
    // 任务行 内层
    const ti=document.querySelector('.t-inner');
    if(ti){const cs=getComputedStyle(ti);out.taskInner={h:cs.height,lh:cs.lineHeight,pad:cs.padding,color:cs.color,bg:cs.backgroundColor,ml:cs.marginLeft}}
    // 左侧 checkbox 尺寸
    const cb=document.querySelector('.task-checkbox, [class*="checkbox"]');
    if(cb){const r=cb.getBoundingClientRect();const cs=getComputedStyle(cb);out.checkbox={w:Math.round(r.width),h:Math.round(r.height),border:cs.border,radius:cs.borderRadius,bg:cs.backgroundColor,ml:cs.marginLeft,box:Math.round(r.left)}}
    return out;
  })()`;
  const light = await ev(grab);
  console.log('LIGHT', JSON.stringify(light, null, 1));

  // 切深色（tailwind class 模式）
  await ev(`(()=>{document.documentElement.classList.add('dark');localStorage.setItem('theme','dark');return 1})()`);
  await sleep(1800);
  await shot('off_mx_dark');
  const dark = await ev(grab);
  console.log('DARK', JSON.stringify(dark, null, 1));

  fs.writeFileSync(path.join(OUT, '_matrix_colors.json'), JSON.stringify({ light, dark }, null, 1));
  await send('Browser.close').catch(() => {});
  process.exit(0);
})().catch((e) => { console.error('ERR', e.message); process.exit(1); });
