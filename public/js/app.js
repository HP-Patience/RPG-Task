// 主程序：外壳、侧栏、路由、快速添加、快捷键、设置
import { S } from './store.js';
import { icon, checkIcon } from './icons.js';
import {
  esc, $, $$, debounce, startOfDay, addDays, isSameDay, dayKey, fmtDateTime, fmtTime, WEEK_CN,
  PROJECT_COLORS, hexToRgba, beep, pad
} from './util.js';
import { menu, toast, modal, confirmDialog, promptDialog, datePicker, closeMenu, dueChipHtml } from './ui.js';
import { parseQuickAdd, describeParse } from './nlp.js';
import { renderList, collectTasks } from './views/list.js';
import { renderKanban } from './views/kanban.js';
import { renderCalendar } from './views/calendar.js';
import { renderMatrix } from './views/matrix.js';
import { renderPomodoro } from './views/pomodoro.js';
import { renderHabits } from './views/habits.js';
import { renderTimeline } from './views/timeline.js';
import { renderDetail } from './detail.js';
import { taskMenuItems, dateLabel } from './renderers.js';
import { repeatText } from './store.js';

/* ------------------------------- 应用状态 ------------------------------- */
const app = document.getElementById('app');
const sidebarEl = document.getElementById('sidebar');
const navEl = document.getElementById('sb-nav');
const contentEl = document.getElementById('content');
const detailEl = document.getElementById('detail');
const topName = document.getElementById('tb-name');
const topIcon = document.getElementById('tb-icon');
const topCount = document.getElementById('tb-count');
const topActions = document.getElementById('tb-actions');
const quickaddEl = document.getElementById('quickadd');
const qaInput = document.getElementById('qa-input');
const qaHint = document.getElementById('qa-hint');

const SMART = {
  inbox: { name: '收集箱', ico: 'inbox' },
  today: { name: '今天', ico: 'today' },
  week: { name: '最近 7 天', ico: 'week' },
  calendar: { name: '日历', ico: 'calendar' },
  matrix: { name: '四象限', ico: 'matrix' },
  pomodoro: { name: '番茄专注', ico: 'timer' },
  habits: { name: '习惯打卡', ico: 'habit' },
  completed: { name: '已完成', ico: 'check' },
  trash: { name: '垃圾桶', ico: 'trash' },
  all: { name: '所有任务', ico: 'list' }
};

let view = loadView();
let selectedTaskId = null;
let searchQuery = '';
let collapsedSections = new Set();
let mdPreview = true;
let lastMenuAnchor = null;

function loadView() {
  try {
    const v = JSON.parse(localStorage.getItem('dida.view') || 'null');
    if (v && v.type) return v;
  } catch (_) {}
  return { type: 'smart', id: 'today' };
}

function saveView() {
  try {
    localStorage.setItem('dida.view', JSON.stringify(view));
  } catch (_) {}
}

function viewKey(v = view) {
  return v.type === 'smart' ? 'smart:' + v.id : v.type + ':' + v.id;
}

function getViewMode() {
  const modes = S.settings.viewModes || (S.settings.viewModes = {});
  return modes[viewKey()] || 'list';
}

function setViewMode(m) {
  const modes = S.settings.viewModes || (S.settings.viewModes = {});
  modes[viewKey()] = m;
  S.touch();
}

const ctx = {
  get view() {
    return view;
  },
  get selectedTaskId() {
    return selectedTaskId;
  },
  get searchQuery() {
    return searchQuery;
  },
  get collapsedSections() {
    return collapsedSections;
  },
  set collapsedSections(v) {
    collapsedSections = v;
  },
  get mdPreview() {
    return mdPreview;
  },
  set mdPreview(v) {
    mdPreview = v;
  },
  refresh: () => refreshAll(),
  refreshAll: () => refreshAll(),
  refreshList: () => {
    renderTopbar();
    renderContent();
  },
  openTask: (id, opts = {}) => openTask(id, opts),
  closeTask: () => closeTask(),
  toast: (msg, ico) => toast(msg, ico),
  taskMenu: (id, anchor) => openTaskMenu(id, anchor),
  prioMenu: (id) => openPrioMenu(id),
  moveTaskMenu: (id) => openMoveMenu(id),
  pickDateFor: (id) => openQuickDate(id),
  duplicateTask: (id) => duplicateTask(id),
  purgeTask: (id) => purgeTask(id)
};

