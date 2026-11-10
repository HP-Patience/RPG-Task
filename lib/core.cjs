'use strict';
/**
 * 任务/清单/习惯等业务操作（CLI 与本地服务共用）
 * 语义严格对齐前端 public/js/store.js，避免终端改出来的数据和界面看到的不一致。
 */
const { startOfDay, endOfDay, addDays, isSameDay, dayKey } = require('./date.cjs');
const { readStore, writeStore } = require('./store.cjs');

const uid = (prefix = '') => prefix + Date.now().toString(36).slice(-6) + Math.random().toString(36).slice(2, 7);

/* ------------------------------ 查询 ------------------------------ */
const isVisible = (t) => !t.deleted && String(t.title || '').trim();
const isDone = (t) => t.status === 2;

function projects(st, includeClosed = true) {
  return st.projects.filter((p) => includeClosed || !p.closed).slice().sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
}

function project(st, id) {
  return st.projects.find((p) => p.id === id) || null;
}

/** 按 id / 名称 / 前缀唯一标识一个清单 */
function resolveProject(st, key) {
  if (!key) return null;
  const k = String(key).trim();
  const list = projects(st);
  const lower = k.toLowerCase();
  const byId = list.find((p) => p.id === k);
  if (byId) return byId;
  if (lower === 'inbox' || k === '收集箱') return st.projects.find((p) => p.isInbox) || null;
  const byName = list.find((p) => stripEmoji(p.name) === k || p.name === k);
  if (byName) return byName;
  const fuzzy = list.filter((p) => stripEmoji(p.name).toLowerCase().includes(lower) || p.name.toLowerCase().includes(lower));
  return fuzzy.length === 1 ? fuzzy[0] : null;
}

function stripEmoji(s) {
  return String(s || '').replace(/^[\p{Extended_Pictographic}\uFE0F\u200D\s]+/u, '').trim();
}

function rootTasks(st, includeCompleted = false) {
  return st.tasks.filter((t) => isVisible(t) && !t.parentId && (includeCompleted || !isDone(t)));
}

function findTask(st, idOrKey, projectKey, opts = {}) {
  const k = String(idOrKey || '').trim();
  // 默认只在未删除的任务里找；恢复/彻底删除时要连垃圾桶一起找
  let pool = st.tasks.filter((t) => (opts.includeDeleted ? true : !t.deleted));
  if (projectKey) {
    const p = resolveProject(st, projectKey);
    if (p) pool = pool.filter((t) => t.projectId === p.id);
  }
  const byId = pool.find((t) => t.id === k);
  if (byId) return byId;
  // 支持标题精确匹配，或多个候选时要求唯一
  const byTitle = pool.filter((t) => String(t.title || '').trim() === k);
  if (byTitle.length === 1) return byTitle[0];
  if (byTitle.length > 1) {
    const err = new Error(`标题「${k}」对应 ${byTitle.length} 个任务，请改用任务 ID：\n` + byTitle.map((t) => `  ${t.id}  ${t.title}`).join('\n'));
    err.code = 'AMBIGUOUS';
    throw err;
  }
  const fuzzy = pool.filter((t) => String(t.title || '').toLowerCase().includes(k.toLowerCase()));
  if (fuzzy.length === 1) return fuzzy[0];
  if (fuzzy.length > 1) {
    const err = new Error(`「${k}」匹配到 ${fuzzy.length} 个任务，请写得更具体或改用任务 ID：\n` + fuzzy.slice(0, 10).map((t) => `  ${t.id}  ${t.title}`).join('\n'));
    err.code = 'AMBIGUOUS';
    throw err;
  }
  return null;
}

/* ------------------------------ 任务 ------------------------------ */
function nextSortOrder(st, projectId) {
  const pool = st.tasks.filter((t) => t.projectId === projectId && !t.parentId);
  return pool.reduce((m, t) => Math.max(m, t.sortOrder || 0), 0) + 1000;
}

function addTask(st, partial) {
  const now = Date.now();
  const projectId = partial.projectId || (st.projects.find((p) => p.isInbox) || {}).id || 'inbox';
  const task = Object.assign(
    {
      id: uid('t'),
      projectId,
      parentId: null,
      title: '',
      content: '',
      priority: 0,
      status: 0,
      allDay: true,
      startDate: null,
      dueDate: null,
      repeat: null,
      reminders: [],
      tags: [],
      sortOrder: nextSortOrder(st, projectId),
      createdTime: now,
      modifiedTime: now,
      completedTime: null,
      deleted: false,
      pinnedTime: null
    },
    partial
  );
  st.tasks.push(task);
  return task;
}

function updateTask(st, id, patch) {
  const t = st.tasks.find((x) => x.id === id);
  if (!t) return null;
  Object.assign(t, patch, { modifiedTime: Date.now() });
  return t;
}

function completeTask(st, id) {
  const t = st.tasks.find((x) => x.id === id);
  if (!t) return null;
  if (t.status === 2) return { task: t, alreadyDone: true };
  t.status = 2;
  t.completedTime = Date.now();
  t.modifiedTime = Date.now();
  return { task: t, alreadyDone: false };
}

function uncompleteTask(st, id) {
  const t = st.tasks.find((x) => x.id === id);
  if (!t) return null;
  t.status = 0;
  t.completedTime = null;
  t.modifiedTime = Date.now();
  return t;
}

