// 时间线视图：左侧任务名，右侧按天的条形图
import { icon } from '../icons.js';
import { S } from '../store.js';
import { esc, startOfDay, addDays, isSameDay, dayKey, WEEK_CN } from '../util.js';
import { collectTasks } from './list.js';

const DAY_W = 34;
let cursorOffset = 0; // 从今天起偏移多少天
const SPAN = 21;

export function renderTimeline(container, ctx) {
  const start = addDays(startOfDay(), cursorOffset);
  const days = Array.from({ length: SPAN }, (_, i) => addDays(start, i));
  const rangeStart = start.getTime();
  const rangeEnd = addDays(start, SPAN - 1).getTime() + 86399999;
  const view = ctx.view;

  let tasks = collectTasks(view, ctx).filter((t) => t.dueDate && t.dueDate >= rangeStart && t.dueDate <= rangeEnd);
  const projects = S.projects();
  const groups = projects
    .map((p) => ({ p, tasks: tasks.filter((t) => t.projectId === p.id).sort((a, b) => (a.dueDate || 0) - (b.dueDate || 0)) }))
    .filter((g) => g.tasks.length);

  const totalCols = SPAN;
  container.innerHTML = `<div class="tl-wrap">
    <div class="tl-head">
      <div class="tl-title">${start.getFullYear()}年${start.getMonth() + 1}月${start.getDate()}日 起 ${SPAN} 天</div>
      <button class="icon-btn" data-tlnav="-7">${icon('chevronLeft', 16)}</button>
      <button class="icon-btn" data-tlnav="7">${icon('chevronRight', 16)}</button>
      <button class="btn" data-tltoday style="height:28px;padding:0 10px">回到今天</button>
      <span style="flex:1"></span>
      <span style="font-size:11.5px;color:var(--text-3)">${tasks.length} 项有日期的任务</span>
    </div>
    <div class="tl-body">
      <div class="tl-days">
        <div class="tl-namecol"></div>
        <div class="tl-dayrow">
          ${days
            .map(
              (d) => `<div class="tl-day${isSameDay(d, new Date()) ? ' today' : ''}${d.getDay() === 0 || d.getDay() === 6 ? ' weekend' : ''}">
                <span>${WEEK_CN[d.getDay()]}</span><b>${d.getDate()}</b></div>`
            )
            .join('')}
        </div>
      </div>
      ${
        groups.length
          ? groups
              .map(
                (g) => `<div class="tl-group">
                  <div class="tl-ghead"><span class="dot" style="background:${g.p.color || '#4772FA'};margin:0"></span>${esc(g.p.name)}<span style="color:var(--text-3);font-weight:400">${g.tasks.length}</span></div>
                  ${g.tasks
                    .map((t) => {
                      const due = startOfDay(t.dueDate);
                      const s0 = t.startDate ? startOfDay(t.startDate) : due;
                      let from = Math.max(0, Math.round((s0 - start) / 86400000));
                      let to = Math.min(totalCols - 1, Math.round((due - start) / 86400000));
                      if (to < from) to = from;
                      const span = to - from + 1;
                      return `<div class="tl-row" data-id="${t.id}">
                        <div class="tl-name" title="${esc(t.title)}">
                          <span class="tl-dot" style="background:${t.priority === 3 ? 'var(--p1)' : t.priority === 2 ? 'var(--p2)' : t.priority === 1 ? 'var(--p3)' : 'var(--border-strong)'}"></span>
                          <span class="tl-t">${esc(t.title)}</span>
                        </div>
                        <div class="tl-track">
                          ${days.map((d) => `<div class="tl-cell${isSameDay(d, new Date()) ? ' today' : ''}"></div>`).join('')}
                          ${
                            span === 1
                              ? `<div class="tl-bar single${t.status === 2 ? ' done' : ''}${t.priority ? ' p' + t.priority : ''}"
                                   style="left:${from * DAY_W + 9}px;width:14px" title="${esc(t.title)}"></div>
                                 <span class="tl-label" style="left:${from * DAY_W + 27}px">${esc(t.title)}</span>`
                              : `<div class="tl-bar${t.status === 2 ? ' done' : ''}${t.priority ? ' p' + t.priority : ''}"
                                   style="left:${from * DAY_W}px;width:${span * DAY_W - 4}px"
                                   title="${esc(t.title)}">${esc(t.title)}</div>`
                          }
                        </div>
                      </div>`;
                    })
                    .join('')}
                </div>`
              )
              .join('')
          : `<div class="empty-wrap"><div class="empty-state"><div class="big">这段时间没有安排</div><div>给任务设置日期后会出现在时间线上</div></div></div>`
      }
    </div>
  </div>`;

  container.querySelectorAll('[data-tlnav]').forEach((b) =>
    b.addEventListener('click', () => {
      cursorOffset += +b.dataset.tlnav;
      ctx.refreshList();
    })
  );
  container.querySelector('[data-tltoday]').addEventListener('click', () => {
    cursorOffset = 0;
    ctx.refreshList();
  });
  container.querySelectorAll('.tl-row').forEach((row) => {
    row.addEventListener('click', () => ctx.openTask(row.dataset.id));
  });
}
