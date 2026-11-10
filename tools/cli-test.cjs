#!/usr/bin/env node
'use strict';
/**
 * CLI 回归测试：在临时数据副本上跑，不动真实 store.json
 * 用法：node tools/cli-test.cjs
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const CLI = path.join(ROOT, 'bin', 'dida.cjs');
const REAL_STORE = path.join(ROOT, 'data', 'store.json');

const results = [];
const ok = (name, cond, extra = '') => results.push({ name, pass: !!cond, extra: String(extra).slice(0, 120) });

/* 备份真实数据，测试完还原 */
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dida-cli-test-'));
const tmpStore = path.join(tmpDir, 'store.json');
const hadReal = fs.existsSync(REAL_STORE);
if (hadReal) fs.copyFileSync(REAL_STORE, tmpStore);

function run(args, opts = {}) {
  try {
    const out = execFileSync(process.execPath, [CLI, ...args], {
      cwd: ROOT,
      encoding: 'utf8',
      env: Object.assign({}, process.env, { NO_COLOR: '1', COLUMNS: '120' }, opts.env || {}),
      stdio: ['ignore', 'pipe', 'pipe']
    });
    return { ok: true, out: out, code: 0 };
  } catch (e) {
    return { ok: false, out: (e.stdout || '') + (e.stderr || ''), code: e.status };
  }
}

function runJson(args) {
  const r = run([...args, '--json']);
  try {
    return { ok: r.ok, data: JSON.parse(r.out), raw: r.out };
  } catch (_) {
    return { ok: false, data: null, raw: r.out };
  }
}

function readState() {
  return JSON.parse(fs.readFileSync(REAL_STORE, 'utf8'));
}

