// 四象限视图
import { icon, checkIcon } from '../icons.js';
import { S } from '../store.js';
import { esc } from '../util.js';
import { dateLabel } from '../renderers.js';

const QUADS = [
  { key: 3, cls: 'q1', title: '重要且紧急', sub: '立即去做', color: 'var(--p1)' },
  { key: 2, cls: 'q2', title: '重要不紧急', sub: '计划去做', color: 'var(--p2)' },
  { key: 1, cls: 'q3', title: '紧急不重要', sub: '委托去做', color: 'var(--p3)' },
  { key: 0, cls: 'q4', title: '不重要不紧急', sub: '尽量少做', color: 'var(--text-3)' }
];

export function renderMatrix(container, ctx) {
  const view = ctx.view;
  let tasks;
  if (view.type === 'project') tasks = S.byProject(view.id);
  else if (view.type === 'tag') tasks = S.tasksWithTag(view.id);
  else tasks = S.rootTasks();

  container.innerHTML = `<div class="matrix">
    ${QUADS.map(
      (q) => `<div class="mx-quad ${q.cls}" data-q="${q.key}">
        <div class="mx-head">
          <span class="mx-dot" style="background:${q.color}"></span>
          <span class="mx-title">${q.title}</span>
          <span class="mx-sub">${q.sub}</span>
          <span class="cnt">${tasks.filter((t) => (t.priority || 0) === q.key).length}</span>
        </div>
        <div class="mx-list">
          ${tasks
            .filter((t) => (t.priority || 0) === q.key)
            .map((t) => {
              const dl = dateLabel(t);
              return `<div class="mx-task${t.status === 2 ? ' done' : ''}" draggable="true" data-id="${t.id}">
                <div class="check${t.priority ? ' p' + t.priority : ''}" data-check style="width:15px;height:15px;margin-top:2px">${checkIcon(9)}</div>
                <div class="t">${esc(t.title)}${dl ? `<div class="d">${esc(dl.text)}</div>` : ''}</div>
              </div>`;
            })
            .join('')}
        </div>
      </div>`
    ).join('')}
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
      S.updateTask(id, { priority: +q.dataset.q });
      ctx.refreshAll();
    });
  });
}
