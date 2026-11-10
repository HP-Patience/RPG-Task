// 四象限视图（对齐官方 dida365 webapp 实测规格）
// 官方结构：matrix-container(底色 #fafafa) > grid(gap16, padding 0 22 16) > 4 张白色圆角12卡片
// 卡片 = quadrant-header(40px) + tasklist(分组头 28px + 40px 任务行)
import { icon } from '../icons.js';
import { S } from '../store.js';
import { esc, startOfDay, addDays, endOfDay, isSameDay, fmtTime } from '../util.js';
import { menu, modal, toast, confirmDialog } from '../ui.js';

/* 官方四象限顺序与配色（computed style 实测） */
const QUADS = [
  { idx: 0, id: 'quadrant1', cls: 'q1', color: '#ff5f68', defTitle: '重要且紧急' },
  { idx: 1, id: 'quadrant2', cls: 'q2', color: '#ffb000', defTitle: '重要不紧急' },
  { idx: 2, id: 'quadrant3', cls: 'q3', color: '#4772fa', defTitle: '不重要但紧急' },
  { idx: 3, id: 'quadrant4', cls: 'q4', color: '#0cce9c', defTitle: '不重要不紧急' }
];

const PRIO_LABEL = { 3: '高', 2: '中', 1: '低', 0: '无' };

/* ------------------------------ 配置读写 ------------------------------ */
function cfg() {
  S.settings.matrix = S.settings.matrix || {};
  const m = S.settings.matrix;
  if (!Array.isArray(m.quads) || m.quads.length !== 4) {
    m.quads = QUADS.map((q) => ({
      name: q.defTitle,
      projectId: 'all',
      date: 'all',
      priority: [3, 2, 1, 0][q.idx]
    }));
  }
  // 兼容旧字段
  if (m.quads.some((q) => q.priority === undefined)) {
    m.quads.forEach((q, i) => {
      if (q.priority === undefined) q.priority = [3, 2, 1, 0][i];
    });
  }
  if (!m.groupBy) m.groupBy = 'time';
  if (!m.sortBy) m.sortBy = 'time';
  if (!m.order) m.order = 'asc';
  if (!Array.isArray(m.collapsed)) m.collapsed = [];
  return m;
}

/* ------------------------------ 象限归属 ------------------------------ */
function dateMatch(t, date) {
  if (date === 'all') return true;
  const todayStart = startOfDay().getTime();
  const todayEnd = endOfDay().getTime();
  const d = t.dueDate;
  if (date === 'nodate') return !d;
  if (!d) return false;
  if (date === 'overdue') return d < todayStart;
  if (date === 'today') return d >= todayStart && d <= todayEnd;
  if (date === 'tomorrow') return isSameDay(d, addDays(new Date(), 1));
  if (date === 'week') {
    return d >= todayStart && d <= endOfDay(addDays(new Date(), 6)).getTime();
  }
  return true;
}

function matchQuad(t, q) {
  if (q.projectId && q.projectId !== 'all' && t.projectId !== q.projectId) return false;
  if (!dateMatch(t, q.date || 'all')) return false;
  if (q.priority !== 'all' && (t.priority || 0) !== Number(q.priority)) return false;
  return true;
}

function quadrantOf(t, m) {
  for (let i = 0; i < 4; i++) if (matchQuad(t, m.quads[i])) return i;
  return -1;
}

/* ------------------------------ 分组 ------------------------------ */
function groupOfTask(t, groupBy) {
  const today = startOfDay();
  const todayStart = today.getTime();
  const todayEnd = endOfDay().getTime();
  if (groupBy === 'project') return 'p:' + (t.projectId || '');
  if (groupBy === 'priority') return 'prio:' + (t.priority || 0);
  if (groupBy === 'tag') return 'tag:' + ((t.tags && t.tags[0]) || '');
  if (groupBy === 'created') {
    const c = startOfDay(new Date(t.createdTime || Date.now()));
    const diff = Math.round((todayStart - c.getTime()) / 86400000);
    if (diff <= 0) return 'c:0';
    if (diff === 1) return 'c:1';
    if (diff < 7) return 'c:2';
    return 'c:3';
  }
  // time
  if (!t.dueDate) return 'nodate';
  if (t.dueDate < todayStart) return 'overdue';
  if (t.dueDate <= todayEnd) return 'today';
  if (isSameDay(t.dueDate, addDays(new Date(), 1))) return 'tomorrow';
  return 'future';
}