/* -------------------------------- 主题 -------------------------------- */
function applyTheme() {
  const t = S.settings.theme || 'light';
  const dark = t === 'dark' || (t === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.body.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.style.setProperty('--accent', S.settings.accent || '#4772FA');
  const btn = document.querySelector('[data-act="theme"]');
  if (btn) btn.innerHTML = icon(dark ? 'sun' : 'moon', 17);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = dark ? '#1f1f1f' : '#ffffff';
}

/* -------------------------------- 侧栏 -------------------------------- */
function renderSidebar() {
  const keepScroll = navEl.scrollTop;
  const counts = {
    inbox: S.byProject(S.inboxId()).length,
    today: S.todayTasks().length,
    week: S.weekTasks().length
  };
  const projects = S.projects();
  const tags = S.tagNames();
  const filters = S.state.filters || [];

  const item = (key, name, ico, count, opts = {}) => {
    const active = viewKey() === key;
    return `<div class="nav-item${active ? ' active' : ''}" data-view="${key}" ${opts.drag ? 'draggable="true"' : ''} ${
      opts.projectId ? `data-pid="${opts.projectId}"` : ''
    }>
      ${ico ? `<span class="nav-ico">${icon(ico, 17)}</span>` : opts.dot ? `<span class="dot" style="background:${opts.dot}"></span>` : ''}
      <span class="nav-name">${esc(name)}</span>
      ${count ? `<span class="nav-count">${count}</span>` : ''}
      ${opts.deletable ? `<button class="icon-btn nav-del" data-del="${opts.projectId || opts.tag || opts.filterId}" style="width:22px;height:22px">${icon('more', 14)}</button>` : ''}
    </div>`;
  };

  navEl.innerHTML = `
    <div class="nav-group">
      ${item('smart:inbox', '收集箱', 'inbox', counts.inbox)}
      ${item('smart:today', '今天', 'today', counts.today)}
      ${item('smart:week', '最近 7 天', 'week', counts.week)}
      ${item('smart:all', '所有', 'list', S.rootTasks().length)}
      ${item('smart:calendar', '日历', 'calendar', 0)}
      ${item('smart:matrix', '四象限', 'matrix', 0)}
      ${item('smart:pomodoro', '番茄专注', 'timer', 0)}
      ${item('smart:habits', '习惯打卡', 'habit', 0)}
    </div>

    <div class="nav-group">
      <div class="nav-group-head"><span class="label">清单</span>
        <button class="icon-btn" data-act="add-project" title="新建清单">${icon('plus', 15)}</button>
      </div>
      ${projects
        .filter((p) => !p.isInbox)
        .map((p) => item('project:' + p.id, p.name, null, S.byProject(p.id).length, { dot: p.color || '#4772FA', drag: true, projectId: p.id, deletable: true }))
        .join('')}
      ${projects.length <= 1 ? `<div style="font-size:12px;color:var(--text-3);padding:6px 10px">还没有清单，点右上角 + 新建</div>` : ''}
    </div>

    ${
      tags.length
        ? `<div class="nav-group">
            <div class="nav-group-head"><span class="label">标签</span></div>
            ${tags
              .map(
                (t) =>
                  `<div class="nav-item${viewKey() === 'tag:' + t ? ' active' : ''}" data-view="tag:${esc(t)}">
                    <span class="tag-hash">#</span><span class="nav-name">${esc(t)}</span>
                    <span class="nav-count">${S.tasksWithTag(t).length}</span>
                  </div>`
              )
              .join('')}
          </div>`
        : ''
    }

    ${
      filters.length
        ? `<div class="nav-group">
            <div class="nav-group-head"><span class="label">过滤器</span>
              <button class="icon-btn" data-act="add-filter" title="新建过滤器">${icon('plus', 15)}</button></div>
            ${filters
              .map(
                (f) =>
                  `<div class="nav-item${viewKey() === 'filter:' + f.id ? ' active' : ''}" data-view="filter:${f.id}">
                    <span class="nav-ico">${icon('filter', 16)}</span>
                    <span class="nav-name">${esc(f.name)}</span>
                    <span class="nav-count">${S.applyFilter(f.id).length}</span>
                    <button class="icon-btn nav-del" data-del-filter="${f.id}" style="width:22px;height:22px">${icon('more', 14)}</button>
                  </div>`
              )
              .join('')}
          </div>`
        : ''
    }

    <div class="nav-group" style="margin-top:14px">
      ${item('smart:completed', '已完成', 'check', 0)}
      ${item('smart:trash', '垃圾桶', 'trash', 0)}
    </div>`;

  // 视图切换
  navEl.querySelectorAll('.nav-item[data-view]').forEach((node) => {
    node.addEventListener('click', (e) => {
      if (e.target.closest('[data-del]') || e.target.closest('[data-del-filter]')) return;
      const key = node.dataset.view;
      const [type, ...rest] = key.split(':');
      const id = rest.join(':');
      setView({ type, id });
    });
    node.addEventListener('contextmenu', (e) => {
      const pid = node.dataset.pid;
      if (!pid) return;
      e.preventDefault();
      openProjectMenu(pid, { getBoundingClientRect: () => new DOMRect(e.clientX, e.clientY, 0, 0) });
    });
  });

  navEl.querySelectorAll('[data-del]').forEach((btn) =>
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openProjectMenu(btn.dataset.del, btn);
    })
  );
  navEl.querySelectorAll('[data-del-filter]').forEach((btn) =>
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = btn.dataset.delFilter;
      menu(btn, [
        { label: '编辑过滤器', icon: 'edit', onClick: () => editFilter(id) },
        {
          label: '删除',
          icon: 'trash',
          danger: true,
          onClick: async () => {
            if (await confirmDialog({ title: '删除过滤器', message: '确定删除这个过滤器？', danger: true, okText: '删除' })) {
              S.removeFilter(id);
              refreshAll();
            }
          }
        }
      ]);
    })
  );

  navEl.querySelector('[data-act="add-project"]')?.addEventListener('click', () => newProjectDialog());
  navEl.querySelector('[data-act="add-filter"]')?.addEventListener('click', () => editFilter(null));

  // 清单拖拽排序
  let dragPid = null;
  navEl.querySelectorAll('.nav-item[data-pid]').forEach((node) => {
    node.addEventListener('dragstart', (e) => {
      dragPid = node.dataset.pid;
      e.dataTransfer.effectAllowed = 'move';
    });
    node.addEventListener('dragover', (e) => {
      e.preventDefault();
      node.classList.add('drag-over');
    });
    node.addEventListener('dragleave', () => node.classList.remove('drag-over'));
    node.addEventListener('drop', (e) => {
      e.preventDefault();
      node.classList.remove('drag-over');
      if (dragPid && dragPid !== node.dataset.pid) {
        S.reorderProjects(dragPid, node.dataset.pid);
        renderSidebar();
      }
    });
  });

  navEl.scrollTop = keepScroll;
  document.getElementById('sb-username').textContent = S.settings.userName || '我';
  document.getElementById('avatar').textContent = (S.settings.userName || '我').slice(0, 1);
}

/* -------------------------------- 顶栏 -------------------------------- */
function currentMeta() {
  if (view.type === 'smart') return SMART[view.id] || { name: '任务', ico: 'list' };
  if (view.type === 'project') {
    const p = S.project(view.id);
    return { name: p ? p.name : '清单', ico: null, color: p ? p.color : null };
  }
  if (view.type === 'tag') return { name: '#' + view.id, ico: 'tag' };
  if (view.type === 'filter') {
    const f = S.state.filters.find((x) => x.id === view.id);
    return { name: f ? f.name : '过滤器', ico: 'filter' };
  }
  return { name: '任务', ico: 'list' };
}

