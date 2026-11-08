/**
 * 从滴答清单（TickTick）桌面版数据库导入数据
 *
 * 用法：
 *   node tools/import-ticktick.js                       # 只预览，不写入
 *   node tools/import-ticktick.js --apply               # 合并到 data/store.json
 *   node tools/import-ticktick.js --apply --replace     # 覆盖现有数据（会先备份）
 *   node tools/import-ticktick.js --db "D:\\path\\TickTick.db"
 *
 * 默认读取 %APPDATA%\Tick_Tick\TickTick.db 的副本（避免占用原库）。
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const args = process.argv.slice(2);
const has = (f) => args.includes('--' + f);
const val = (f, d) => {
  const i = args.indexOf('--' + f);
  return i > -1 ? args[i + 1] : d;
};

const SRC = val('db', path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData/Roaming'), 'Tick_Tick', 'TickTick.db'));
const ROOT = path.join(__dirname, '..');
const STORE = path.join(ROOT, 'data', 'store.json');

if (!fs.existsSync(SRC)) {
  console.error('找不到数据库：', SRC);
  process.exit(1);
}

// 复制一份再读，避免锁库
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dida-import-'));
for (const suffix of ['', '-wal', '-shm']) {
  const f = SRC + suffix;
  if (fs.existsSync(f)) fs.copyFileSync(f, path.join(tmpDir, 'TickTick.db' + suffix));
}
const db = new DatabaseSync(path.join(tmpDir, 'TickTick.db'), { readOnly: true });

const rows = (sql) => {
  try {
    return db.prepare(sql).all();
  } catch (err) {
    console.warn('查询失败：', sql, err.message);
    return [];
  }
};

const WEEK = { MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6, SU: 0 };

function parseRRule(flag) {
  if (!flag) return null;
  const m = /FREQ=([A-Z]+)/.exec(flag);
  if (!m) return null;
  const freq = m[1];
  const interval = +((/INTERVAL=(\d+)/.exec(flag) || [])[1] || 1);
  const byDayRaw = (/BYDAY=([A-Z,]+)/.exec(flag) || [])[1];
  const byDay = byDayRaw ? byDayRaw.split(',').map((d) => WEEK[d.replace(/[^A-Z]/g, '')]).filter((x) => x !== undefined) : [];
  const rule = { freq, interval };
  if (byDay.length) rule.byDay = byDay;
  if (freq === 'WEEKLY' && byDay.length === 5 && byDay.join() === '1,2,3,4,5') return { freq: 'WEEKDAY' };
  return rule;
}

function toMs(v, allDay) {
  if (!v) return null;
  if (typeof v === 'number') return v;
  const s = String(v).trim();
  if (/^\d{10,}$/.test(s)) return +s;
  // 形如 2026-11-08T10:00:00.000+0800 / 2026-11-08 10:00:00
  const norm = s.replace(' ', 'T').replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
  const d = new Date(norm);
  if (isNaN(d)) return null;
  if (allDay) {
    d.setHours(0, 0, 0, 0);
  }
  return d.getTime();
}

const projects = rows('select * from ProjectModel where delete_status is null or delete_status=0 order by sortOrder');
const tasks = rows('select * from TaskModel');
const details = rows('select * from TaskDetailItemModel');
const tags = rows('select * from TagModel');

const outProjects = [];
const idMap = new Map();
let inboxId = 'inbox';

for (const p of projects) {
  const isInbox = !!(p.Isinbox || /^inbox/i.test(p.id || ''));
  const pid = isInbox ? 'inbox' : p.id;
  if (isInbox) inboxId = pid;
  idMap.set(p.id, pid);
  outProjects.push({
    id: pid,
    name: p.name || (isInbox ? '收集箱' : '未命名清单'),
    color: isInbox ? '' : (p.color || '#4772FA'),
    isInbox,
    viewMode: p.viewMode === 'kanban' ? 'kanban' : 'list',
    sortOrder: Number(p.sortOrder || 0) || outProjects.length * 1000,
    closed: !!p.closed
  });
}
if (!outProjects.some((p) => p.isInbox)) outProjects.unshift({ id: 'inbox', name: '收集箱', color: '', isInbox: true, viewMode: 'list', sortOrder: 0, closed: false });

const tagSet = new Map();
for (const t of tags) if (t.name) tagSet.set(t.name, t.color || '#8a8f99');

const subtasksByTask = new Map();
for (const d of details) {
  const key = d.TaskServerId || d.TaskId;
  if (!key) continue;
  if (!subtasksByTask.has(key)) subtasksByTask.set(key, []);
  subtasksByTask.get(key).push(d);
}

const outTasks = [];
for (const t of tasks) {
  if (!t.id) continue;
  const projectId = idMap.get(t.projectId) || (String(t.projectId || '').startsWith('inbox') ? inboxId : inboxId);
  const allDay = t.isAllDay !== 0;
  const due = toMs(t.dueDate, allDay);
  const tagList = String(t.tag || '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);
  for (const g of tagList) if (!tagSet.has(g)) tagSet.set(g, '#8a8f99');
  outTasks.push({
    id: t.id,
    projectId,
    parentId: null,
    title: t.title || '',
    content: t.content || '',
    priority: Number(t.priority || 0),
    status: Number(t.status) === 2 ? 2 : 0,
    allDay,
    startDate: toMs(t.startDate, allDay),
    dueDate: due,
    repeat: parseRRule(t.repeatFlag),
    reminders: [],
    tags: tagList,
    sortOrder: Number(t.sortOrder || 0) || outTasks.length * 1000,
    createdTime: toMs(t.createdTime, false) || Date.now(),
    modifiedTime: toMs(t.modifiedTime, false) || Date.now(),
    completedTime: Number(t.status) === 2 ? toMs(t.completedTime, false) || Date.now() : null,
    deleted: Number(t.deleted) === 1,
    pinnedTime: t.pinnedTime ? 1 : null
  });
}

// 子任务
for (const t of outTasks) {
  const kids = subtasksByTask.get(t.id) || [];
  kids.forEach((k, i) => {
    if (!k.title) return;
    outTasks.push({
      id: (k.id || t.id + '-sub' + i) + '',
      projectId: t.projectId,
      parentId: t.id,
      title: k.title,
      content: '',
      priority: 0,
      status: Number(k.status) === 2 ? 2 : 0,
      allDay: true,
      startDate: null,
      dueDate: null,
      repeat: null,
      reminders: [],
      tags: [],
      sortOrder: (i + 1) * 1000,
      createdTime: t.createdTime,
      modifiedTime: t.modifiedTime,
      completedTime: Number(k.status) === 2 ? toMs(k.completedTime, false) || Date.now() : null,
      deleted: false,
      pinnedTime: null
    });
  });
}

const outTags = Array.from(tagSet.entries()).map(([name, color], i) => ({ id: 'g' + i, name, color }));

console.log('读取自：', SRC);
console.log('清单', outProjects.length, '· 任务', outTasks.filter((t) => !t.parentId).length, '· 子任务', outTasks.filter((t) => t.parentId).length, '· 标签', outTags.length);
for (const p of outProjects) {
  const n = outTasks.filter((t) => t.projectId === p.id && !t.parentId).length;
  console.log('  -', p.name, n + ' 项');
}

if (!has('apply')) {
  const preview = path.join(ROOT, 'data', 'import-preview.json');
  fs.writeFileSync(preview, JSON.stringify({ projects: outProjects, tasks: outTasks, tags: outTags }, null, 2), 'utf8');
  console.log('\n预览已写入', preview, '（加 --apply 才会合并到 store.json）');
  process.exit(0);
}

let state;
if (fs.existsSync(STORE) && !has('replace')) {
  state = JSON.parse(fs.readFileSync(STORE, 'utf8'));
} else {
  state = {
    schema: 1,
    rev: 0,
    updatedAt: Date.now(),
    settings: {
      theme: 'light', accent: '#4772FA', sidebarWidth: 245, showCompleted: true, weekStart: 1,
      userName: '我', sortMode: 'smart', viewModes: {},
      pomo: { focus: 25, short: 5, long: 15, longEvery: 4, dailyGoal: 4, autoStart: false, sound: true }
    },
    projects: [],
    tasks: [],
    tags: [],
    habits: [],
    pomodoros: [],
    filters: []
  };
}

// 备份
if (fs.existsSync(STORE)) {
  const bak = path.join(ROOT, 'data', `store-before-import-${Date.now()}.json`);
  fs.copyFileSync(STORE, bak);
  console.log('原数据已备份到', bak);
}

if (has('replace')) {
  state.projects = outProjects;
  state.tasks = outTasks;
  state.tags = outTags;
} else {
  const existProjectIds = new Set(state.projects.map((p) => p.id));
  for (const p of outProjects) if (!existProjectIds.has(p.id)) state.projects.push(p);
  const existTaskIds = new Set(state.tasks.map((t) => t.id));
  for (const t of outTasks) if (!existTaskIds.has(t.id)) state.tasks.push(t);
  const existTagNames = new Set(state.tags.map((t) => t.name));
  for (const g of outTags) if (!existTagNames.has(g.name)) state.tags.push(g);
}

state.updatedAt = Date.now();
fs.writeFileSync(STORE, JSON.stringify(state, null, 2), 'utf8');
console.log('\n已写入', STORE, '（刷新页面即可看到）');