const GROUP_TITLE = {
  overdue: '已逾期',
  today: '今天',
  tomorrow: '明天',
  future: '未来',
  nodate: '无日期',
  'c:0': '今天',
  'c:1': '昨天',
  'c:2': '最近一周',
  'c:3': '更早'
};

const GROUP_ORDER = ['overdue', 'today', 'tomorrow', 'future', 'nodate'];

function groupTitle(key) {
  if (GROUP_TITLE[key]) return GROUP_TITLE[key];
  if (key.startsWith('p:')) {
    const p = S.project(key.slice(2));
    return p ? String(p.name).replace(/^\p{Extended_Pictographic}[\uFE0F]?\s*/u, '') : '未分类';
  }
  if (key.startsWith('prio:')) return PRIO_LABEL[Number(key.slice(5))] + '优先级';
  if (key.startsWith('tag:')) return key.slice(4) || '无标签';
  return key;
}

function cmpTasks(m) {
  const by = m.sortBy;
  const dir = m.order === 'desc' ? -1 : 1;
  const dueVal = (t) => (t.dueDate == null ? Number.MAX_SAFE_INTEGER : t.dueDate);
  return (a, b) => {
    let r = 0;
    if (by === 'priority') r = (a.priority || 0) - (b.priority || 0) || dueVal(a) - dueVal(b);
    else if (by === 'title') r = String(a.title).localeCompare(String(b.title), 'zh');
    else if (by === 'created') r = (a.createdTime || 0) - (b.createdTime || 0);
    else r = dueVal(a) - dueVal(b) || (a.createdTime || 0) - (b.createdTime || 0);
    return r * dir;
  };
}

function buildGroups(list, m) {
  const map = new Map();
  for (const t of list) {
    const k = groupOfTask(t, m.groupBy);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(t);
  }
  const keys = [...map.keys()];
  if (m.groupBy === 'time') {
    keys.sort((a, b) => {
      const ia = GROUP_ORDER.indexOf(a);
      const ib = GROUP_ORDER.indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });
  } else if (m.groupBy === 'priority') {
    keys.sort((a, b) => Number(b.split(':')[1]) - Number(a.split(':')[1]));
  } else if (m.groupBy === 'created') {
    keys.sort((a, b) => Number(a.split(':')[1]) - Number(b.split(':')[1]));
  } else {
    keys.sort((a, b) => String(groupTitle(a)).localeCompare(String(groupTitle(b)), 'zh'));
  }
  return keys.map((k) => ({ key: k, title: groupTitle(k), tasks: map.get(k).slice().sort(cmpTasks(m)) }));
}

/* ------------------------------ 任务行 ------------------------------ */
function rowHtml(t, q, m) {
  const done = t.status === 2;
  const proj = S.project(t.projectId);
  const pname = proj ? String(proj.name).replace(/^\p{Extended_Pictographic}[\uFE0F]?\s*/u, '') : '';
  const tips = [];
  if (pname) tips.push(`<span class="mx-tip"><span class="mx-tip-emo">👋</span><span class="mx-tip-name">${esc(pname)}</span></span>`);
  if (t.content && t.content.trim()) tips.push(`<span class="mx-tip mx-tip-note">${icon('note', 14)}</span>`);
  if (t.repeat) tips.push(`<span class="mx-tip mx-tip-note">${icon('repeat', 14)}</span>`);
  if (t.dueDate && m.groupBy !== 'time') {
    const d = new Date(t.dueDate);
    const over = !done && d.getTime() < startOfDay().getTime();
    tips.push(`<span class="mx-tip mx-tip-date${over ? ' over' : ''}">${d.getMonth() + 1}月${d.getDate()}日${t.allDay ? '' : ' ' + fmtTime(d)}</span>`);
  }
  if (t.priority) tips.push(`<span class="mx-tip mx-flag p${t.priority}">${icon('flag', 13)}</span>`);
  return `<div class="mx-task${done ? ' done' : ''}" data-id="${t.id}" draggable="true">
    <span class="mx-check" data-check>
      <span class="mx-cb">${icon('checkbox', 17)}</span>
      <span class="mx-cb-hover">${icon('hover-checkbox', 17)}</span>
    </span>
    <div class="mx-tin">
      <div class="mx-title">${esc(t.title)}</div>
      <div class="mx-tips">${tips.join('')}</div>
      <button class="mx-more" data-more>${icon('more-for-task', 12)}</button>
    </div>
    <span class="mx-sep"></span>
  </div>`;
}