function renderTopbar() {
  const meta = currentMeta();
  topName.textContent = meta.name;
  topIcon.innerHTML = meta.ico ? icon(meta.ico, 18) : meta.color ? `<span class="dot" style="background:${meta.color};margin:0"></span>` : '';

  const listish = !(view.type === 'smart' && ['calendar', 'matrix', 'pomodoro', 'habits'].includes(view.id));
  if (listish) {
    const n = view.type === 'smart' && view.id === 'completed' ? S.completedTasks().length
      : view.type === 'smart' && view.id === 'trash' ? S.trashTasks().length
      : collectTasks(view, ctx).length;
    topCount.textContent = n ? n + ' 项任务' : '';
  } else {
    topCount.textContent = '';
  }

  const sortLabels = { smart: '智能排序', due: '按日期', priority: '按优先级', created: '按创建时间', title: '按标题', manual: '手动排序' };
  const actions = [];
  if (listish) {
    actions.push(`<button class="icon-btn" data-act="sort" title="排序">${icon('sort', 17)}</button>`);
    actions.push(
      `<button class="icon-btn${S.settings.showCompleted ? ' active' : ''}" data-act="toggle-done" title="显示/隐藏已完成">${icon('check', 17)}</button>`
    );
    if (view.type === 'project' || view.type === 'smart' || view.type === 'tag' || view.type === 'filter') {
      const mode = getViewMode();
      actions.push(`<span class="tb-sep"></span>`);
      actions.push(`<button class="icon-btn${mode === 'list' ? ' active' : ''}" data-act="mode-list" title="列表视图">${icon('list', 17)}</button>`);
      actions.push(`<button class="icon-btn${mode === 'kanban' ? ' active' : ''}" data-act="mode-kanban" title="看板视图">${icon('kanban', 17)}</button>`);
      actions.push(`<button class="icon-btn${mode === 'timeline' ? ' active' : ''}" data-act="mode-timeline" title="时间线视图">${icon('week', 17)}</button>`);
    }
    actions.push(`<span class="tb-sep"></span>`);
    actions.push(`<button class="icon-btn" data-act="more" title="更多">${icon('more', 17)}</button>`);
  }
  topActions.innerHTML = actions.join('');

  topActions.querySelector('[data-act="sort"]')?.addEventListener('click', (e) => {
    const cur = S.settings.sortMode || 'smart';
    menu(
      e.currentTarget,
      Object.entries(sortLabels).map(([k, label]) => ({
        label,
        icon: 'sort',
        checked: cur === k,
        onClick: () => {
          S.settings.sortMode = k;
          S.touch();
          renderContent();
        }
      }))
    );
  });
  topActions.querySelector('[data-act="toggle-done"]')?.addEventListener('click', () => {
    S.settings.showCompleted = !S.settings.showCompleted;
    S.touch();
    renderTopbar();
    renderContent();
  });
  topActions.querySelector('[data-act="mode-list"]')?.addEventListener('click', () => {
    setViewMode('list');
    renderTopbar();
    renderContent();
  });
  topActions.querySelector('[data-act="mode-kanban"]')?.addEventListener('click', () => {
    setViewMode('kanban');
    renderTopbar();
    renderContent();
  });
  topActions.querySelector('[data-act="mode-timeline"]')?.addEventListener('click', () => {
    setViewMode('timeline');
    renderTopbar();
    renderContent();
  });
  topActions.querySelector('[data-act="more"]')?.addEventListener('click', (e) => openViewMenu(e.currentTarget));

  // 快捷添加栏
  const hideQa = view.type === 'smart' && ['calendar', 'matrix', 'pomodoro', 'habits', 'trash'].includes(view.id);
  quickaddEl.classList.toggle('hidden', hideQa);
  const ph = view.type === 'smart' && view.id === 'completed' ? '在收集箱中添加任务' : '添加任务，按 Enter 保存';
  qaInput.placeholder = ph;
}

function openViewMenu(anchor) {
  const items = [];
  if (view.type === 'project') {
    const p = S.project(view.id);
    items.push({ label: '重命名清单', icon: 'edit', onClick: () => renameProject(p) });
    items.push({ label: '更改颜色', icon: 'star', onClick: () => colorPicker(anchor, p.color, (c) => { S.updateProject(p.id, { color: c }); refreshAll(); }) });
    items.push({ sep: true });
    items.push({ label: '排序方式…', icon: 'sort', onClick: () => toast('使用顶部排序按钮调整') });
    items.push({ sep: true });
    items.push({
      label: '删除清单',
      icon: 'trash',
      danger: true,
      onClick: async () => {
        if (await confirmDialog({ title: '删除清单', message: `删除「${p.name}」？其中的任务会移入垃圾桶。`, danger: true, okText: '删除' })) {
          S.removeProject(p.id);
          setView({ type: 'smart', id: 'today' });
        }
      }
    });
  } else if (view.type === 'smart' && view.id === 'completed') {
    items.push({
      label: '清除全部已完成',
      icon: 'trash',
      danger: true,
      onClick: async () => {
        if (await confirmDialog({ title: '清除已完成', message: '将永久删除所有已完成任务，确定吗？', danger: true, okText: '清除' })) {
          S.state.tasks = S.state.tasks.filter((t) => t.status !== 2);
          S.touch();
          refreshAll();
        }
      }
    });
  } else if (view.type === 'smart' && view.id === 'trash') {
    items.push({
      label: '清空垃圾桶',
      icon: 'trash',
      danger: true,
      onClick: async () => {
        if (await confirmDialog({ title: '清空垃圾桶', message: '将永久删除垃圾桶中的任务，确定吗？', danger: true, okText: '清空' })) {
          S.state.tasks = S.state.tasks.filter((t) => !t.deleted);
          S.touch();
          refreshAll();
        }
      }
    });
  } else {
    items.push({ label: '新建清单', icon: 'plus', onClick: () => newProjectDialog() });
    items.push({ label: '新建过滤器', icon: 'filter', onClick: () => editFilter(null) });
    items.push({ sep: true });
    items.push({ label: '设置', icon: 'settings', onClick: () => openSettings() });
  }
  menu(anchor, items, { align: 'right' });
}

/* -------------------------------- 内容 -------------------------------- */
function renderContent() {
  contentEl.innerHTML = '';
  const mode = getViewMode();
  if (view.type === 'smart' && view.id === 'calendar') return renderCalendar(contentEl, ctx);
  if (view.type === 'smart' && view.id === 'matrix') return renderMatrix(contentEl, ctx);
  if (view.type === 'smart' && view.id === 'pomodoro') return renderPomodoro(contentEl, ctx);
  if (view.type === 'smart' && view.id === 'habits') return renderHabits(contentEl, ctx);
  if (mode === 'kanban') return renderKanban(contentEl, ctx);
  if (mode === 'timeline') return renderTimeline(contentEl, ctx);
  return renderList(contentEl, ctx);
}

function refreshAll() {
  renderSidebar();
  renderTopbar();
  renderContent();
  renderDetail(detailEl, ctx);
}

function setView(v) {
  view = v;
  searchQuery = '';
  saveView();
  if (v.type === 'smart' && ['calendar', 'matrix', 'pomodoro', 'habits'].includes(v.id)) {
    selectedTaskId = null;
  }
  refreshAll();
}

