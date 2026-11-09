// 日历：月视图 / 周视图 / 日程视图
import { icon } from '../icons.js';
import { S } from '../store.js';
import {
  esc, startOfDay, addDays, addMonths, isSameDay, dayKey, weekStartDate, WEEK_CN, hexToRgba, fmtTime, pad
} from '../util.js';

let cursor = null;
let mode = 'month';

function tasksFor(view) {
  if (view.type === 'project') return S.byProject(view.id);
  if (view.type === 'tag') return S.tasksWithTag(view.id);
  return S.rootTasks();
}

function colorOf(t) {
  const p = S.project(t.projectId);
  return (p && p.color) || '#4772fa';
}

export function renderCalendar(container, ctx) {
  const today = startOfDay();
  if (!cursor) cursor = new Date(today.getFullYear(), today.getMonth(), 1);
  const tasks = tasksFor(ctx.view);
  const byDay = new Map();
  for (const t of tasks) {
    if (!t.dueDate) continue;
    const k = dayKey(t.dueDate);
    if (!byDay.has(k)) byDay.set(k, []);
    byDay.get(k).push(t);
  }
  for (const list of byDay.values()) list.sort((a, b) => (a.dueDate || 0) - (b.dueDate || 0));

  const head = `<div class="cal-head">
      <div class="month">${mode === 'week' ? weekTitle() : cursor.getFullYear() + ' 年 ' + (cursor.getMonth() + 1) + ' 月'}</div>
      <button class="icon-btn" data-nav="-1">${icon('chevronLeft', 18)}</button>
      <button class="icon-btn" data-nav="1">${icon('chevronRight', 18)}</button>
      <button class="btn" data-today style="height:30px;padding:0 12px">今天</button>
      <span class="spacer"></span>
      <span style="font-size:12px;color:var(--text-3)">拖动任务可改期</span>
    </div>`;

  const switcher = `<div class="cal-switch">
      ${[['year', '年视图', false], ['month', '月视图', true], ['week', '周视图', true], ['day', '日视图', false], ['agenda', '日程视图', true]]
        .map(([k, label, enabled]) => `<button data-mode="${k}" class="${mode === k ? 'on' : ''}" ${enabled ? '' : 'disabled'}>${label}</button>`)
        .join('')}
    </div>`;

  let body;
  if (mode === 'week') body = weekBody(byDay, today);
  else if (mode === 'agenda') body = agendaBody(byDay, today);
  else body = monthBody(byDay, today);
  container.innerHTML = `<div class="cal-wrap">${head}${body}${switcher}</div>`;
  if (mode === 'week') {
    const wk = container.querySelector('.wk');
    if (wk) wk.scrollTop = 8 * 48;
  }

  bind(container, ctx, byDay);
}

function weekTitle() {
  const ws = weekStartDate(cursor, 1);
  const we = addDays(ws, 6);
  return `${ws.getMonth() + 1}月${ws.getDate()}日 - ${we.getMonth() + 1}月${we.getDate()}日`;
}