/* ------------------------------ 渲染 ------------------------------ */
export function renderMatrix(container, ctx) {
  const m = cfg();
  const view = ctx.view;

  let tasks;
  if (view.type === 'project') tasks = S.byProject(view.id);
  else if (view.type === 'tag') tasks = S.tasksWithTag(view.id);
  else if (view.type === 'filter') tasks = S.applyFilter(view.id);
  else tasks = S.rootTasks();

  if (ctx.searchQuery) {
    const q = ctx.searchQuery.toLowerCase();
    tasks = tasks.filter((t) => (t.title + ' ' + (t.content || '') + ' ' + (t.tags || []).join(' ')).toLowerCase().includes(q));
  }

  const buckets = [[], [], [], []];
  for (const t of tasks) {
    const qi = quadrantOf(t, m);
    if (qi >= 0) buckets[qi].push(t);
  }

  container.innerHTML = `<div class="matrix"><div class="mx-wrap">
    ${QUADS.map((q) => {
      const list = buckets[q.idx];
      const groups = list.length ? buildGroups(list, m) : [];
      const body = groups.length
        ? groups
            .map((g) => {
              const ck = q.idx + ':' + g.key;
              const closed = m.collapsed.includes(ck);
              return `<div class="mx-group">
                <div class="mx-ghead${closed ? ' closed' : ''}" data-ghead="${ck}">
                  <span class="mx-caret">${icon('thin-triangle-down', 12)}</span>
                  <span class="mx-gtitle">${esc(g.title)}</span>
                  <span class="mx-gcount">${g.tasks.length}</span>
                </div>
                <div class="mx-grows"${closed ? ' hidden' : ''}>${g.tasks.map((t) => rowHtml(t, q, m)).join('')}</div>
              </div>`;
            })
            .join('')
        : `<div class="mx-empty">没有任务</div>`;
      return `<div class="mx-quad ${q.cls}" data-q="${q.idx}">
        <div class="mx-head">
          <div class="mx-head-l">
            <span class="mx-ico" style="color:${q.color}">${icon(q.id + '-icon', 16)}</span>
            <h3 class="mx-qtitle" style="color:${q.color}">${esc(m.quads[q.idx].name || q.defTitle)}</h3>
          </div>
          <div class="mx-head-r">
            <button class="mx-hbtn" data-qadd="${q.idx}" title="在此象限新建任务">${icon('add', 20)}</button>
            <button class="mx-hbtn" data-qmore="${q.idx}" title="更多">${icon('more-titlebar', 20)}</button>
          </div>
        </div>
        <div class="mx-body">${body}</div>
      </div>`;
    }).join('')}
  </div></div>`;

  /* ---- 交互 ---- */
  container.querySelectorAll('.mx-task').forEach((node) => {
    const id = node.dataset.id;
    node.querySelector('[data-check]').addEventListener('click', (e) => {
      e.stopPropagation();
      const res = S.toggleTask(id);
      if (res && res.repeated) toast('已完成，下次：' + new Date(res.next).toLocaleDateString('zh-CN'));
      ctx.refreshAll();
    });
    node.addEventListener('click', (e) => {
      if (e.target.closest('[data-check]') || e.target.closest('[data-more]')) return;
      ctx.openTask(id);
    });
    node.querySelector('[data-more]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      ctx.taskMenu(id, e.currentTarget);
    });
    node.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (ctx.selectedTaskId !== id) ctx.openTask(id);
      ctx.taskMenu(id, { getBoundingClientRect: () => new DOMRect(e.clientX, e.clientY, 0, 0) });
    });
    node.addEventListener('dragstart', (e) => {
      e.dataTransfer.setData('text/task', id);
      e.dataTransfer.effectAllowed = 'move';
      node.classList.add('dragging');
    });
    node.addEventListener('dragend', () => node.classList.remove('dragging'));
  });

  // 分组折叠
  container.querySelectorAll('[data-ghead]').forEach((head) => {
    head.addEventListener('click', () => {
      const ck = head.dataset.ghead;
      const i = m.collapsed.indexOf(ck);
      if (i >= 0) m.collapsed.splice(i, 1);
      else m.collapsed.push(ck);
      S.touch();
      const rows = head.nextElementSibling;
      head.classList.toggle('closed');
      if (rows) rows.hidden = m.collapsed.includes(ck);
    });
  });

  // 象限头：新建 / 更多
  container.querySelectorAll('[data-qadd]').forEach((b) =>
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      createInQuadrant(+b.dataset.qadd, ctx);
    })
  );
  container.querySelectorAll('[data-qmore]').forEach((b) =>
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      quadrantMenu(b, +b.dataset.qmore, ctx);
    })
  );

  // 拖拽到象限
  container.querySelectorAll('.mx-quad').forEach((q) => {
    q.addEventListener('dragover', (e) => {
      e.preventDefault();
      q.classList.add('drop');
    });
    q.addEventListener('dragleave', (e) => {
      if (!q.contains(e.relatedTarget)) q.classList.remove('drop');
    });
    q.addEventListener('drop', (e) => {
      e.preventDefault();
      q.classList.remove('drop');
      const id = e.dataTransfer.getData('text/task');
      if (!id) return;
      const t = S.task(id);
      if (!t) return;
      applyQuadrant(t, +q.dataset.q, ctx);
    });
  });
}