function openTask(id, opts = {}) {
  selectedTaskId = id;
  mdPreview = true;
  renderDetail(detailEl, ctx);
  contentEl.querySelectorAll('.task-row.selected').forEach((r) => r.classList.remove('selected'));
  contentEl.querySelector(`.task-row[data-id="${id}"]`)?.classList.add('selected');
  if (opts.focusTitle) {
    setTimeout(() => {
      const ta = detailEl.querySelector('.dt-title');
      if (ta) {
        ta.focus();
        ta.select();
      }
    }, 40);
  }
}

function closeTask() {
  selectedTaskId = null;
  detailEl.classList.add('hidden');
  detailEl.innerHTML = '';
  contentEl.querySelectorAll('.task-row.selected').forEach((r) => r.classList.remove('selected'));
}

/* ------------------------------ 任务菜单 ------------------------------ */
function openTaskMenu(id, anchor) {
  lastMenuAnchor = anchor;
  menu(anchor, taskMenuItems(id, ctx), { align: 'right' });
}

function openPrioMenu(id) {
  const t = S.task(id);
  const a = lastMenuAnchor;
  setTimeout(() => {
    menu(a, [
      { label: '高优先级', icon: 'flag', checked: t.priority === 3, onClick: () => { S.updateTask(id, { priority: 3 }); refreshAll(); } },
      { label: '中优先级', icon: 'flag', checked: t.priority === 2, onClick: () => { S.updateTask(id, { priority: 2 }); refreshAll(); } },
      { label: '低优先级', icon: 'flag', checked: t.priority === 1, onClick: () => { S.updateTask(id, { priority: 1 }); refreshAll(); } },
      { label: '无优先级', icon: 'minus', checked: t.priority === 0, onClick: () => { S.updateTask(id, { priority: 0 }); refreshAll(); } }
    ]);
  }, 0);
}

function openMoveMenu(id) {
  const t = S.task(id);
  const a = lastMenuAnchor;
  setTimeout(() => {
    menu(a, S.projects().map((p) => ({
      label: p.name,
      icon: 'folder',
      checked: p.id === t.projectId,
      onClick: () => {
        S.moveToProject(id, p.id);
        refreshAll();
      }
    })));
  }, 0);
}

function openQuickDate(id) {
  const t = S.task(id);
  const a = lastMenuAnchor;
  setTimeout(() => {
    datePicker(a, {
      value: t.dueDate,
      allDay: t.allDay,
      onPick: (ts, allDay) => {
        S.updateTask(id, { dueDate: ts, allDay });
        refreshAll();
      }
    });
  }, 0);
}

function duplicateTask(id) {
  const t = S.task(id);
  if (!t) return;
  const copy = S.addTask(
    Object.assign({}, t, {
      id: undefined,
      title: t.title + '（副本）',
      status: 0,
      completedTime: null,
      createdTime: Date.now(),
      modifiedTime: Date.now()
    })
  );
  delete copy.id;
  refreshAll();
  toast('已复制任务');
}

async function purgeTask(id) {
  if (await confirmDialog({ title: '彻底删除', message: '该任务将被永久删除，无法恢复。', danger: true, okText: '删除' })) {
    S.purgeTask(id);
    if (selectedTaskId === id) closeTask();
    refreshAll();
  }
}

/* ------------------------------ 快速添加 ------------------------------ */
function currentProjectId() {
  if (view.type === 'project') return view.id;
  return S.inboxId();
}

qaInput.addEventListener('input', () => {
  const p = parseQuickAdd(qaInput.value);
  const bits = describeParse(p);
  qaHint.innerHTML = bits.map((b) => `<span class="chip ${b.cls}">${esc(b.text)}</span>`).join('');
});

qaInput.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    qaInput.value = '';
    qaHint.innerHTML = '';
    qaInput.blur();
    return;
  }
  if (e.key === 'Enter') {
    e.preventDefault();
    const raw = qaInput.value.trim();
    if (!raw) return;
    const p = parseQuickAdd(raw);
    let projectId = currentProjectId();
    if (p.projectName) {
      const found = S.projects().find((x) => x.name === p.projectName || x.name.includes(p.projectName));
      if (found) projectId = found.id;
    }
    let dueDate = p.dueDate;
    let allDay = p.allDay;
    if (!dueDate) {
      if (view.type === 'smart' && view.id === 'today') {
        dueDate = startOfDay().getTime();
        allDay = true;
      } else if (view.type === 'smart' && view.id === 'week') {
        dueDate = startOfDay().getTime();
        allDay = true;
      }
    }
    for (const g of p.tags) S.addTag(g);
    const t = S.addTask({
      title: p.title || raw,
      projectId,
      priority: p.priority,
      dueDate,
      allDay,
      repeat: p.repeat,
      tags: p.tags,
      startDate: dueDate
    });
    qaInput.value = '';
    qaHint.innerHTML = '';
    refreshAll();
    if (e.ctrlKey || e.metaKey) openTask(t.id, { focusTitle: true });
    qaInput.focus();
  }
});

/* ------------------------------ 全局快捷键 ---------------------------- */
const isTyping = (el) => el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);

document.addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey;

  // Alt+Shift+A 聚焦快速添加
  if (e.altKey && e.shiftKey && (e.key === 'A' || e.key === 'a')) {
    e.preventDefault();
    quickaddEl.classList.remove('hidden');
    qaInput.focus();
    return;
  }
  // Ctrl+K 指令菜单
  if (mod && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    openPalette();
    return;
  }
  // Ctrl+F 搜索
  if (mod && e.key.toLowerCase() === 'f') {
    e.preventDefault();
    openSearch();
    return;
  }
  if (mod && e.key.toLowerCase() === 's') {
    e.preventDefault();
    S.save().then(() => toast('已保存'));
    return;
  }
  if (e.key === 'Escape') {
    if (!document.getElementById('palette').classList.contains('hidden')) return closePalette();
    if (document.querySelector('.search-panel')) return closeSearch();
    if (document.getElementById('modal-root').children.length) return;
    if (selectedTaskId) return closeTask();
    return;
  }
  if (isTyping(document.activeElement)) return;
  if (mod || e.altKey) return;

  const k = e.key.toLowerCase();
  if (k === 't') setView({ type: 'smart', id: 'today' });
  else if (k === 'i') setView({ type: 'smart', id: 'inbox' });
  else if (k === 'w') setView({ type: 'smart', id: 'week' });
  else if (k === 'c') setView({ type: 'smart', id: 'calendar' });
  else if (k === 'q') {
    quickaddEl.classList.remove('hidden');
    qaInput.focus();
  } else if (k === '/') {
    e.preventDefault();
    openSearch();
  } else if (k === 'delete' || k === 'backspace') {
    if (selectedTaskId) {
      S.removeTask(selectedTaskId);
      closeTask();
      refreshAll();
    }
  }
});

