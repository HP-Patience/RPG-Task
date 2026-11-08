// 日历视图（月）
import { icon } from '../icons.js';
import { S } from '../store.js';
import { esc, startOfDay, addDays, addMonths, isSameDay, dayKey, weekStartDate, WEEK_CN } from '../util.js';

let cursor = null; // 当前显示月份的第一天

export function renderCalendar(container, ctx) {
  const today = startOfDay();
  if (!cursor) cursor = new Date(today.getFullYear(), today.getMonth(), 1);
  const view = ctx.view;
  let tasks;
  if (view.type === 'project') tasks = S.byProject(view.id);
  else if (view.type === 'tag') tasks = S.tasksWithTag(view.id);
  else tasks = S.rootTasks();

  const byDay = new Map();
  for (const t of tasks) {
    if (!t.dueDate) continue;
    const k = dayKey(t.dueDate);
    if (!byDay.has(k)) byDay.set(k, []);
    byDay.get(k).push(t);
  }

  const gridStart = weekStartDate(new Date(cursor.getFullYear(), cursor.getMonth(), 1), 1);
  const cells = [];
  for (let i = 0; i < 42; i++) cells.push(addDays(gridStart, i));
  const lastRowStart = cells[35];
  const needSix = lastRowStart.getMonth() === cursor.getMonth();
  const shown = needSix ? cells : cells.slice(0, 35);

  container.innerHTML = `<div class="cal-wrap">
    <div class="cal-head">
      <div class="month">${cursor.getFullYear()} 年 ${cursor.getMonth() + 1} 月</div>
      <button class="icon-btn" data-nav="-1">${icon('chevronLeft', 16)}</button>
      <button class="icon-btn" data-nav="1">${icon('chevronRight', 16)}</button>
      <button class="btn" data-today style="height:28px;padding:0 10px">今天</button>
      <span class="spacer"></span>
      <span style="font-size:11.5px;color:var(--text-3)">拖动任务可改期</span>
    </div>
    <div class="cal-week">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<span>周${WEEK_CN[d]}</span>`).join('')}</div>
    <div class="cal-grid">
      ${shown
        .map((d) => {
          const k = dayKey(d);
          const list = (byDay.get(k) || []).slice().sort((a, b) => (a.dueDate || 0) - (b.dueDate || 0));
          const other = d.getMonth() !== cursor.getMonth();
          return `<div class="cal-cell${other ? ' other' : ''}${isSameDay(d, today) ? ' today' : ''}" data-day="${k}" data-ts="${d.getTime()}">
            <div class="cal-date">${d.getDate()}</div>
            ${list
              .slice(0, 3)
              .map(
                (t) => `<div class="cal-task${t.status === 2 ? ' done' : ''}${t.priority ? ' p' + t.priority : ''}" draggable="true" data-id="${t.id}" title="${esc(t.title)}">
                  ${t.allDay ? '' : new Date(t.dueDate).getHours().toString().padStart(2, '0') + ':' + new Date(t.dueDate).getMinutes().toString().padStart(2, '0') + ' '}${esc(t.title)}
                </div>`
              )
              .join('')}
            ${list.length > 3 ? `<div class="cal-more">+${list.length - 3} 更多</div>` : ''}
          </div>`;
        })
        .join('')}
    </div>
  </div>`;

  container.querySelectorAll('[data-nav]').forEach((b) =>
    b.addEventListener('click', () => {
      cursor = addMonths(cursor, +b.dataset.nav);
      ctx.refreshList();
    })
  );
  container.querySelector('[data-today]').addEventListener('click', () => {
    cursor = new Date(today.getFullYear(), today.getMonth(), 1);
    ctx.refreshList();
  });

  container.querySelectorAll('.cal-task').forEach((node) => {
    node.addEventListener('click', (e) => {
      e.stopPropagation();
      ctx.openTask(node.dataset.id);
    });
    node.addEventListener('dragstart', (e) => {
      e.dataTransfer.setData('text/task', node.dataset.id);
      node.style.opacity = '0.4';
    });
    node.addEventListener('dragend', () => (node.style.opacity = ''));
  });

  container.querySelectorAll('.cal-cell').forEach((cell) => {
    cell.addEventListener('click', (e) => {
      if (e.target.closest('.cal-task')) return;
      const ts = +cell.dataset.ts;
      const t = S.addTask({ title: '', projectId: ctx.view.type === 'project' ? ctx.view.id : S.inboxId(), dueDate: ts, allDay: true });
      ctx.refreshAll();
      ctx.openTask(t.id, { focusTitle: true });
    });
    cell.addEventListener('dragover', (e) => {
      e.preventDefault();
      cell.classList.add('drop');
    });
    cell.addEventListener('dragleave', () => cell.classList.remove('drop'));
    cell.addEventListener('drop', (e) => {
      e.preventDefault();
      cell.classList.remove('drop');
      const id = e.dataTransfer.getData('text/task');
      const t = S.task(id);
      if (!t) return;
      const target = new Date(+cell.dataset.ts);
      if (!t.allDay && t.dueDate) {
        const old = new Date(t.dueDate);
        target.setHours(old.getHours(), old.getMinutes(), 0, 0);
      }
      S.updateTask(id, { dueDate: target.getTime() });
      ctx.refreshAll();
    });
  });
}