/* 依据目标象限反推出该改哪些字段（默认规则=优先级） */
function applyQuadrant(t, target, ctx) {
  const m = cfg();
  const q = m.quads[target];
  const patch = {};
  if (q.priority !== 'all') patch.priority = Number(q.priority);
  else patch.priority = [3, 2, 1, 0][target];
  if (q.date !== 'all') {
    if (q.date === 'nodate') patch.dueDate = null;
    else if (q.date === 'today') patch.dueDate = startOfDay().getTime();
    else if (q.date === 'tomorrow') patch.dueDate = addDays(startOfDay(), 1).getTime();
  }
  if (q.projectId !== 'all') patch.projectId = q.projectId;
  S.updateTask(t.id, patch);
  ctx.refreshAll();
}

function createInQuadrant(target, ctx) {
  const m = cfg();
  const q = m.quads[target];
  const patch = {
    title: '',
    projectId: viewProjectId(ctx, q),
    priority: q.priority === 'all' ? [3, 2, 1, 0][target] : Number(q.priority),
    draft: true
  };
  if (q.date === 'today') patch.dueDate = startOfDay().getTime();
  else if (q.date === 'tomorrow') patch.dueDate = addDays(startOfDay(), 1).getTime();
  const t = S.addTask(patch);
  ctx.refreshAll();
  ctx.openTask(t.id, { focusTitle: true });
}

function viewProjectId(ctx, q) {
  if (q && q.projectId && q.projectId !== 'all') return q.projectId;
  if (ctx.view.type === 'project') return ctx.view.id;
  return S.inboxId();
}