/* ------------------------------ 指令菜单 ------------------------------ */
let paletteItems = [];
let paletteIndex = 0;

function openPalette() {
  const box = document.getElementById('palette');
  box.classList.remove('hidden');
  box.innerHTML = `<input class="palette-input" placeholder="搜索任务、清单，或输入指令…" />
    <div class="palette-list"></div>`;
  const input = box.querySelector('input');
  input.focus();
  const render = (q = '') => {
    paletteItems = buildPalette(q);
    paletteIndex = 0;
    const list = box.querySelector('.palette-list');
    if (!paletteItems.length) {
      list.innerHTML = `<div class="palette-empty">没有匹配项</div>`;
      return;
    }
    list.innerHTML = paletteItems
      .map(
        (it, i) => `<div class="palette-item${i === 0 ? ' on' : ''}" data-i="${i}">
        <span class="pi-ico">${icon(it.icon || 'list', 16)}</span>
        <span>${esc(it.label)}</span>
        <span class="pi-hint">${esc(it.hint || '')}</span>
      </div>`
      )
      .join('');
    list.querySelectorAll('.palette-item').forEach((node) =>
      node.addEventListener('click', () => {
        const it = paletteItems[+node.dataset.i];
        closePalette();
        it.run();
      })
    );
  };
  input.addEventListener('input', () => render(input.value.trim()));
  input.addEventListener('keydown', (e) => {
    const list = box.querySelector('.palette-list');
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      paletteIndex = Math.min(paletteItems.length - 1, paletteIndex + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      paletteIndex = Math.max(0, paletteIndex - 1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const it = paletteItems[paletteIndex];
      if (it) {
        closePalette();
        it.run();
      }
      return;
    } else if (e.key === 'Escape') {
      return closePalette();
    } else return;
    list.querySelectorAll('.palette-item').forEach((n, i) => n.classList.toggle('on', i === paletteIndex));
    list.querySelector('.palette-item.on')?.scrollIntoView({ block: 'nearest' });
  });
  render('');
}

function closePalette() {
  document.getElementById('palette').classList.add('hidden');
  document.getElementById('palette').innerHTML = '';
}

function buildPalette(q) {
  const items = [];
  const addView = (id, label, ico) =>
    items.push({ label, icon: ico, hint: '前往', run: () => setView({ type: 'smart', id }) });
  addView('today', '今天', 'today');
  addView('inbox', '收集箱', 'inbox');
  addView('week', '最近 7 天', 'week');
  addView('calendar', '日历', 'calendar');
  addView('matrix', '四象限', 'matrix');
  addView('pomodoro', '番茄专注', 'timer');
  addView('habits', '习惯打卡', 'habit');
  items.push({ label: '新建任务', icon: 'plus', hint: 'Alt+Shift+A', run: () => { quickaddEl.classList.remove('hidden'); qaInput.focus(); } });
  items.push({ label: '新建清单', icon: 'folder', run: () => newProjectDialog() });
  items.push({ label: '新建习惯', icon: 'habit', run: () => setView({ type: 'smart', id: 'habits' }) });
  items.push({ label: '设置', icon: 'settings', run: () => openSettings() });
  items.push({ label: '切换主题', icon: 'moon', run: () => toggleTheme() });

  for (const p of S.projects()) items.push({ label: p.name, icon: 'folder', hint: '清单', run: () => setView({ type: 'project', id: p.id }) });

  if (q) {
    const ql = q.toLowerCase();
    const tasks = S.rootTasks().filter((t) => t.title.toLowerCase().includes(ql)).slice(0, 8);
    for (const t of tasks) {
      items.push({
        label: t.title,
        icon: 'check',
        hint: t.dueDate ? dateLabel(t).text : '任务',
        run: () => openTask(t.id)
      });
    }
  }
  if (!q) return items.slice(0, 12);
  return items.filter((it) => it.label.toLowerCase().includes(q.toLowerCase()) || (it.hint || '').includes(q));
}

/* -------------------------------- 搜索 -------------------------------- */
function openSearch() {
  if (document.querySelector('.search-panel')) return;
  const panel = document.createElement('div');
  panel.className = 'search-panel';
  panel.innerHTML = `<div class="overlay" style="position:fixed"></div>
    <div class="search-box">
      <div class="search-head">${icon('search', 17)}<input placeholder="搜索任务、清单、标签…" /><button class="icon-btn" data-close>${icon('close', 17)}</button></div>
      <div class="search-body"></div>
    </div>`;
  document.body.appendChild(panel);
  const input = panel.querySelector('input');
  const body = panel.querySelector('.search-body');
  input.focus();
  const run = (q) => {
    const query = q.trim().toLowerCase();
    if (!query) {
      body.innerHTML = `<div class="palette-empty">输入关键词开始搜索</div>`;
      return;
    }
    const tasks = S.rootTasks(true).filter((t) => (t.title + ' ' + (t.content || '') + ' ' + (t.tags || []).join(' ')).toLowerCase().includes(query));
    const projects = S.projects().filter((p) => p.name.toLowerCase().includes(query));
    const tags = S.tagNames().filter((t) => t.toLowerCase().includes(query));
    let html = '';
    if (projects.length) {
      html += `<div class="search-group">清单</div>`;
      html += projects
        .map((p) => `<div class="palette-item" data-proj="${p.id}"><span class="pi-ico">${icon('folder', 16)}</span>${esc(p.name)}<span class="pi-hint">${S.byProject(p.id).length} 项</span></div>`)
        .join('');
    }
    if (tags.length) {
      html += `<div class="search-group">标签</div>`;
      html += tags
        .map((t) => `<div class="palette-item" data-tag="${esc(t)}"><span class="pi-ico">${icon('tag', 16)}</span>#${esc(t)}<span class="pi-hint">${S.tasksWithTag(t).length} 项</span></div>`)
        .join('');
    }
    html += `<div class="search-group">任务（${tasks.length}）</div>`;
    html += tasks.length
      ? tasks
          .map((t) => {
            const dl = t.dueDate ? dateLabel(t) : null;
            const proj = S.project(t.projectId);
            return `<div class="palette-item" data-task="${t.id}">
              <span class="pi-ico" style="color:${t.status === 2 ? 'var(--text-3)' : 'var(--text-2)'}">${icon(t.status === 2 ? 'check' : 'list', 16)}</span>
              <span style="${t.status === 2 ? 'text-decoration:line-through;color:var(--text-3)' : ''}">${esc(t.title)}</span>
              <span class="pi-hint">${esc(proj ? proj.name : '')}${dl ? ' · ' + esc(dl.text) : ''}</span>
            </div>`;
          })
          .join('')
      : `<div class="palette-empty">没有匹配的任务</div>`;
    body.innerHTML = html;
    body.querySelectorAll('[data-task]').forEach((n) =>
      n.addEventListener('click', () => {
        const id = n.dataset.task;
        closeSearch();
        const t = S.task(id);
        if (t) setView({ type: 'project', id: t.projectId });
        setTimeout(() => openTask(id), 30);
      })
    );
    body.querySelectorAll('[data-proj]').forEach((n) => n.addEventListener('click', () => { closeSearch(); setView({ type: 'project', id: n.dataset.proj }); }));
    body.querySelectorAll('[data-tag]').forEach((n) => n.addEventListener('click', () => { closeSearch(); setView({ type: 'tag', id: n.dataset.tag }); }));
  };
  input.addEventListener('input', () => run(input.value));
  panel.querySelector('[data-close]').addEventListener('click', closeSearch);
  panel.querySelector('.overlay').addEventListener('mousedown', closeSearch);
  panel.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeSearch();
  });
  run('');
}

