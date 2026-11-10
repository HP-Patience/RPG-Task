// 常驻浏览器：等用户手动登录，登录后自动导出 webapp 的图标 / CSS 动效 / 结构 / 接口
// 用法：node tools/webapp-login.js
//   1) 弹出 Chromium 窗口 → 用户手动登录
//   2) 脚本轮询直到检测到已登录（出现任务列表 DOM）
//   3) 自动导出一份 evidence/ 目录
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const CHROME =
  process.env.CHROME_PATH ||
  path.join(process.env.LOCALAPPDATA || '', 'ms-playwright', 'chromium-1223', 'chrome-win64', 'chrome.exe');
const PROF = path.join(process.env.TEMP || '/tmp', 'dida-webapp-prof');
const PORT = 9400;
const OUT = path.join(__dirname, '..', 'evidence');

const get = (p) =>
  new Promise((res, rej) => {
    const r = http.get({ host: '127.0.0.1', port: PORT, path: p }, (s) => {
      let d = '';
      s.on('data', (c) => (d += c));
      s.on('end', () => res(d));
    });
    r.on('error', rej);
    r.setTimeout(8000, () => r.destroy(new Error('timeout')));
  });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(PROF, { recursive: true });
  fs.mkdirSync(OUT, { recursive: true });

  const child = spawn(
    CHROME,
    [
      `--remote-debugging-port=${PORT}`,
      `--user-data-dir=${PROF}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--window-size=1500,1000',
      'https://dida365.com/signin'
    ],
    { detached: true, stdio: 'ignore' }
  );
  child.unref();

  let ready = false;
  for (let i = 0; i < 30; i++) {
    try {
      await get('/json/version');
      ready = true;
      break;
    } catch (_) {
      await sleep(400);
    }
  }
  if (!ready) throw new Error('DevTools 端口未就绪');
  console.log('浏览器已启动，请在弹出的窗口里登录。登录后脚本会自动继续…');

  let ws = null;
  let send = null;
  const reqs = [];
  const resps = [];

  const attach = async () => {
    const list = JSON.parse(await get('/json/list'));
    const page = list.find((t) => t.type === 'page' && /dida365/.test(t.url)) || list.find((t) => t.type === 'page');
    if (!page) return false;
    ws = new WebSocket(page.webSocketDebuggerUrl);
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
      } else if (m.method === 'Network.requestWillBeSent') {
        reqs.push({ url: m.params.request.url, type: m.params.type, method: m.params.request.method });
      } else if (m.method === 'Network.responseReceived') {
        resps.push({
          url: m.params.response.url,
          status: m.params.response.status,
          mime: m.params.response.mimeType,
          type: m.params.type
        });
      }
    };
    send = (method, params = {}) =>
      new Promise((res, rej) => {
        const mid = ++id;
        pend.set(mid, { res, rej });
        ws.send(JSON.stringify({ id: mid, method, params }));
      });
    await send('Network.enable');
    await send('Page.enable');
    await send('Runtime.enable');
    return true;
  };

  await attach();
  const evalJs = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) return { __error: r.exceptionDetails.exception?.description || 'err' };
    return r.result.value;
  };

  // 轮询：检测是否已进入 webapp
  let loggedIn = false;
  let lastUrl = '';
  for (let i = 0; i < 900; i++) {
    await sleep(2000);
    let info;
    try {
      info = await evalJs(`(() => ({ href: location.href, title: document.title,
        bodyLen: document.body.innerHTML.length,
        rows: document.querySelectorAll('[class*=task],[class*=Task]').length,
        hasRail: !!document.querySelector('[class*=sidebar],[class*=Sidebar],[class*=nav]') }))()`);
    } catch (_) {
      // 页面可能跳转导致 target 变了，重连
      try { await attach(); } catch (_) {}
      continue;
    }
    if (!info || info.__error) continue;
    if (info.href !== lastUrl) {
      console.log('  →', info.href, '|', info.title);
      lastUrl = info.href;
    }
    // 进入 webapp 的特征：URL 带 #q/ 或出现任务行
    if (/#q\//.test(info.href) || (info.rows > 3 && /dida365/.test(info.href) && !/#/.test(info.href) === false)) {
      loggedIn = true;
      break;
    }
    if (info.rows > 5 && /webapp|#/.test(info.href)) {
      loggedIn = true;
      break;
    }
    // 兜底：已经离开登录页且页面有内容
    if (/dida365\.com/.test(info.href) && !/signin|login|register/.test(info.href) && info.bodyLen > 60000) {
      loggedIn = true;
      break;
    }
  }

  if (!loggedIn) {
    console.log('等待超时，浏览器仍在运行。登录后可以重新运行本脚本（会复用同一个 profile）。');
    return;
  }

  console.log('检测到已登录，开始取证…');
  await sleep(3000);

  // 1) 页面结构
  const outline = await evalJs(`(() => {
    const out = [];
    const walk = (el, d) => {
      if (d > 3) return;
      for (const c of el.children) {
        const cls = (typeof c.className === 'string' && c.className) ? '.' + c.className.trim().split(/\\s+/).slice(0,3).join('.') : '';
        out.push('  '.repeat(d) + c.tagName.toLowerCase() + cls);
        walk(c, d + 1);
      }
    };
    walk(document.body, 0);
    return out.slice(0, 220).join('\\n');
  })()`);

  // 2) 全部 SVG
  const svgs = await evalJs(`(() => {
    const list = [];
    document.querySelectorAll('svg').forEach((s) => {
      const html = s.outerHTML.replace(/\\s+/g, ' ');
      list.push({
        cls: s.getAttribute('class') || '',
        vb: s.getAttribute('viewBox'),
        stroke: s.getAttribute('stroke'),
        fill: s.getAttribute('fill'),
        sw: s.getAttribute('stroke-width'),
        paths: [...s.querySelectorAll('path,circle,rect,line,polyline,polygon')].map(e => e.outerHTML.replace(/\\s+/g,' ')).join('|').slice(0,600),
        html: html.slice(0, 900)
      });
    });
    return list;
  })()`);

  // 3) 所有 CSS 变量与关键类名
  const cssVars = await evalJs(`(() => {
    const st = getComputedStyle(document.documentElement);
    const vars = {};
    for (const sheet of document.styleSheets) {
      let rules; try { rules = sheet.cssRules } catch(_) { continue }
      for (const r of rules) {
        if (!r.style) continue;
        for (const p of r.style) {
          if (p.startsWith('--')) vars[p] = st.getPropertyValue(p).trim() || r.style.getPropertyValue(p).trim();
        }
      }
    }
    return vars;
  })()`);

  const keyframes = await evalJs(`(() => {
    const out = [];
    for (const sheet of document.styleSheets) {
      let rules; try { rules = sheet.cssRules } catch(_) { continue }
      for (const r of rules) {
        if (r.constructor.name === 'CSSKeyframesRule' || r.type === 7) {
          out.push('@keyframes ' + r.name + ' { ' + [...r.cssRules].map(k => k.cssText).join(' ') + ' }');
        }
      }
    }
    return out;
  })()`);

  // 4) 任务行 DOM 详情
  const rowSample = await evalJs(`(() => {
    const row = document.querySelector('[class*=taskRow],[class*=TaskRow],[class*=task-row]') || document.querySelector('[class*=task]');
    if (!row) return null;
    return { cls: row.className, html: row.outerHTML.replace(/\\s+/g,' ').slice(0, 2000) };
  })()`);

  // 5) 侧栏图标顺序
  const rail = await evalJs(`(() => {
    const items = [...document.querySelectorAll('[class*=nav] svg, [class*=sidebar] svg, [class*=rail] svg')];
    return items.map((s, i) => {
      const p = s.closest('a,button,div[role],li') || s.parentElement;
      return { i, label: (p && (p.getAttribute('aria-label') || p.textContent || '').trim().slice(0, 20)) || '', svg: s.outerHTML.replace(/\\s+/g,' ').slice(0,300) };
    });
  })()`);

  const dump = { href: await evalJs('location.href'), outline, svgs, cssVars, keyframes, rowSample, rail, reqs, resps };
  fs.writeFileSync(path.join(OUT, 'webapp-evidence.json'), JSON.stringify(dump, null, 1));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(OUT, 'webapp-home.png'), Buffer.from(shot.data, 'base64'));

  console.log('完成：');
  console.log('  evidence/webapp-evidence.json  — 结构 / SVG / CSS 变量 / 动效 / 网络请求');
  console.log('  evidence/webapp-home.png      — 截图');
  console.log('  SVG 数量：', Array.isArray(svgs) ? svgs.length : svgs);
  console.log('  CSS 变量：', cssVars && !cssVars.__error ? Object.keys(cssVars).length : 0);
  console.log('  动画：', Array.isArray(keyframes) ? keyframes.length : 0);
  console.log('  请求：', reqs.length);
})().catch((e) => {
  console.error('ERR', e.message);
  process.exit(1);
});