/* ------------------------------ 象限菜单 ------------------------------ */
function quadrantMenu(anchor, idx, ctx) {
  const m = cfg();
  const curName = m.quads[idx].name;
  const gbLabel = { time: '时间', project: '清单', created: '创建时间', tag: '标签', priority: '优先级' };
  const sbLabel = { time: '时间', created: '创建时间', priority: '优先级', title: '标题' };
  menu(
    anchor,
    [
      { label: '编辑', icon: 'edit', onClick: () => editQuadrant(idx, ctx) },
      {
        label: '分组',
        icon: 'group-by-dueDate',
        hint: gbLabel[m.groupBy] || '时间',
        onClick: null,
        sub: () => [
          { label: '清单', checked: m.groupBy === 'project', onClick: () => setCfg('groupBy', 'project', ctx) },
          { label: '时间', checked: m.groupBy === 'time', onClick: () => setCfg('groupBy', 'time', ctx) },
          { label: '创建时间', checked: m.groupBy === 'created', onClick: () => setCfg('groupBy', 'created', ctx) },
          { label: '标签', checked: m.groupBy === 'tag', onClick: () => setCfg('groupBy', 'tag', ctx) },
          { label: '优先级', checked: m.groupBy === 'priority', onClick: () => setCfg('groupBy', 'priority', ctx) }
        ]
      },
      {
        label: '排序',
        icon: 'sort-by-duedate',
        hint: sbLabel[m.sortBy] || '时间',
        onClick: null,
        sub: () => [
          { label: '时间', checked: m.sortBy === 'time', onClick: () => setCfg('sortBy', 'time', ctx) },
          { label: '创建时间', checked: m.sortBy === 'created', onClick: () => setCfg('sortBy', 'created', ctx) },
          { label: '优先级', checked: m.sortBy === 'priority', onClick: () => setCfg('sortBy', 'priority', ctx) },
          { label: '标题', checked: m.sortBy === 'title', onClick: () => setCfg('sortBy', 'title', ctx) }
        ]
      },
      {
        label: '顺序',
        icon: 'sort-by-priority',
        hint: m.order === 'desc' ? '从新到旧' : '从旧到新',
        onClick: null,
        sub: () => [
          { label: '从旧到新', checked: m.order === 'asc', onClick: () => setCfg('order', 'asc', ctx) },
          { label: '从新到旧', checked: m.order === 'desc', onClick: () => setCfg('order', 'desc', ctx) }
        ]
      }
    ],
    { align: 'right' }
  );
}

function setCfg(key, val, ctx) {
  const m = cfg();
  m[key] = val;
  S.touch();
  ctx.refreshAll();
}

/* ------------------------------ 编辑象限 ------------------------------ */
const DATE_OPTS = [
  ['all', '所有'],
  ['overdue', '已逾期'],
  ['today', '今天'],
  ['tomorrow', '明天'],
  ['week', '最近 7 天'],
  ['nodate', '无日期']
];

function dateLabelOf(v) {
  const f = DATE_OPTS.find((x) => x[0] === v);
  return f ? f[1] : '所有';
}