function closeSearch() {
  document.querySelector('.search-panel')?.remove();
}

/* ------------------------------ 清单操作 ------------------------------ */
function newProjectDialog() {
  let color = PROJECT_COLORS[Math.floor(Math.random() * PROJECT_COLORS.length)];
  const m = modal({
    title: '新建清单',
    width: 420,
    body: `<div class="field"><label>名称</label><input class="input" id="p-name" placeholder="例如：工作、读书、购物" /></div>
      <div class="field"><label>颜色</label><div class="swatches" id="p-colors">
        ${PROJECT_COLORS.map((c) => `<span class="swatch" data-c="${c}" style="background:${c}"></span>`).join('')}
      </div></div>`,
    footer: `<button class="btn" data-cancel>取消</button><button class="btn primary" data-save>创建</button>`
  });
  const paint = () => m.box.querySelectorAll('.swatch').forEach((b) => (b.style.borderColor = b.dataset.c === color ? 'var(--text)' : 'transparent'));
  m.box.querySelectorAll('.swatch').forEach((b) => b.addEventListener('click', () => { color = b.dataset.c; paint(); }));
  paint();
  const input = m.box.querySelector('#p-name');
  input.focus();
  const save = () => {
    const name = input.value.trim();
    if (!name) return;
    const p = S.addProject(name, color);
    m.close();
    setView({ type: 'project', id: p.id });
  };
  m.box.querySelector('[data-save]').onclick = save;
  m.box.querySelector('[data-cancel]').onclick = () => m.close();
  input.addEventListener('keydown', (e) => e.key === 'Enter' && save());
}

function openProjectMenu(pid, anchor) {
  const p = S.project(pid);
  if (!p) return;
  menu(
    anchor,
    [
      { label: '重命名', icon: 'edit', onClick: () => renameProject(p) },
      { label: '更改颜色', icon: 'star', onClick: () => colorPicker(anchor, p.color, (c) => { S.updateProject(p.id, { color: c }); refreshAll(); }) },
      { sep: true },
      {
        label: '删除清单',
        icon: 'trash',
        danger: true,
        onClick: async () => {
          if (await confirmDialog({ title: '删除清单', message: `删除「${p.name}」？其中的任务会移入垃圾桶。`, danger: true, okText: '删除' })) {
            S.removeProject(p.id);
            if (view.type === 'project' && view.id === p.id) setView({ type: 'smart', id: 'today' });
            else refreshAll();
          }
        }
      }
    ],
    { align: 'right' }
  );
}

async function renameProject(p) {
  const name = await promptDialog({ title: '重命名清单', value: p.name });
  if (!name) return;
  S.updateProject(p.id, { name });
  refreshAll();
}

function colorPicker(anchor, current, onPick) {
  const box = menu(anchor, []);
  box.innerHTML = `<div class="menu-label">选择颜色</div><div class="swatches" style="padding:6px 9px 10px;max-width:180px">
    ${PROJECT_COLORS.map((c) => `<span class="swatch" data-c="${c}" style="background:${c};${c === current ? 'border-color:var(--text)' : ''}"></span>`).join('')}
  </div>`;
  box.querySelectorAll('.swatch').forEach((b) =>
    b.addEventListener('click', () => {
      closeMenu();
      onPick(b.dataset.c);
    })
  );
}

function toggleTheme() {
  const cur = S.settings.theme || 'light';
  S.settings.theme = cur === 'dark' ? 'light' : 'dark';
  S.touch();
  applyTheme();
}

