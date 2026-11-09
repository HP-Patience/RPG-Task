// 四象限视图（支持两套规则方案）
import { icon, checkIcon } from '../icons.js';
import { S } from '../store.js';
import { esc, startOfDay, addDays } from '../util.js';
import { dateLabel } from '../renderers.js';
import { menu, modal, toast, promptDialog } from '../ui.js';

const DEFAULT_QUADS = [
  { key: 3, cls: 'q1', title: '重要且紧急', color: 'var(--p1)' },
  { key: 2, cls: 'q2', title: '重要不紧急', color: 'var(--p2)' },
  { key: 1, cls: 'q3', title: '紧急不重要', color: 'var(--p3)' },
  { key: 0, cls: 'q4', title: '不重要不紧急', color: 'var(--text-3)' }
];

function rules() {
  S.settings.matrix = S.settings.matrix || {};
  const m = S.settings.matrix;
  if (!m.rule) m.rule = 'priority'; // priority | time
  if (!m.names) m.names = {};
  return m;
}

/* 按规则判断任务落在哪个象限 */
function quadrantOf(t, rule) {
  if (rule === 'priority') return t.priority || 0;
  // 时间 + 优先级：时间定紧急，优先级定重要
  const today = startOfDay().getTime();
  const soon = addDays(startOfDay(), 2).getTime();
  const urgent = !!t.dueDate && t.dueDate < soon;
  const important = (t.priority || 0) >= 2;
  if (important && urgent) return 3;
  if (important && !urgent) return 2;
  if (!important && urgent) return 1;
  return 0;
}

/* 拖到某象限时，反推该改什么 */
function applyQuadrant(t, target, rule) {
  if (rule === 'priority') {
    S.updateTask(t.id, { priority: target });
    return;
  }
  const patch = {};
  // 重要 → 中/高优先级；紧急 → 今天/明天
  patch.priority = target >= 2 ? (t.priority >= 2 ? t.priority : 2) : (t.priority < 2 ? t.priority : 0);
  if (target === 3) {
    patch.priority = t.priority >= 2 ? t.priority : 3;
    patch.dueDate = todayAt9();
  } else if (target === 2) {
    patch.priority = t.priority >= 2 ? t.priority : 2;
    patch.dueDate = addDays(startOfDay(), 7).getTime();
  } else if (target === 1) {
    patch.priority = t.priority < 2 ? t.priority : 0;
    patch.dueDate = todayAt9();
  } else {
    patch.priority = t.priority < 2 ? t.priority : 0;
    patch.dueDate = addDays(startOfDay(), 14).getTime();
  }
  S.updateTask(t.id, patch);
}

function todayAt9() {
  const d = new Date();
  d.setHours(9, 0, 0, 0);
  return d.getTime();
}