function editQuadrant(idx, ctx) {
  const m = cfg();
  const q = m.quads[idx];
  const meta = QUADS[idx];
  const projects = S.projects();
  const pName = q.projectId === 'all' ? '所有' : (projects.find((p) => p.id === q.projectId)?.name || '所有').replace(/^\p{Extended_Pictographic}[\uFE0F]?\s*/u, '');

  const box = modal({
    title: '编辑象限',
    width: 558,
    body: `<div class="mx-edit">
      <div class="me-name">
        <span class="me-ico" style="color:${meta.color}">${icon(meta.id + '-icon', 16)}</span>
        <input class="me-input" id="me-name" value="${esc(q.name || meta.defTitle)}" maxlength="20" />
      </div>
      <div class="me-row">
        <span class="me-label">清单</span>
        <button class="me-sel" data-me="project"><span>${esc(pName)}</span>${icon('thin-triangle-down', 12)}</button>
      </div>
      <div class="me-row">
        <span class="me-label">日期</span>
        <button class="me-sel" data-me="date"><span>${dateLabelOf(q.date)}</span>${icon('thin-triangle-down', 12)}</button>
      </div>
      <div class="me-row">
        <span class="me-label">优先级</span>
        <div class="me-prio">
          ${[
            ['all', '所有'],
            [3, '高'],
            [2, '中'],
            [1, '低'],
            [0, '无']
          ]
            .map(
              ([v, l]) =>
                `<button class="me-p${String(v) === String(q.priority) ? ' on' : ''}" data-p="${v}">${l}</button>`
            )
            .join('')}
        </div>
      </div>
    </div>`,
    footer: `<button class="btn" data-reset>恢复默认</button><span style="flex:1"></span><button class="btn" data-cancel>取消</button><button class="btn primary" data-save>保存</button>`
  });

  const $ = (s) => box.box.querySelector(s);

  $('[data-me="project"]').addEventListener('click', (e) => {
    menu(
      e.currentTarget,
      [
        { label: '所有', checked: q.projectId === 'all', onClick: () => { q.projectId = 'all'; $('[data-me="project"] span').textContent = '所有'; } },
        ...projects.map((p) => ({
          label: String(p.name).replace(/^\p{Extended_Pictographic}[\uFE0F]?\s*/u, ''),
          checked: q.projectId === p.id,
          onClick: () => {
            q.projectId = p.id;
            $('[data-me="project"] span').textContent = String(p.name).replace(/^\p{Extended_Pictographic}[\uFE0F]?\s*/u, '');
          }
        }))
      ],
      { align: 'left' }
    );
  });

  $('[data-me="date"]').addEventListener('click', (e) => {
    menu(
      e.currentTarget,
      DATE_OPTS.map(([v, l]) => ({
        label: l,
        checked: q.date === v,
        onClick: () => {
          q.date = v;
          $('[data-me="date"] span').textContent = l;
        }
      })),
      { align: 'left' }
    );
  });

  box.box.querySelectorAll('[data-p]').forEach((b) =>
    b.addEventListener('click', () => {
      const v = b.dataset.p;
      q.priority = v === 'all' ? 'all' : Number(v);
      box.box.querySelectorAll('[data-p]').forEach((x) => x.classList.toggle('on', x === b));
    })
  );

  $('[data-reset]').addEventListener('click', () => {
    q.name = meta.defTitle;
    q.projectId = 'all';
    q.date = 'all';
    q.priority = [3, 2, 1, 0][idx];
    m.collapsed = [];
    S.touch();
    box.close();
    ctx.refreshAll();
    toast('已恢复默认规则');
  });

  $('[data-cancel]').addEventListener('click', () => box.close());
  $('[data-save]').addEventListener('click', () => {
    const name = $('#me-name').value.trim();
    q.name = name || meta.defTitle;
    S.touch();
    box.close();
    ctx.refreshAll();
  });
}

/* 兼容旧入口：顶栏「...」 */
export function openMatrixSettings(ctx) {
  const m = cfg();
  const box = modal({
    title: '四象限设置',
    width: 520,
    body: `<div class="mx-set">
      <div class="ms-label">象限规则</div>
      <p class="ms-d" style="margin:0 0 12px">每个象限由「清单 + 日期 + 优先级」三个条件决定显示哪些任务，点击下方象限可修改。</p>
      ${QUADS.map(
        (q) => `<button class="ms-qrow" data-q="${q.idx}">
          <span class="ms-qico" style="color:${q.color}">${icon(q.id + '-icon', 16)}</span>
          <span class="ms-qname" style="color:${q.color}">${esc(m.quads[q.idx].name || q.defTitle)}</span>
          <span class="ms-qrule">${ruleText(m.quads[q.idx])}</span>
          <span class="ms-qgo">${icon('right-triangle-down', 12)}</span>
        </button>`
      ).join('')}
    </div>`,
    footer: `<button class="btn" data-reset>恢复默认</button><button class="btn primary" data-ok>完成</button>`
  });
  box.box.querySelectorAll('[data-q]').forEach((b) =>
    b.addEventListener('click', () => {
      const i = +b.dataset.q;
      box.close();
      editQuadrant(i, ctx);
    })
  );
  box.box.querySelector('[data-reset]').onclick = () => {
    S.settings.matrix = null;
    cfg();
    S.touch();
    box.close();
    ctx.refreshAll();
    toast('已恢复默认规则');
  };
  box.box.querySelector('[data-ok]').onclick = () => box.close();
}

function ruleText(q) {
  const parts = [];
  if (q.projectId && q.projectId !== 'all') parts.push('清单');
  if (q.date !== 'all') parts.push(dateLabelOf(q.date));
  parts.push(q.priority === 'all' ? '所有优先级' : PRIO_LABEL[Number(q.priority)] + '优先级');
  return parts.join(' · ');
}