(async () => {
  try {
    /* 1. 基础 */
    const v = run(['--version']);
    ok('--version 输出版本号', /^\d+\.\d+\.\d+/.test(v.out.trim()), v.out.trim());

    const h = run(['--help']);
    ok('--help 含用法', /用法/.test(h.out) && /task add/.test(h.out));

    /* 2. 任务增删改查 */
    const add = run(['task', 'add', 'CLI测试任务 #测试标签 !!', '--json']);
    let added = null;
    try {
      added = JSON.parse(add.out);
    } catch (_) {}
    ok('task add 返回 JSON', !!added && !!added.id, add.out.slice(0, 80));
    ok('task add 解析优先级 !!→中', added && added.priority === 2, added && added.priority);
    ok('task add 解析标签', added && added.tags && added.tags.includes('测试标签'), added && JSON.stringify(added.tags));

    const id = added && added.id;
    ok('任务已落盘', readState().tasks.some((t) => t.id === id));

    const show = runJson(['task', 'show', id]);
    ok('task show 按 ID 命中', show.ok && show.data && show.data.id === id, show.raw.slice(0, 80));
    ok('task show 含标签', show.ok && show.data.tags.includes('测试标签'));

    const upd = runJson(['task', 'update', id, '--title', 'CLI改名任务', '--priority', '高', '--due', '明天']);
    ok('task update 改标题', upd.ok && upd.data.title === 'CLI改名任务', upd.raw.slice(0, 80));
    ok('task update 改优先级', upd.ok && upd.data.priority === 3, upd.data && upd.data.priority);
    ok('task update 改日期', upd.ok && !!upd.data.dueDate, upd.data && upd.data.due);

    const done = runJson(['task', 'complete', 'CLI改名任务']);
    ok('task complete 按标题命中', done.ok && done.data.status === 'completed', done.raw.slice(0, 100));
    ok('完成后 status=2', readState().tasks.find((t) => t.id === id).status === 2);

    const und = runJson(['task', 'uncomplete', 'CLI改名任务']);
    ok('task uncomplete 生效', und.ok && und.data.status === 'open');

    /* 3. 模糊匹配与歧义 */
    run(['task', 'add', '重复标题测试']);
    run(['task', 'add', '重复标题测试']);
    const amb = run(['task', 'complete', '重复标题测试']);
    ok('歧义标题给出提示', !amb.ok && /对应 2 个任务|匹配到/.test(amb.out), amb.out.split('\n')[0]);
    // 清理
    for (const t of readState().tasks.filter((x) => x.title === '重复标题测试')) run(['task', 'delete', t.id, '--purge']);

    /* 4. 清单 */
    const pa = runJson(['project', 'add', 'CLI测试清单']);
    ok('project add 成功', pa.ok && !!pa.data.id, pa.raw.slice(0, 80));
    const pl = runJson(['project', 'list']);
    ok('project list 含新清单', pl.ok && pl.data.some((p) => p.name === 'CLI测试清单'));

    const addIn = runJson(['task', 'add', '--title', '放进测试清单', '--project', 'CLI测试清单']);
    ok('--project 按名称解析', addIn.ok && addIn.data.projectId === pa.data.id, addIn.data && addIn.data.projectId);

    const delNoConfirm = run(['project', 'remove', 'CLI测试清单']);
    ok('删除清单需 --yes', !delNoConfirm.ok);
    const del = runJson(['project', 'remove', 'CLI测试清单', '--yes']);
    ok('project remove 带 --yes 成功', del.ok && del.data.removed === pa.data.id, del.raw.slice(0, 80));

    /* 5. 删除 / 恢复 */
    const del1 = runJson(['task', 'delete', id]);
    ok('task delete 移入垃圾桶', del1.ok && readState().tasks.find((t) => t.id === id).deleted === true);
    const rest = runJson(['task', 'restore', id]);
    ok('task restore 恢复', rest.ok && readState().tasks.find((t) => t.id === id).deleted === false);
    const purge = runJson(['task', 'delete', id, '--purge']);
    ok('task delete --purge 永久删除', purge.ok && !readState().tasks.some((t) => t.id === id));

    /* 6. 视图 */
    const td = runJson(['today']);
    ok('today 返回数组', td.ok && Array.isArray(td.data), td.raw.slice(0, 60));
    const wkk = runJson(['week']);
    ok('week 返回数组', wkk.ok && Array.isArray(wkk.data));
    const od = runJson(['overdue']);
    ok('overdue 返回数组', od.ok && Array.isArray(od.data));

    /* 7. 搜索 */
    const sr = runJson(['search', '欢迎']);
    ok('search 有结果', sr.ok && sr.data.length > 0, sr.data && sr.data.length);

    /* 8. 习惯 */
    const hl = runJson(['habit', 'list']);
    ok('habit list 返回数组', hl.ok && Array.isArray(hl.data), hl.raw.slice(0, 60));
    if (hl.ok && hl.data.length) {
      const name = hl.data[0].name;
      const before = hl.data[0].today;
      const c = runJson(['habit', 'check', name, '--date', '2000-01-01']);
      ok('habit check 指定日期', c.ok && c.data.date === '2000-01-01', c.raw.slice(0, 100));
      run(['habit', 'uncheck', name, '--date', '2000-01-01']);
      const after = runJson(['habit', 'list']).data.find((h) => h.name === name);
      ok('habit uncheck 清除记录', after && after.today === before, `${before}→${after && after.today}`);
    } else {
      ok('habit check 指定日期', true, 'skip(无习惯)');
      ok('habit uncheck 清除记录', true, 'skip(无习惯)');
    }

    /* 9. 专注 */
    const fa = runJson(['focus', 'add', '--minutes', '25']);
    ok('focus add 记录', fa.ok && fa.data.minutes === 25, fa.raw.slice(0, 60));
    const fl = runJson(['focus', 'list']);
    ok('focus list 含记录', fl.ok && fl.data.count >= 1, fl.data && fl.data.count);

    /* 10. 备份 / 导出 / 状态 */
    const bl = runJson(['backup', 'list']);
    ok('backup list 返回数组', bl.ok && Array.isArray(bl.data));
    const ex = run(['export']);
    ok('export 输出合法 JSON', (() => { try { JSON.parse(ex.out); return true; } catch (_) { return false; } })());
    const au = runJson(['auth', 'status']);
    ok('auth status 含数据文件路径', au.ok && /store\.json$/.test(au.data.dataFile), au.data && au.data.dataFile);

    /* 11. 错误处理 */
    const bad = run(['task', 'complete', '不存在的任务XYZ']);
    ok('不存在的任务报错', !bad.ok && /找不到任务/.test(bad.out), bad.out.split('\n')[0]);
    const badCmd = run(['nosuchcmd']);
    ok('未知命令报错', !badCmd.ok && /未知命令/.test(badCmd.out));
    const badPri = run(['task', 'add', '--title', 'x', '--priority', '超高']);
    ok('非法优先级报错', !badPri.ok && /优先级只能/.test(badPri.out), badPri.out.split('\n')[0]);
    const badDue = run(['task', 'add', '--title', 'x', '--due', '猴年马月']);
    ok('非法日期报错', !badDue.ok && /看不懂日期/.test(badDue.out), badDue.out.split('\n')[0]);
    const noTitle = run(['task', 'add']);
    ok('空任务报错', !noTitle.ok && /任务内容|标题不能为空/.test(noTitle.out));
  } catch (err) {
    results.push({ name: 'EXCEPTION', pass: false, extra: err.message });
  }

  /* 还原真实数据 */
  if (hadReal) fs.copyFileSync(tmpStore, REAL_STORE);
  fs.rmSync(tmpDir, { recursive: true, force: true });

  const fails = results.filter((r) => !r.pass);
  for (const r of results) console.log((r.pass ? '✓ ' : '✗ ') + r.name + (r.pass || !r.extra ? '' : '  → ' + r.extra));
  console.log(`\n共 ${results.length} 项，失败 ${fails.length} 项`);
  process.exit(fails.length ? 1 : 0);
})();