function deleteTask(st, id) {
  const t = st.tasks.find((x) => x.id === id);
  if (!t) return null;
  t.deleted = true;
  t.modifiedTime = Date.now();
  return t;
}

function restoreTask(st, id) {
  const t = st.tasks.find((x) => x.id === id);
  if (!t) return null;
  t.deleted = false;
  t.modifiedTime = Date.now();
  return t;
}

function purgeTask(st, id) {
  const kids = st.tasks.filter((t) => t.parentId === id).map((t) => t.id);
  const ids = new Set([id, ...kids]);
  const before = st.tasks.length;
  st.tasks = st.tasks.filter((t) => !ids.has(t.id));
  return before - st.tasks.length;
}

function moveTask(st, id, projectId) {
  const t = st.tasks.find((x) => x.id === id);
  if (!t) return null;
  t.projectId = projectId;
  t.sortOrder = nextSortOrder(st, projectId);
  t.modifiedTime = Date.now();
  return t;
}

/* ------------------------------ 清单 ------------------------------ */
function addProject(st, name, color) {
  const max = st.projects.reduce((m, p) => Math.max(m, p.sortOrder || 0), 0);
  const p = {
    id: uid('p'),
    name: name || '新清单',
    color: color || '#4772FA',
    isInbox: false,
    viewMode: 'list',
    sortOrder: max + 1000,
    closed: false
  };
  st.projects.push(p);
  return p;
}

function removeProject(st, id) {
  const p = st.projects.find((x) => x.id === id);
  if (!p) return null;
  if (p.isInbox) {
    const err = new Error('收集箱不能删除');
    err.code = 'INBOX';
    throw err;
  }
  st.projects = st.projects.filter((x) => x.id !== id);
  let n = 0;
  for (const t of st.tasks) {
    if (t.projectId === id && !t.deleted) {
      t.deleted = true;
      t.modifiedTime = Date.now();
      n++;
    }
  }
  return { project: p, deletedTasks: n };
}

/* ------------------------------ 习惯 ------------------------------ */
function addHabit(st, partial) {
  const h = Object.assign(
    {
      id: uid('h'),
      name: '新习惯',
      icon: '⭐',
      color: '#4772FA',
      goal: 1,
      step: 1,
      unit: '次',
      repeatDays: [0, 1, 2, 3, 4, 5, 6],
      checkMode: 'all',
      group: 'anytime',
      records: {},
      createdTime: Date.now(),
      archived: false,
      sortOrder: st.habits.length * 1000,
      encouragement: ''
    },
    partial
  );
  st.habits.push(h);
  return h;
}

function resolveHabit(st, key) {
  const k = String(key || '').trim();
  const byId = st.habits.find((h) => h.id === k);
  if (byId) return byId;
  const exact = st.habits.filter((h) => h.name === k);
  if (exact.length === 1) return exact[0];
  const fuzzy = st.habits.filter((h) => h.name.toLowerCase().includes(k.toLowerCase()));
  if (fuzzy.length === 1) return fuzzy[0];
  if (fuzzy.length > 1) {
    const err = new Error(`「${k}」匹配到多个习惯：\n` + fuzzy.map((h) => `  ${h.id}  ${h.name}`).join('\n'));
    err.code = 'AMBIGUOUS';
    throw err;
  }
  return null;
}

function habitValue(h, key) {
  const v = (h.records || {})[key];
  if (v === true) return h.goal || 1;
  return v || 0;
}

function checkIn(st, habitId, date = new Date(), value = null) {
  const h = st.habits.find((x) => x.id === habitId);
  if (!h) return null;
  const k = dayKey(date);
  h.records = h.records || {};
  const mode = h.checkMode || 'all';
  const goal = h.goal || 1;
  const cur = habitValue(h, k);
  if (mode === 'manual' && value != null) {
    if (value > 0) h.records[k] = value;
    else delete h.records[k];
  } else if (mode === 'auto') {
    const next = cur + (h.step || 1);
    if (next > goal) delete h.records[k];
    else h.records[k] = next;
  } else {
    if (cur) delete h.records[k];
    else h.records[k] = goal;
  }
  const v = habitValue(h, k);
  return { habit: h, date: k, value: v, goal, done: v >= goal };
}

/* ------------------------------ 标签 ------------------------------ */
function addTag(st, name) {
  const n = String(name || '').trim().replace(/^#/, '');
  if (!n) return null;
  let tag = st.tags.find((t) => t.name === n);
  if (!tag) {
    tag = { id: uid('g'), name: n, color: '#8a8f99' };
    st.tags.push(tag);
  }
  return tag;
}

/* ------------------------------ 番茄 ------------------------------ */
function addPomodoro(st, rec) {
  const p = Object.assign({ id: uid('pm'), startTime: Date.now(), duration: 25, type: 'focus', taskId: null, projectId: null, completed: true }, rec);
  st.pomodoros.push(p);
  return p;
}

module.exports = {
  uid,
  isVisible,
  isDone,
  stripEmoji,
  projects,
  project,
  resolveProject,
  rootTasks,
  findTask,
  nextSortOrder,
  addTask,
  updateTask,
  completeTask,
  uncompleteTask,
  deleteTask,
  restoreTask,
  purgeTask,
  moveTask,
  addProject,
  removeProject,
  addHabit,
  resolveHabit,
  habitValue,
  checkIn,
  addTag,
  addPomodoro,
  readStore,
  writeStore,
  startOfDay,
  endOfDay,
  addDays,
  isSameDay,
  dayKey
};