/* ------------------------------ 过滤器 ------------------------------ */
function editFilter(id) {
  const f = id ? S.state.filters.find((x) => x.id === id) : null;
  const rule = f ? f.rule : { priorities: [], tags: [], range: 'any', keyword: '' };
  const m = modal({
    title: f ? '编辑过滤器' : '新建过滤器',
    width: 460,
    body: `<div class="field"><label>名称</label><input class="input" id="f-name" value="${esc(f ? f.name : '')}" placeholder="例如：重要且未安排" /></div>
      <div class="field"><label>优先级</label><div class="row" id="f-prio">
        ${[3, 2, 1, 0].map((p) => `<button class="btn" data-p="${p}" style="height:28px">${['无', '低', '中', '高'][p]}</button>`).join('')}
      </div></div>
      <div class="field"><label>日期范围</label><select class="select" id="f-range" style="width:100%">
        <option value="any">不限</option><option value="today">今天（含逾期）</option><option value="week">最近 7 天</option>
        <option value="overdue">已逾期</option><option value="nodate">未安排日期</option>
      </select></div>
      <div class="field"><label>关键词</label><input class="input" id="f-kw" value="${esc(rule.keyword || '')}" placeholder="标题或备注包含" /></div>`,
    footer: `<button class="btn" data-cancel>取消</button><button class="btn primary" data-save>保存</button>`
  });
  const prios = new Set(rule.priorities || []);
  const paint = () => m.box.querySelectorAll('[data-p]').forEach((b) => {
    const on = prios.has(+b.dataset.p);
    b.style.background = on ? 'var(--accent)' : '';
    b.style.color = on ? '#fff' : '';
  });
  m.box.querySelectorAll('[data-p]').forEach((b) =>
    b.addEventListener('click', () => {
      const p = +b.dataset.p;
      if (prios.has(p)) prios.delete(p);
      else prios.add(p);
      paint();
    })
  );
  paint();
  m.box.querySelector('#f-range').value = rule.range || 'any';
  m.box.querySelector('[data-cancel]').onclick = () => m.close();
  m.box.querySelector('[data-save]').onclick = () => {
    const name = m.box.querySelector('#f-name').value.trim() || '未命名过滤器';
    const payload = {
      name,
      rule: {
        priorities: Array.from(prios),
        tags: rule.tags || [],
        range: m.box.querySelector('#f-range').value,
        keyword: m.box.querySelector('#f-kw').value.trim()
      }
    };
    if (f) S.updateFilter(f.id, payload);
    else {
      const nf = S.addFilter(name, payload.rule);
      m.close();
      setView({ type: 'filter', id: nf.id });
      return;
    }
    m.close();
    refreshAll();
  };
}

/* -------------------------------- 设置 -------------------------------- */
function openSettings() {
  const c = S.settings.pomo;
  const m = modal({
    title: '设置',
    width: 560,
    body: `<div class="settings-section">
        <h3>外观</h3>
        <div class="setting-row"><div class="label">主题</div>
          <div class="seg" id="s-theme">
            ${[['light', '浅色'], ['dark', '深色'], ['auto', '跟随系统']].map(([k, l]) => `<button data-t="${k}" class="${S.settings.theme === k ? 'on' : ''}">${l}</button>`).join('')}
          </div>
        </div>
        <div class="setting-row"><div class="label">强调色</div>
          <div class="swatches" id="s-accent">${PROJECT_COLORS.map((x) => `<span class="swatch" data-c="${x}" style="background:${x};${x === S.settings.accent ? 'border-color:var(--text)' : ''}"></span>`).join('')}</div>
        </div>
        <div class="setting-row"><div class="label">显示已完成任务<div class="desc">在列表中展示已完成分组</div></div>
          <div class="switch ${S.settings.showCompleted ? 'on' : ''}" id="s-showdone" style="cursor:pointer"></div>
        </div>
      </div>

      <div class="settings-section">
        <h3>番茄专注</h3>
        <div class="setting-row"><div class="label">专注时长（分钟）</div><input class="input" id="s-focus" type="number" min="1" max="180" value="${c.focus}" style="width:80px" /></div>
        <div class="setting-row"><div class="label">短休息（分钟）</div><input class="input" id="s-short" type="number" min="1" max="60" value="${c.short}" style="width:80px" /></div>
        <div class="setting-row"><div class="label">长休息（分钟）</div><input class="input" id="s-long" type="number" min="1" max="120" value="${c.long}" style="width:80px" /></div>
        <div class="setting-row"><div class="label">每几个番茄后长休息</div><input class="input" id="s-every" type="number" min="1" max="12" value="${c.longEvery}" style="width:80px" /></div>
        <div class="setting-row"><div class="label">每日目标（个）</div><input class="input" id="s-goal" type="number" min="1" max="30" value="${c.dailyGoal}" style="width:80px" /></div>
        <div class="setting-row"><div class="label">完成时提示音</div><div class="switch ${c.sound ? 'on' : ''}" id="s-sound" style="cursor:pointer"></div></div>
      </div>

      <div class="settings-section">
        <h3>数据</h3>
        <div class="setting-row"><div class="label">导出备份<div class="desc">下载完整 JSON 数据</div></div>
          <a class="btn" href="/api/export">导出</a></div>
        <div class="setting-row"><div class="label">导入备份<div class="desc">选择之前导出的 JSON 文件</div></div>
          <button class="btn" id="s-import">导入</button></div>
        <div class="setting-row"><div class="label">历史备份<div class="desc">每次保存都会在本机留一份快照</div></div>
          <button class="btn" id="s-backups">查看</button></div>
        <div class="setting-row"><div class="label">数据位置</div><span style="font-size:11.5px;color:var(--text-3)">open_dida\\data\\store.json</span></div>
      </div>

      <div class="settings-section">
        <h3>快捷键</h3>
        <div class="setting-row"><div class="label">快速添加任务</div><span class="kbd">Alt + Shift + A</span></div>
        <div class="setting-row"><div class="label">指令菜单</div><span class="kbd">Ctrl + K</span></div>
        <div class="setting-row"><div class="label">搜索</div><span class="kbd">Ctrl + F</span></div>
        <div class="setting-row"><div class="label">今天 / 收集箱 / 最近7天</div><span class="kbd">T / I / W</span></div>
        <div class="setting-row"><div class="label">删除选中任务</div><span class="kbd">Delete</span></div>
      </div>`,
    footer: `<button class="btn primary" data-close2>完成</button>`
  });

  m.box.querySelectorAll('#s-theme button').forEach((b) =>
    b.addEventListener('click', () => {
      S.settings.theme = b.dataset.t;
      S.touch();
      applyTheme();
      m.box.querySelectorAll('#s-theme button').forEach((x) => x.classList.toggle('on', x === b));
    })
  );
  m.box.querySelectorAll('#s-accent .swatch').forEach((b) =>
    b.addEventListener('click', () => {
      S.settings.accent = b.dataset.c;
      S.touch();
      applyTheme();
      m.box.querySelectorAll('#s-accent .swatch').forEach((x) => (x.style.borderColor = x === b ? 'var(--text)' : 'transparent'));
    })
  );
  m.box.querySelector('#s-showdone').addEventListener('click', (e) => {
    S.settings.showCompleted = !S.settings.showCompleted;
    e.currentTarget.classList.toggle('on', S.settings.showCompleted);
    S.touch();
  });
  m.box.querySelector('#s-sound').addEventListener('click', (e) => {
    S.settings.pomo.sound = !S.settings.pomo.sound;
    e.currentTarget.classList.toggle('on', S.settings.pomo.sound);
    S.touch();
  });
  for (const [id, key] of [['#s-focus', 'focus'], ['#s-short', 'short'], ['#s-long', 'long'], ['#s-every', 'longEvery'], ['#s-goal', 'dailyGoal']]) {
    m.box.querySelector(id).addEventListener('change', (e) => {
      S.settings.pomo[key] = Math.max(1, parseInt(e.target.value, 10) || 1);
      S.touch();
    });
  }
  m.box.querySelector('#s-import').addEventListener('click', () => importBackup());
  m.box.querySelector('#s-backups').addEventListener('click', () => listBackups());
  m.box.querySelector('[data-close2]').onclick = () => {
    m.close();
    refreshAll();
  };
}

