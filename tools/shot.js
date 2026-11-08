/**
 * 用 headless Chromium 通过 CDP 截图并收集控制台错误
 * 用法: node tools/shot.js --out a.png --width 1280 --height 820 --eval "js" [--url ...]
 */
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');

// 可通过 CHROME_PATH 指定浏览器，默认用 Playwright 缓存的 headless shell
const CHROME =
  process.env.CHROME_PATH ||
  path.join(process.env.LOCALAPPDATA || '', 'ms-playwright', 'chromium_headless_shell-1223', 'chrome-headless-shell-win64', 'chrome-headless-shell.exe');
const PORT = 9333 + Math.floor(Math.random() * 200);

function arg(name, def) {
  const i = process.argv.indexOf('--' + name);
  return i > -1 ? process.argv[i + 1] : def;
}

const URL_ = arg('url', 'http://127.0.0.1:7799/');
const OUT = arg('out', path.join(process.cwd(), 'shot.png'));
const W = +arg('width', 1280);
const H = +arg('height', 820);
const EVAL_FILE = arg('eval-file', '');
const EVAL = EVAL_FILE ? fs.readFileSync(EVAL_FILE, 'utf8') : arg('eval', '');
const WAIT = +arg('wait', 900);
const FULL = process.argv.includes('--full');

const chrome = spawn(CHROME, [
  `--remote-debugging-port=${PORT}`,
  `--window-size=${W},${H}`,
  '--disable-gpu',
  '--no-sandbox',
  '--no-first-run',
  '--hide-scrollbars',
  '--force-device-scale-factor=1',
  '--user-data-dir=' + path.join(require('os').tmpdir(), 'shotprof-' + PORT),
  'about:blank'
]);

const get = (p) =>
  new Promise((resolve, reject) => {
    http
      .get({ host: '127.0.0.1', port: PORT, path: p }, (res) => {
        let s = '';
        res.on('data', (d) => (s += d));
        res.on('end', () => {
          try {
            resolve(JSON.parse(s));
          } catch (e) {
            reject(e);
          }
        });
      })
      .on('error', reject);
  });

async function waitFor(fn, timeout = 15000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    try {
      const v = await fn();
      if (v) return v;
    } catch (_) {}
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error('timeout waiting');
}

(async () => {
  const list = await waitFor(() => get('/json/list').then((x) => (x && x.length ? x : null)));
  const page = list.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map();
  const errors = [];

  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(JSON.stringify(msg.error)));
      else resolve(msg.result);
      return;
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails;
      errors.push('EXCEPTION: ' + (d.exception ? d.exception.description : d.text));
    }
    if (msg.method === 'Runtime.consoleAPICalled' && (msg.params.type === 'error' || msg.params.type === 'warning')) {
      errors.push(
        msg.params.type.toUpperCase() +
          ': ' +
          msg.params.args.map((a) => a.value || a.description || a.type).join(' ')
      );
    }
  });

  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const mid = ++id;
      pending.set(mid, { resolve, reject });
      ws.send(JSON.stringify({ id: mid, method, params }));
    });

  await new Promise((r) => ws.addEventListener('open', r));
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });

  await send('Page.navigate', { url: URL_ });
  await new Promise((r) => setTimeout(r, 1200));

  if (EVAL) {
    const res = await send('Runtime.evaluate', { expression: EVAL, awaitPromise: true, returnByValue: true });
    if (res.exceptionDetails) errors.push('EVAL: ' + JSON.stringify(res.exceptionDetails.exception && res.exceptionDetails.exception.description));
    else if (res.result && res.result.value !== undefined) console.log('eval →', JSON.stringify(res.result.value).slice(0, 400));
  }
  await new Promise((r) => setTimeout(r, WAIT));

  let clip;
  if (FULL) {
    const m = await send('Page.getLayoutMetrics');
    clip = { x: 0, y: 0, width: W, height: Math.ceil(m.cssContentSize.height), scale: 1 };
  }
  const shot = await send('Page.captureScreenshot', { format: 'png', clip, captureBeyondViewport: !!FULL });
  fs.writeFileSync(OUT, Buffer.from(shot.data, 'base64'));
  console.log('saved', OUT, fs.statSync(OUT).size, 'bytes');
  if (errors.length) {
    console.log('--- console issues ---');
    for (const e of errors.slice(0, 12)) console.log(e);
  } else console.log('console: clean');

  ws.close();
  chrome.kill();
  process.exit(0);
})().catch((err) => {
  console.error('FAILED:', err.message);
  chrome.kill();
  process.exit(1);
});
