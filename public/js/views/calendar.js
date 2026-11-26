// 日历：年 / 月 / 周 / 日 / 日程 / 多日 / 多周
import { icon } from '../icons.js';
import { S } from '../store.js';
import { menu, modal } from '../ui.js';
import {
  esc, startOfDay, addDays, addMonths, isSameDay, dayKey, weekStartDate, WEEK_CN, hexToRgba, fmtTime, pad
} from '../util.js';

let cursor = null;
let mode = 'month';
let range = 3; // 多日视图的天数 / 多周视图的周数
let showCompleted = false;

const MODES = [
  ['year', '年视图'],
  ['month', '月视图'],
  ['week', '周视图'],
  ['day', '日视图'],
  ['agenda', '日程视图'],
  ['multi-day', '多日视图'],
  ['multi-week', '多周视图']
];

function tasksFor(view) {
  if (view.type === 'project') return S.byProject(view.id);
  if (view.type === 'tag') return S.tasksWithTag(view.id);
  return S.rootTasks(showCompleted);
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

  const switcher = `<div class="cal-switch">
      ${MODES.map(([k, label]) => `<button data-mode="${k}" class="${mode === k ? 'on' : ''}">${label}</button>`).join('')}
    </div>`;

  let body = '';
  let head = '';
  if (mode === 'year') {
    head = `<div class="cal-head2"><button class="ch-prev" data-nav="-1">${icon('chevronLeft', 16)}</button>
      <span class="ch-title">${icon('calendar', 16)} ${cursor.getFullYear()}年</span>
      <span class="spacer"></span></div>`;
    body = yearBody(byDay, today);
  } else if (mode === 'month') {
    head = calHead(cursor.getFullYear() + ' 年 ' + (cursor.getMonth() + 1) + ' 月', true);
    body = monthBody(byDay, today);
  } else if (mode === 'week') {
    head = calHead(weekTitle(cursor), true);
    body = timeGrid(byDay, today, 7);
  } else if (mode === 'day') {
    head = calHead(dayTitle(cursor), true);
    body = timeGrid(byDay, today, 1);
  } else if (mode === 'agenda') {
    head = calHead('日程', false);
    body = agendaBody(byDay, today);
  } else if (mode === 'multi-day') {
    head = calHead(weekTitle(cursor) + ' · ' + range + ' 天', true);
    body = timeGrid(byDay, today, range);
  } else {
    head = calHead(weekTitle(cursor) + ' · ' + range + ' 周', true);
    body = multiWeekBody(byDay, today, range);
  }

  container.innerHTML = `<div class="cal-wrap2">${head}${body}${switcher}</div>`;
  if (body.indexOf('wk2') >= 0) {
    const wk = container.querySelector('.wk2');
    if (wk) wk.scrollTop = 8 * 48;
  }
  bind(container, ctx, byDay);
}

function dayTitle(d) {
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
}

function weekTitle(c) {
  const ws = weekStartDate(c, 1);
  const we = addDays(ws, 6);
  return `${ws.getFullYear()}年${ws.getMonth() + 1}月${ws.getDate()}日 - ${we.getMonth() + 1}月${we.getDate()}日`;
}

function calHead(title, showNav) {
  return `<div class="cal-head2">
    ${showNav ? `<button class="ch-prev" data-nav="-1">${icon('chevronLeft', 16)}</button>` : ''}
    <span class="ch-title">${icon('calendar', 16)} ${esc(title)}</span>
    <span class="spacer"></span>
    <button class="ch-btn" data-today>今天</button>
    <button class="ch-btn" data-add>${icon('plus', 15)}</button>
    ${showNav ? `<button class="ch-btn" data-nav="1">${icon('chevronRight', 16)}</button>` : ''}
    <button class="ch-btn" data-cmore title="更多" aria-label="更多">${icon('more', 16)}</button>
  </div>`;
}