function importBackup() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json,application/json';
  input.onchange = async () => {
    const file = input.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      if (!data.tasks || !data.projects) throw new Error('文件格式不正确');
      if (!(await confirmDialog({ title: '导入数据', message: '导入会覆盖当前全部数据（系统会保留自动备份）。确定继续？', okText: '导入' }))) return;
      S.state = data;
      S.migrate();
      await S.save();
      refreshAll();
      applyTheme();
      toast('导入完成');
    } catch (err) {
      toast('导入失败：' + err.message, 'info');
    }
  };
  input.click();
}

async function listBackups() {
  const res = await fetch('/api/backups');
  const { backups } = await res.json();
  const m = modal({
    title: '历史备份',
    width: 480,
    body: `<div style="max-height:360px;overflow:auto">${
      backups.length
        ? backups
            .map(
              (b) => `<div class="setting-row" style="font-size:12.5px">
                <div class="label">${esc(new Date(b.time).toLocaleString('zh-CN'))}<div class="desc">${(b.size / 1024).toFixed(1)} KB</div></div>
                <button class="btn" data-restore="${esc(b.name)}">恢复</button>
              </div>`
            )
            .join('')
        : '<div style="padding:20px;text-align:center;color:var(--text-3)">暂无备份</div>'
    }</div>`,
    footer: `<button class="btn" data-close3>关闭</button>`
  });
  m.box.querySelector('[data-close3]').onclick = () => m.close();
  m.box.querySelectorAll('[data-restore]').forEach((b) =>
    b.addEventListener('click', async () => {
      if (!(await confirmDialog({ title: '恢复备份', message: '当前数据会被替换为所选备份，确定吗？', okText: '恢复' }))) return;
      const r = await fetch('/api/backups/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: b.dataset.restore })
      });
      const data = await r.json();
      if (data.ok) {
        S.state = data.state;
        S.migrate();
        m.close();
        refreshAll();
        toast('已恢复备份');
      }
    })
  );
}

/* ------------------------------ 提醒检查 ------------------------------ */
const firedReminders = new Set(JSON.parse(localStorage.getItem('dida.fired') || '[]'));

function checkReminders() {
  const now = Date.now();
  let changed = false;
  for (const t of S.tasks()) {
    for (const r of t.reminders || []) {
      if (!r.at) continue;
      const key = t.id + ':' + r.at;
      if (r.at <= now && now - r.at < 3600000 && !firedReminders.has(key)) {
        firedReminders.add(key);
        changed = true;
        notifyTask(t);
      }
    }
  }
  if (changed) {
    try {
      localStorage.setItem('dida.fired', JSON.stringify(Array.from(firedReminders).slice(-200)));
    } catch (_) {}
  }
}

function notifyTask(t) {
  toast('提醒：' + t.title, 'bell', 5000);
  beep('alert');
  if (window.Notification && Notification.permission === 'granted') {
    const n = new Notification('滴答清单 · 提醒', { body: t.title, silent: true });
    n.onclick = () => {
      window.focus();
      openTask(t.id);
    };
  }
}

/* -------------------------------- 启动 -------------------------------- */
async function boot() {
  await S.init();
  applyTheme();  renderSidebar();
  renderTopbar();
  renderContent();
  renderDetail(detailEl, ctx);

  document.querySelector('[data-act="search"]').innerHTML = icon('search', 17);
  document.querySelector('[data-act="collapse"]').innerHTML = icon('collapse', 17);
  document.querySelector('[data-act="settings"]').innerHTML = icon('settings', 17);
  document.querySelector('[data-act="about"]').innerHTML = icon('info', 17);
  document.querySelector('[data-act="search"]').addEventListener('click', openSearch);
  document.querySelector('[data-act="collapse"]').addEventListener('click', () => app.classList.toggle('sidebar-collapsed'));
  document.querySelector('[data-act="theme"]').addEventListener('click', toggleTheme);
  document.querySelector('[data-act="settings"]').addEventListener('click', openSettings);
  document.querySelector('[data-act="about"]').addEventListener('click', () =>
    modal({
      title: '关于',
      width: 420,
      body: `<div style="font-size:13px;line-height:22px;color:var(--text-2)">
        <div style="font-size:15px;font-weight:600;color:var(--text);margin-bottom:6px">滴答清单 · 个人版</div>
        <div>本地运行的任务管理工具，数据全部保存在本机 <code>data/store.json</code>。</div>
        <div style="margin-top:10px">清单 ${S.state.projects.length} 个 · 任务 ${S.tasksAll().length} 条 · 习惯 ${S.state.habits.length} 个</div>
        <div style="margin-top:10px;color:var(--text-3)">按 Ctrl+K 打开指令菜单，Alt+Shift+A 快速添加任务。</div>
      </div>`,
      footer: `<button class="btn primary" data-close4>知道了</button>`
    })
  );

  window.addEventListener('beforeunload', () => S.flush());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') S.flush();
  });
  S.on('save-error', () => toast('保存失败，请检查本地服务是否在运行', 'info'));

  if (window.Notification && Notification.permission === 'default') {
    setTimeout(() => Notification.requestPermission().catch(() => {}), 4000);
  }
  setInterval(checkReminders, 20000);
  setTimeout(checkReminders, 1500);

  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (S.settings.theme === 'auto') applyTheme();
  });

  // 便于调试与自动化：window.DIDA
  window.DIDA = {
    S,
    setView,
    openTask,
    closeTask,
    refreshAll,
    openSettings,
    openPalette,
    openSearch,
    toggleTheme,
    get view() {
      return view;
    }
  };
}

boot().catch((err) => {
  console.error(err);
  document.body.innerHTML = `<div style="padding:40px;font-family:system-ui">
    <h2>加载失败</h2><pre style="color:#c00">${esc(err.message)}</pre>
    <p>请确认本地服务已启动（双击「启动滴答.cmd」）。</p></div>`;
});