export function renderMatrix(container, ctx) {
  const view = ctx.view;
  const m = rules();
  const rule = m.rule;
  const quads = DEFAULT_QUADS.map((q) => ({ ...q, title: m.names[q.key] || q.title }));

  let tasks;
  if (view.type === 'project') tasks = S.byProject(view.id);
  else if (view.type === 'tag') tasks = S.tasksWithTag(view.id);
  else tasks = S.rootTasks();

  const buckets = { 0: [], 1: [], 2: [], 3: [] };
  for (const t of tasks) buckets[quadrantOf(t, rule)].push(t);

  container.innerHTML = `<div class="matrix">
    ${quads
      .map(
        (q) => `<div class="mx-quad ${q.cls}" data-q="${q.key}">
        <div class="mx-head">
          <span class="mx-dot" style="background:${q.color}"></span>
          <span class="mx-title" style="color:${q.color}">${esc(q.title)}</span>
          <span class="cnt">${buckets[q.key].length}</span>
          <span class="spacer"></span>
          <button class="icon-btn" data-qadd="${q.key}" style="width:26px;height:26px">${icon('plus', 16)}</button>
          <button class="icon-btn" data-qmore="${q.key}" style="width:26px;height:26px">${icon('more', 16)}</button>
        </div>
        <div class="mx-list">
          ${
            buckets[q.key].length
              ? buckets[q.key]
                  .map((t) => {
                    const dl = dateLabel(t);
                    return `<div class="mx-task${t.status === 2 ? ' done' : ''}" draggable="true" data-id="${t.id}">
                      <div class="check${t.priority ? ' p' + t.priority : ''}" data-check style="width:15px;height:15px;margin-top:2px">${checkIcon(9)}</div>
                      <div class="t">${esc(t.title)}${dl ? `<div class="d">${esc(dl.text)}</div>` : ''}</div>
                    </div>`;
                  })
                  .join('')
              : `<div class="mx-empty">没有任务</div>`
          }
        </div>
      </div>`
      )
      .join('')}
  </div>`;

  container.querySelectorAll('.mx-task').forEach((node) => {
    node.querySelector('[data-check]').addEventListener('click', (e) => {
      e.stopPropagation();
      S.toggleTask(node.dataset.id);
      ctx.refreshAll();
    });
    node.addEventListener('click', () => ctx.openTask(node.dataset.id));
    node.addEventListener('dragstart', (e) => {
      e.dataTransfer.setData('text/task', node.dataset.id);
      node.classList.add('dragging');
    });
    node.addEventListener('dragend', () => node.classList.remove('dragging'));
  });

  container.querySelectorAll('[data-qadd]').forEach((b) =>
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      const q = +b.dataset.qadd;
      const t = S.addTask({
        title: '',
        projectId: ctx.view.type === 'project' ? ctx.view.id : S.inboxId(),
        priority: rule === 'priority' ? q : q >= 2 ? 2 : 0,
        dueDate: rule === 'priority' ? null : q % 2 === 1 ? todayAt9() : addDays(startOfDay(), 7).getTime(),
        draft: true
      });
      ctx.refreshAll();
      ctx.openTask(t.id, { focusTitle: true });
    })
  );

  container.querySelectorAll('[data-qmore]').forEach((b) =>
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      const q = +b.dataset.qmore;
      menu(b, [
        {
          label: '编辑象限',
          icon: 'edit',
          onClick: async () => {
            const cur = m.names[q] || DEFAULT_QUADS.find((x) => x.key === q).title;
            const name = await promptDialog({ title: '编辑象限名称', value: cur, placeholder: '象限名称' });
            if (!name) return;
            m.names[q] = name;
            S.touch();
            ctx.refreshAll();
          }
        },
        {
          label: '分组排序',
          icon: 'sort',
          onClick: () => menu(b, [
            { label: '按时间', icon: 'clock', onClick: () => { S.settings.sortMode = 'due'; S.touch(); ctx.refreshAll(); } },
            { label: '按优先级', icon: 'flag', onClick: () => { S.settings.sortMode = 'priority'; S.touch(); ctx.refreshAll(); } },
            { label: '按标题', icon: 'list', onClick: () => { S.settings.sortMode = 'title'; S.touch(); ctx.refreshAll(); } }
          ])
        },
        {
          label: '在此象限新建任务',
          icon: 'plus',
          onClick: () => {
            const t = S.addTask({ title: '', projectId: ctx.view.type === 'project' ? ctx.view.id : S.inboxId(), priority: q, draft: true });
            ctx.refreshAll();
            ctx.openTask(t.id, { focusTitle: true });
          }
        },
        { sep: true },
        {
          label: '清除此象限已完成',
          icon: 'trash',
          danger: true,
          onClick: () => {
            S.state.tasks = S.state.tasks.filter((t) => !(t.status === 2 && quadrantOf(t, rule) === q));
            S.touch();
            ctx.refreshAll();
          }
        }
      ], { align: 'right' });
    })
  );

  container.querySelectorAll('.mx-quad').forEach((q) => {
    q.addEventListener('dragover', (e) => {
      e.preventDefault();
      q.classList.add('drop');
    });
    q.addEventListener('dragleave', () => q.classList.remove('drop'));
    q.addEventListener('drop', (e) => {
      e.preventDefault();
      q.classList.remove('drop');
      const id = e.dataTransfer.getData('text/task');
      if (!id) return;
      const t = S.task(id);
      if (!t) return;
      applyQuadrant(t, +q.dataset.q, rule);
      ctx.refreshAll();
    });
  });
}

/* 四象限设置：规则示例 / 恢复默认 */
export function openMatrixSettings(ctx) {
  const m = rules();
  const box = modal({
    title: '四象限设置',
    width: 480,
    body: `<div class="mx-set">
      <div class="ms-label">规则示例</div>
      <button class="ms-opt ${m.rule === 'priority' ? 'on' : ''}" data-r="priority">
        <div class="ms-h">象限对应任务优先级<span class="ms-radio"></span></div>
        <div class="ms-d">根据任务优先级，将任务显示到不同象限。</div>
      </button>
      <button class="ms-opt ${m.rule === 'time' ? 'on' : ''}" data-r="time">
        <div class="ms-h">象限对应重要程度和紧急程度<span class="ms-radio"></span></div>
        <div class="ms-d">使用优先级判断重要程度，使用任务时间判断紧急程度。</div>
      </button>
    </div>`,
    footer: `<button class="btn" data-reset>恢复默认</button><button class="btn primary" data-ok>完成</button>`
  });
  box.box.querySelectorAll('[data-r]').forEach((b) =>
    b.addEventListener('click', () => {
      m.rule = b.dataset.r;
      S.touch();
      box.box.querySelectorAll('[data-r]').forEach((x) => x.classList.toggle('on', x === b));
      ctx.refreshAll();
    })
  );
  box.box.querySelector('[data-reset]').onclick = () => {
    m.rule = 'priority';
    m.names = {};
    S.touch();
    box.close();
    ctx.refreshAll();
    toast('已恢复默认规则');
  };
  box.box.querySelector('[data-ok]').onclick = () => box.close();
}