/* -------------------------------- 年视图 -------------------------------- */
function yearBody(byDay, today) {
  const y = cursor.getFullYear();
  return `<div class="yr">
    ${Array.from({ length: 12 }, (_, m) => {
      const first = new Date(y, m, 1);
      const gridStart = weekStartDate(first, 0);
      const cells = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
      return `<div class="yr-m">
        <div class="yr-mt">${['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'][m]}月</div>
        <div class="yr-w">${['日', '一', '二', '三', '四', '五', '六'].map((w) => `<span>${w}</span>`).join('')}</div>
        <div class="yr-g">
          ${cells
            .map((d) => {
              const other = d.getMonth() !== m;
              const list = byDay.get(dayKey(d)) || [];
              return `<div class="yr-c${other ? ' other' : ''}${isSameDay(d, today) ? ' today' : ''}">
                <span class="yr-d">${d.getDate()}</span>
                ${list.length ? `<span class="yr-dot">${list.length > 3 ? '•••' : '•'.repeat(list.length)}</span>` : ''}
              </div>`;
            })
            .join('')}
        </div>
      </div>`;
    }).join('')}
  </div>`;
}

/* -------------------------------- 月视图 -------------------------------- */
function monthBody(byDay, today) {
  const gridStart = weekStartDate(new Date(cursor.getFullYear(), cursor.getMonth(), 1), 1);
  const cells = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  const shown = cells[35].getMonth() === cursor.getMonth() ? cells : cells.slice(0, 35);

  return `<div class="cal-week">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<span>${WEEK_CN[d]}</span>`).join('')}</div>
    <div class="cal-grid">
      ${shown
        .map((d) => {
          const k = dayKey(d);
          const list = byDay.get(k) || [];
          const other = d.getMonth() !== cursor.getMonth();
          return `<div class="cal-cell${other ? ' other' : ''}${isSameDay(d, today) ? ' today' : ''}" data-day="${k}" data-ts="${d.getTime()}">
            <div class="cal-date">${other ? `${d.getMonth() + 1}月${d.getDate()}日` : d.getDate()}</div>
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

/* --------------------- 时间格（日 / 周 / 多日视图） --------------------- */
const HOUR = 48;

function timeGrid(byDay, today, dayCount) {
  const ws = dayCount === 1 ? startOfDay(cursor) : weekStartDate(cursor, 1);
  const days = Array.from({ length: dayCount }, (_, i) => addDays(ws, i));
  const allDay = days.map((d) => (byDay.get(dayKey(d)) || []).filter((t) => t.allDay));

  /* 简单避让：同一天内重叠的时间块横向错开 */
  const layoutOf = (list) => {
    const sorted = list.slice().sort((a, b) => a.dueDate - b.dueDate);
    const cols = [];
    return sorted.map((t) => {
      const start = new Date(t.dueDate);
      const s = start.getHours() * 60 + start.getMinutes();
      const e = s + 60;
      let col = 0;
      while (cols[col] && cols[col] > s) col++;
      cols[col] = e;
      return { t, s, col };
    });
  };

  return `<div class="wk2" style="--cols:${dayCount}">
    <div class="wk2-head">
      <div class="wk2-gutter"></div>
      ${days
        .map(
          (d) => `<div class="wk2-day${isSameDay(d, today) ? ' today' : ''}">
            <span>${isSameDay(d, today) ? `${d.getDate()} 周${WEEK_CN[d.getDay()]}` : `周${WEEK_CN[d.getDay()]}`}</span>
            ${dayCount === 1 ? '<b>' + d.getDate() + '</b>' : ''}
          </div>`
        )
        .join('')}
    </div>
    ${allDay.some((x) => x.length)
      ? `<div class="wk2-allday"><div class="wk2-gutter">全天</div>${allDay
          .map(
            (list) => `<div class="wk2-adc">${list
              .map((t) => {
                const c = colorOf(t);
                return `<div class="wk-ad" data-id="${t.id}" style="background:${hexToRgba(c, 0.18)}"><span class="cal-bullet" style="background:${c}"></span>${esc(t.title)}</div>`;
              })
              .join('')}</div>`
          )
          .join('')}</div>`
      : ''}
    <div class="wk2-body">
      <div class="wk2-gutter">
        ${Array.from({ length: 24 }, (_, h) => `<div class="wk2-hour" style="height:${HOUR}px">${h === 12 ? '正午' : pad(h) + ':00'}</div>`).join('')}
      </div>
      ${days
        .map((d, i) => {
          const list = (byDay.get(dayKey(d)) || []).filter((t) => !t.allDay);
          const laid = layoutOf(list);
          const maxCol = laid.reduce((m, x) => Math.max(m, x.col), 0) + 1;
          return `<div class="wk2-col${isSameDay(d, today) ? ' today' : ''}" data-ts="${d.getTime()}" style="height:${HOUR * 24}px">
            ${Array.from({ length: 24 }, (_, h) => dayCount === 1
              ? `<button type="button" class="wk2-slot" data-hour="${h}" aria-label="${pad(h)}:00 新建日程" style="height:${HOUR}px"></button>`
              : `<div class="wk2-slot" style="height:${HOUR}px"></div>`).join('')}
            ${laid
              .map(({ t, s, col }) => {
                const c = colorOf(t);
                const top = (s / 60) * HOUR;
                const width = 100 / maxCol;
                return `<div class="wk2-ev" data-id="${t.id}" style="top:${top + 1}px;height:${HOUR - 3}px;left:calc(${col * width}% + 2px);width:calc(${width}% - 4px);background:${hexToRgba(c, 0.22)};border-left:2px solid ${c}">
                  <span class="wk2-ev-t">${esc(t.title)}</span>
                  <span class="wk2-ev-h">${fmtTime(t.dueDate)} - ${fmtTime(t.dueDate + 3600000)}</span>
                </div>`;
              })
              .join('')}
          </div>`;
        })
        .join('')}
    </div>
  </div>`;
}

/* ------------------------------ 多周视图 ------------------------------ */
function multiWeekBody(byDay, today, weekCount) {
  const ws = weekStartDate(cursor, 1);
  const days = Array.from({ length: weekCount * 7 }, (_, i) => addDays(ws, i));
  return `<div class="mw" style="--cols:7">
    ${Array.from({ length: weekCount }, (_, w) => {
      const row = days.slice(w * 7, w * 7 + 7);
      return `<div class="mw-row">
        <div class="mw-week">
          ${row
            .map(
              (d) => `<div class="mw-col${isSameDay(d, today) ? ' today' : ''}">
                <div class="mw-ch">${isSameDay(d, today) ? `<b>${d.getDate()}</b>` : `周${WEEK_CN[d.getDay()]}<br><span>${d.getDate()}</span>`}</div>
              </div>`
            )
            .join('')}
        </div>
        <div class="mw-events">
          ${row
            .map((d) => {
              const list = byDay.get(dayKey(d)) || [];
              return `<div class="mw-cell" data-ts="${d.getTime()}">
                ${list
                  .map((t) => {
                    const c = colorOf(t);
                    return `<div class="mw-ev" data-id="${t.id}" style="background:${hexToRgba(c, 0.18)}">
                      <span class="cal-bullet" style="background:${c}"></span>
                      <span class="mw-t">${esc(t.title)}</span>
                      ${t.allDay ? '' : `<span class="mw-h">${fmtTime(t.dueDate)}</span>`}
                    </div>`;
                  })
                  .join('')}
              </div>`;
            })
            .join('')}
        </div>
      </div>`;
    }).join('')}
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
      if (mode === 'year') cursor = addMonths(cursor, 12 * step);
      else if (mode === 'week') cursor = addDays(weekStartDate(cursor, 1), 7 * step);
      else if (mode === 'day') cursor = addDays(startOfDay(cursor), step);
      else if (mode === 'multi-day') cursor = addDays(weekStartDate(cursor, 1), range * step);
      else if (mode === 'multi-week') cursor = addDays(weekStartDate(cursor, 1), 7 * range * step);
      else cursor = addMonths(cursor, step);
      ctx.refreshList();
    })
  );
  container.querySelector('[data-today]')?.addEventListener('click', () => {
    cursor = new Date(startOfDay().getFullYear(), startOfDay().getMonth(), 1);
    ctx.refreshList();
  });
  container.querySelector('[data-add]')?.addEventListener('click', () => {
    const t = S.addTask({
      title: '',
      projectId: ctx.view.type === 'project' ? ctx.view.id : S.inboxId(),
      dueDate: startOfDay().getTime(),
      allDay: true,
      draft: true
    });
    ctx.refreshAll();
    ctx.openTask(t.id, { focusTitle: true });
  });
  container.querySelector('[data-cmore]')?.addEventListener('click', (e) => openCalendarMenu(e.currentTarget, ctx));
  container.querySelectorAll('[data-mode]').forEach((b) =>
    b.addEventListener('click', () => {
      mode = b.dataset.mode;
      if (mode === 'week' || mode === 'day' || mode === 'multi-day') cursor = startOfDay();
      ctx.refreshList();
    })
  );

  container.querySelectorAll('.cal-task, .wk-ad, .wk2-ev, .ag-row, .mw-ev').forEach((node) => {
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

  container.querySelectorAll('.cal-cell, .mw-cell').forEach((cell) => {
    cell.addEventListener('click', (e) => {
      if (e.target.closest('.cal-task, .mw-ev')) return;
      const t = S.addTask({ title: '', projectId: ctx.view.type === 'project' ? ctx.view.id : S.inboxId(), dueDate: +cell.dataset.ts, allDay: true, draft: true });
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

  container.querySelectorAll('.wk2-col').forEach((col) => {
    col.querySelectorAll('[data-hour]').forEach((slot) => {
      slot.addEventListener('click', (e) => {
        const date = new Date(+col.dataset.ts);
        const half = e.detail && e.clientY - slot.getBoundingClientRect().top >= slot.clientHeight / 2 ? 30 : 0;
        date.setHours(+slot.dataset.hour, half, 0, 0);
        openCalendarEvent(date, ctx);
      });
    });
    col.addEventListener('dragover', (e) => e.preventDefault());
    col.addEventListener('drop', (e) => {
      e.preventDefault();
      moveTask(e.dataTransfer.getData('text/task'), +col.dataset.ts, ctx);
    });
  });
}

export function openCalendarMenu(anchor, ctx) {
  menu(anchor, [
    { label: '显示设置', icon: 'settings', onClick: () => {
      const dialog = modal({ title: '日历显示设置', width: 360,
        body: `<label><input type="checkbox"${showCompleted ? ' checked' : ''}> 显示已完成</label>` });
      dialog.box.querySelector('input').onchange = (e) => { showCompleted = e.target.checked; ctx.refreshList(); };
    } },
    { label: '安排任务', icon: 'calendar', onClick: () => openSchedule(ctx) },
    { label: '日历订阅', icon: 'calendar', onClick: () => {
      const dialog = modal({ title: '日历订阅', width: 440,
        body: `<label>本机订阅地址 <input class="input" readonly value="${esc(location.origin + '/api/calendar.ics')}"></label>` });
      dialog.box.querySelector('input').select();
    } },
    { label: '打印', icon: 'printer', sub: [{ label: '打印当前视图', icon: 'printer', onClick: () => window.print() }] }
  ], { align: 'right' });
}

function openSchedule(ctx) {
  const tasks = S.rootTasks().filter((task) => !task.dueDate);
  const dialog = modal({ title: '安排任务', width: 420,
    body: tasks.length ? `<form id="calendar-schedule-form" class="calendar-form">
      <label>任务 <select class="input" name="task">${tasks.map((task) => `<option value="${esc(task.id)}">${esc(task.title)}</option>`).join('')}</select></label>
      <label>日期 <input class="input" name="date" type="date" value="${dayKey(cursor)}" required></label>
      </form>` : '<p>没有待安排的任务</p>',
    footer: tasks.length ? '<button class="btn primary" type="submit" form="calendar-schedule-form">保存</button>' : '' });
  const form = dialog.box.querySelector('form');
  if (!form) return;
  form.elements.task.focus();
  form.onsubmit = (e) => {
    e.preventDefault();
    const date = new Date(form.elements.date.value + 'T00:00:00');
    if (!Number.isFinite(date.getTime())) return;
    S.updateTask(form.elements.task.value, { dueDate: date.getTime(), allDay: true });
    cursor = date;
    dialog.close();
    ctx.refreshAll();
  };
}

function openCalendarEvent(date, ctx) {
  const end = new Date(date.getTime() + 3600000);
  const dialog = modal({
    title: '新建日程', width: 420,
    body: `<form id="calendar-event-form" class="calendar-form">
      <p>${fmtTime(date)}–${fmtTime(end)}</p>
      <label>标题 <input class="input" name="title" required></label>
      <label>清单 <select class="input" name="project">${S.projects().map((p) =>
        `<option value="${esc(p.id)}"${p.id === S.inboxId() ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
    </form>`,
    footer: '<button type="button" class="btn" data-cancel>取消</button><button class="btn primary" type="submit" form="calendar-event-form">保存</button>'
  });
  const form = dialog.box.querySelector('form');
  form.elements.title.focus();
  dialog.box.querySelector('[data-cancel]').onclick = dialog.close;
  form.onsubmit = (e) => {
    e.preventDefault();
    const title = form.elements.title.value.trim();
    if (!title) return;
    S.addTask({ title, projectId: form.elements.project.value || S.inboxId(), dueDate: date.getTime(), allDay: false });
    dialog.close();
    ctx.refreshAll();
  };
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