/* -------------------------------- 月视图 -------------------------------- */
function monthBody(byDay, today) {
  const gridStart = weekStartDate(new Date(cursor.getFullYear(), cursor.getMonth(), 1), 1);
  const cells = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  const shown = cells[35].getMonth() === cursor.getMonth() ? cells : cells.slice(0, 35);

  return `<div class="cal-week">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<span>周${WEEK_CN[d]}</span>`).join('')}</div>
    <div class="cal-grid">
      ${shown
        .map((d) => {
          const k = dayKey(d);
          const list = byDay.get(k) || [];
          const other = d.getMonth() !== cursor.getMonth();
          return `<div class="cal-cell${other ? ' other' : ''}${isSameDay(d, today) ? ' today' : ''}" data-day="${k}" data-ts="${d.getTime()}">
            <div class="cal-date">${d.getDate()}</div>
            ${list.slice(0, 3).map((t) => pill(t)).join('')}
            ${list.length > 3 ? `<div class="cal-more">+${list.length - 3} 更多</div>` : ''}
          </div>`;
        })
        .join('')}
    </div>`;
}

function pill(t) {
  const c = colorOf(t);
  return `<div class="cal-task${t.status === 2 ? ' done' : ''}" draggable="true" data-id="${t.id}" title="${esc(t.title)}" style="background:${hexToRgba(c, 0.16)}">
    <span class="cal-bullet" style="background:${c}"></span>
    <span class="cal-title">${esc(t.title)}</span>
    ${t.allDay ? '' : `<span class="cal-time">${fmtTime(t.dueDate)}</span>`}
  </div>`;
}

/* -------------------------------- 周视图 -------------------------------- */
function weekBody(byDay, today) {
  const ws = weekStartDate(cursor, 1);
  const days = Array.from({ length: 7 }, (_, i) => addDays(ws, i));
  const HOUR = 48;
  const allDay = days.map((d) => (byDay.get(dayKey(d)) || []).filter((t) => t.allDay));
  const timed = days.map((d) => (byDay.get(dayKey(d)) || []).filter((t) => !t.allDay));

  return `<div class="wk">
    <div class="wk-head">
      <div class="wk-gutter"></div>
      ${days
        .map(
          (d) => `<div class="wk-day${isSameDay(d, today) ? ' today' : ''}">
            <span>周${WEEK_CN[d.getDay()]}</span>
            <b>${d.getDate()}</b>
          </div>`
        )
        .join('')}
    </div>
    <div class="wk-allday">
      <div class="wk-gutter">全天</div>
      ${allDay
        .map(
          (list) => `<div class="wk-ad-cell">${list
            .map((t) => {
              const c = colorOf(t);
              return `<div class="wk-ad" data-id="${t.id}" style="background:${hexToRgba(c, 0.18)};color:var(--text)">
                <span class="cal-bullet" style="background:${c}"></span>${esc(t.title)}</div>`;
            })
            .join('')}</div>`
        )
        .join('')}
    </div>
    <div class="wk-body">
      <div class="wk-gutter">
        ${Array.from({ length: 24 }, (_, h) => `<div class="wk-hour" style="height:${HOUR}px">${h === 12 ? '正午' : pad(h) + ':00'}</div>`).join('')}
      </div>
      ${days
        .map(
          (d, i) => `<div class="wk-col${isSameDay(d, today) ? ' today' : ''}" data-ts="${d.getTime()}" style="height:${HOUR * 24}px">
            ${Array.from({ length: 24 }, () => `<div class="wk-slot" style="height:${HOUR}px"></div>`).join('')}
            ${timed[i]
              .map((t) => {
                const dt = new Date(t.dueDate);
                const top = ((dt.getHours() * 60 + dt.getMinutes()) / 60) * HOUR;
                const c = colorOf(t);
                return `<div class="wk-ev" data-id="${t.id}" style="top:${top}px;height:${HOUR - 4}px;background:${hexToRgba(c, 0.9)}">
                  <span class="wk-ev-t">${fmtTime(t.dueDate)}</span>
                  <span class="wk-ev-n">${esc(t.title)}</span>
                </div>`;
              })
              .join('')}
          </div>`
        )
        .join('')}
    </div>
  </div>`;
}

/* ------------------------------- 日程视图 ------------------------------- */
function agendaBody(byDay, today) {
  const start = startOfDay();
  const days = Array.from({ length: 21 }, (_, i) => addDays(start, i)).filter((d) => (byDay.get(dayKey(d)) || []).length);
  if (!days.length) {
    return `<div class="empty-wrap"><div class="empty-state"><div class="big">这段时间没有安排</div><div>给任务设置日期后会出现在日程里</div></div></div>`;
  }
  return `<div class="agenda">
    ${days
      .map((d) => {
        const list = byDay.get(dayKey(d)) || [];
        const isToday = isSameDay(d, today);
        return `<div class="ag-day">
          <div class="ag-date${isToday ? ' today' : ''}">
            <b>${d.getDate()}</b><span>周${WEEK_CN[d.getDay()]}</span>
          </div>
          <div class="ag-list">
            ${list
              .map((t) => {
                const c = colorOf(t);
                return `<div class="ag-row" data-id="${t.id}">
                  <span class="ag-time">${t.allDay ? '全天' : fmtTime(t.dueDate)}</span>
                  <span class="ag-dot"></span>
                  <span class="ag-bar" style="background:${hexToRgba(c, 0.16)}">
                    <span class="cal-bullet" style="background:${c}"></span>
                    <span class="ag-t">${esc(t.title)}</span>
                  </span>
                </div>`;
              })
              .join('')}
          </div>
        </div>`;
      })
      .join('')}
  </div>`;
}

/* -------------------------------- 交互 -------------------------------- */
function bind(container, ctx, byDay) {
  container.querySelectorAll('[data-nav]').forEach((b) =>
    b.addEventListener('click', () => {
      const step = +b.dataset.nav;
      if (mode === 'week') cursor = addDays(cursor, 7 * step);
      else cursor = addMonths(cursor, step);
      ctx.refreshList();
    })
  );
  container.querySelector('[data-today]')?.addEventListener('click', () => {
    cursor = new Date(startOfDay().getFullYear(), startOfDay().getMonth(), 1);
    ctx.refreshList();
  });
  container.querySelectorAll('[data-mode]').forEach((b) =>
    b.addEventListener('click', () => {
      if (b.disabled) return;
      mode = b.dataset.mode;
      if (mode === 'week') cursor = startOfDay();
      ctx.refreshList();
    })
  );

  container.querySelectorAll('.cal-task, .wk-ad, .wk-ev, .ag-row').forEach((node) => {
    node.addEventListener('click', (e) => {
      e.stopPropagation();
      ctx.openTask(node.dataset.id);
    });
    if (node.classList.contains('ag-row')) return;
    node.addEventListener('dragstart', (e) => {
      e.dataTransfer.setData('text/task', node.dataset.id);
      node.style.opacity = '0.4';
    });
    node.addEventListener('dragend', () => (node.style.opacity = ''));
  });

  container.querySelectorAll('.cal-cell').forEach((cell) => {
    cell.addEventListener('click', (e) => {
      if (e.target.closest('.cal-task')) return;
      const t = S.addTask({ title: '', projectId: ctx.view.type === 'project' ? ctx.view.id : S.inboxId(), dueDate: +cell.dataset.ts, allDay: true });
      ctx.refreshAll();
      ctx.openTask(t.id, { focusTitle: true });
    });
    cell.addEventListener('dragover', (e) => { e.preventDefault(); cell.classList.add('drop'); });
    cell.addEventListener('dragleave', () => cell.classList.remove('drop'));
    cell.addEventListener('drop', (e) => {
      e.preventDefault();
      cell.classList.remove('drop');
      moveTask(e.dataTransfer.getData('text/task'), +cell.dataset.ts, ctx);
    });
  });

  container.querySelectorAll('.wk-col').forEach((col) => {
    col.addEventListener('dragover', (e) => e.preventDefault());
    col.addEventListener('drop', (e) => {
      e.preventDefault();
      moveTask(e.dataTransfer.getData('text/task'), +col.dataset.ts, ctx);
    });
  });
}

function moveTask(id, ts, ctx) {
  const t = S.task(id);
  if (!t) return;
  const target = new Date(ts);
  if (!t.allDay && t.dueDate) {
    const old = new Date(t.dueDate);
    target.setHours(old.getHours(), old.getMinutes(), 0, 0);
  }
  S.updateTask(id, { dueDate: target.getTime() });
  ctx.refreshAll();
}
