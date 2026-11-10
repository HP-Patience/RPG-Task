// 竞态测试主程序：走 CDP，模拟"界面已加载 → CLI 写入 → 界面保存"
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn, execFileSync } = require('child_process');

const CHROME = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright', 'chromium_headless_shell-1223', 'chrome-headless-shell-win64', 'chrome-headless-shell.exe');
const PORT = 9800 + Math.floor(Math.random() * 150);
const ROOT = path.join(__dirname, '..');
const CLI = path.join(ROOT, 'bin', 'dida.cjs');

const get = (p) => new Promise((res, rej) => {
  const r = http.get({ host: '127.0.0.1', port: PORT, path: p }, (s) => { let d = ''; s.on('data', (c) => (d += c)); s.on('end', () => res(d)); });
  r.on('error', rej); r.setTimeout(5000, () => r.destroy(new Error('t')));
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const chrome = spawn(CHROME, [
    `--remote-debugging-port=${PORT}`, '--window-size=1280,820', '--disable-gpu', '--no-sandbox',
    '--no-first-run', '--user-data-dir=' + path.join(require('os').tmpdir(), 'race-' + PORT), 'about:blank'
  ], { stdio: 'ignore' });

  let ok = false;
  for (let i = 0; i < 40; i++) {
    try {
      const l = JSON.parse(await get('/json/list'));
      if (l && l.length) { ok = true; break; }
    } catch (_) {}
    await sleep(300);
  }
  if (!ok) throw new Error('chrome 未就绪');

  const list = JSON.parse(await get('/json/list'));
  const page = list.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = () => j(new Error('ws')); });
  let id = 0; const pend = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { const { res, rej } = pend.get(m.id); pend.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); } };
  const send = (me, p = {}) => new Promise((res, rej) => { const mid = ++id; pend.set(mid, { res, rej }); ws.send(JSON.stringify({ id: mid, method: me, params: p })); });
  await send('Runtime.enable');
  await send('Page.enable');
  const ev = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true });
    if (r.exceptionDetails) return { __err: r.exceptionDetails.exception?.description || 'err' };
    return r.result.value;
  };

  await send('Page.navigate', { url: 'http://127.0.0.1:7799/' });
  await sleep(2200);

  // 1. 确认界面已加载基线
  const loaded = await ev(`(()=>{const S=window.DIDA.S;return {tasks:S.state.tasks.length,hasBase:!!S.base}})()`);
  console.log('界面已加载:', JSON.stringify(loaded));

  // 2. 界面做一个修改（会触发 350ms 后保存）
  const mine = await ev(`(()=>{const S=window.DIDA.S;const t=S.addTask({title:'界面侧任务RACE',projectId:S.inboxId()});S.touch();return t.id})()`);
  console.log('界面新增:', mine);

  // 3. 立刻用 CLI 写入另一条（模拟外部入口）
  const cliOut = execFileSync(process.execPath, [CLI, 'task', 'add', 'CLI侧任务RACE', '--json'], { cwd: ROOT, encoding: 'utf8', env: Object.assign({}, process.env, { NO_COLOR: '1' }) });
  const cliTask = JSON.parse(cliOut);
  console.log('CLI 新增:', cliTask.id);

  // 4. 等界面保存完成
  await sleep(1600);

  // 5. 从磁盘检查两条都在
  const after = await ev(`fetch('/api/state',{cache:'no-store'}).then(r=>r.json()).then(s=>({cli:s.tasks.some(t=>/CLI侧任务RACE/.test(t.title)),mine:s.tasks.some(t=>/界面侧任务RACE/.test(t.title)),total:s.tasks.length}))`);
  console.log('保存后:', JSON.stringify(after));

  const pass = after && after.cli === true && after.mine === true;
  console.log(pass ? '✓ 竞态测试通过：两边写入都保留了' : '✗ 竞态测试失败：有写入被覆盖');

  // 清理
  await ev(`fetch('/api/state',{cache:'no-store'}).then(r=>r.json()).then(s=>{s.tasks=s.tasks.filter(t=>!/RACE/.test(t.title));return fetch('/api/state',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(s)})})`);

  ws.close();
  chrome.kill();
  process.exit(pass ? 0 : 1);
})().catch((e) => { console.error('ERR', e.message); process.exit(1); });
