// 番茄专注（对齐原版：左侧圆环 + 右侧任务/时间线/笔记）
import { icon } from '../icons.js';
import { S } from '../store.js';
import { esc, pad, addDays, dayKey, isSameDay, fmtTime, beep, hexToRgba } from '../util.js';
import { menu, toast } from '../ui.js';

const LS_KEY = 'dida.pomo.v2';
const CIRC = 2 * Math.PI * 142;

const P = { mode: 'focus', remaining: 0, running: false, startedAt: null, taskId: null, tick: null, total: 0, note: '' };

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
    if (!raw) return;
    P.mode = raw.mode || 'focus';
    P.taskId = raw.taskId || null;
    P.total = raw.total || 0;
    P.note = raw.note || '';
    P.remaining = Math.max(0, raw.remaining || 0);
    if (raw.running && raw.startedAt) {
      const left = (raw.total || 0) - Math.floor((Date.now() - raw.startedAt) / 1000);
      if (left > 0) {
        P.running = true;
        P.startedAt = raw.startedAt;
        P.remaining = left;
      } else {
        P.remaining = 0;
        P.running = false;
      }
    }
  } catch (_) {}
}
function save() {
  try {
    localStorage.setItem(
      LS_KEY,
      JSON.stringify({ mode: P.mode, remaining: P.remaining, running: P.running, startedAt: P.startedAt, total: P.total, taskId: P.taskId, note: P.note })
    );
  } catch (_) {}
}
function durationFor(mode) {
  const c = S.settings.pomo;
  if (mode === 'focus') return (c.focus || 25) * 60;
  if (mode === 'short') return (c.short || 5) * 60;
  return (c.long || 15) * 60;
}

/* 任务绑定面板：任务 / 习惯 两个 tab + 搜索 + 分组列表 */
function bindPanel(anchor, ctx) {
  const box = document.createElement('div');
  box.className = 'menu bind-panel';
  box.style.cssText = 'padding:0;width:300px';
  let tab = 'task';
  let q = '';

  const paint = () => {
    const today = S.todayTasks();
    const overdue = S.tasksAll().filter((t) => t.status !== 2 && t.dueDate && t.dueDate < Date.now() - 86400000);
    const habits = S.state.habits.filter((h) => !h.archived);
    const filt = (arr) => (q ? arr.filter((t) => String(t.title || t.name).toLowerCase().includes(q.toLowerCase())) : arr);

    const rowTask = (t) => `<div class="bind-row${t.id === P.taskId ? ' on' : ''}" data-t="${t.id}">
        <span class="bd-radio"></span>
        <span class="bd-emoji">${emojiOf(S.project(t.projectId))}</span>
        <span class="bd-name">${esc(t.title)}</span>
        <span class="bd-date ${t.dueDate && t.dueDate < Date.now() - 86400000 ? 'late' : ''}">${t.dueDate ? dateShort(t.dueDate) : ''}</span>
      </div>`;
    const rowHabit = (h) => `<div class="bind-row${h.id === P.habitId ? ' on' : ''}" data-h="${h.id}">
        <span class="bd-radio"></span>
        <span class="bd-dot" style="background:${h.color}"></span>
        <span class="bd-name">${esc(h.name)}</span>
        <span class="bd-date">${h.icon || ''}</span>
      </div>`;

    box.innerHTML = `<div class="bind-tabs">
        <button data-tab="task" class="${tab === 'task' ? 'on' : ''}">任务</button>
        <button data-tab="habit" class="${tab === 'habit' ? 'on' : ''}">习惯</button>
      </div>
      <div class="bind-search">${icon('search', 15)}<input placeholder="搜索" value="${esc(q)}" /></div>
      <div class="bind-list">
        ${
          tab === 'task'
            ? `${filt(overdue).length
                 ? `<div class="bind-sub">已过期</div>${filt(overdue).map(rowTask).join('')}`
                 : ''}
               <div class="bind-group"><span class="bg-head">${icon('chevronDown', 13)}今天</span></div>
               ${filt(today).length ? filt(today).map(rowTask).join('') : `<div class="bind-empty">今天没有任务</div>`}`
            : habits.length
              ? `<div class="bind-sub">今日习惯</div>${filt(habits).map(rowHabit).join('')}`
              : `<div class="bind-empty">还没有习惯</div>`
        }
      </div>`;

    box.querySelectorAll('[data-tab]').forEach((b) =>
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        tab = b.dataset.tab;
        paint();
      })
    );
    const inp = box.querySelector('input');
    inp.addEventListener('input', () => {
      q = inp.value;
      paint();
      box.querySelector('input').focus();
    });
    box.querySelectorAll('[data-t]').forEach((r) =>
      r.addEventListener('click', (e) => {
        e.stopPropagation();
        P.taskId = r.dataset.t;
        P.habitId = null;
        save();
        box.remove();
        ctx.refreshList();
      })
    );
    box.querySelectorAll('[data-h]').forEach((r) =>
      r.addEventListener('click', (e) => {
        e.stopPropagation();
        P.habitId = r.dataset.h;
        P.taskId = null;
        save();
        box.remove();
        ctx.refreshList();
      })
    );
  };

  paint();
  document.body.appendChild(box);
  const r = anchor.getBoundingClientRect();
  box.style.left = Math.max(8, Math.min(r.left - 268, window.innerWidth - 310)) + 'px';
  box.style.top = r.bottom + 6 + 'px';
  setTimeout(() => box.querySelector('input')?.focus(), 0);

  const close = (e) => {
    if (!box.contains(e.target)) {
      box.remove();
      document.removeEventListener('mousedown', close);
    }
  };
  setTimeout(() => document.addEventListener('mousedown', close), 0);
}

function rowTaskWrap(list, rowTask) {
  return `<div class="bind-group"><span class="bg-head">${icon('chevronDown', 13)}今天</span></div>${list.map(rowTask).join('')}`;
}
function emojiOf(proj) {
  const m = String((proj && proj.name) || '').match(/^(\p{Extended_Pictographic}[\uFE0F]?)/u);
  return m ? m[1] : '';
}
function dateShort(ts) {
  const d = new Date(ts);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - today) / 86400000);
  if (diff === 0) return '今天';
  if (diff === -1) return '昨天';
  if (diff === 1) return '明天';
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

export function renderPomodoro(container, ctx) {
  if (!P.total) {
    load();
    if (!P.total) P.total = durationFor(P.mode);
    if (!P.remaining) P.remaining = P.total;
  }
  const c = S.settings.pomo;
  const todayRecs = S.todayPomodoros().filter((p) => p.type === 'focus');
  const task = P.taskId ? S.task(P.taskId) : null;
  const habit = P.habitId ? S.state.habits.find((h) => h.id === P.habitId) : null;

  const mm = pad(Math.floor(P.remaining / 60));
  const ss = pad(P.remaining % 60);
  const prog = P.total ? 1 - P.remaining / P.total : 0;
  const boundName = task ? task.title : habit ? habit.name : '';

  /* 右侧时间线：今天 0-24 点的专注记录 */
  const recs = todayRecs.slice();
  const TL_START = 6;
  const TL_END = 24;
  const tlRows = Array.from({ length: TL_END - TL_START + 1 }, (_, i) => TL_START + i);
  const now = new Date();
  const nowTop = ((now.getHours() - TL_START) + now.getMinutes() / 60) * 40;

  container.innerHTML = `<div class="pomo-wrap2">
    <div class="pomo-l">
      <div class="pomo-lhead">
        ${boundName ? `<button class="pomo-bound" data-bind>${emojiOf(S.project(task && task.projectId)) || '${'}${icon('target', 13)}<span>${esc(boundName)}</span>${icon('chevronRight', 13)}</button>` : ''}
        <span class="spacer"></span>
        <button class="icon-btn" data-bind title="绑定任务或习惯">${icon('link', 17)}</button>
        <button class="icon-btn" data-act="more" title="更多">${icon('more', 17)}</button>
      </div>
      <div class="pomo-center">
        <div class="pomo-ring2">
          <svg width="300" height="300" viewBox="0 0 300 300">
            <circle cx="150" cy="150" r="142" fill="none" stroke="var(--border)" stroke-width="1.5"/>
            <circle class="prog2" cx="150" cy="150" r="142" fill="none" stroke="var(--accent)" stroke-width="1.5"
              stroke-linecap="round" stroke-dasharray="${CIRC}" stroke-dashoffset="${CIRC * (1 - prog)}"
              transform="rotate(-90 150 150)"/>
          </svg>
          <div class="pomo-time2"><div class="t">${mm}:${ss}</div></div>
        </div>
        <button class="pomo-btn2 ${P.running ? 'paused' : ''}" data-act="toggle">${P.running ? '暂停' : '开始'}</button>
      </div>
    </div>

    <aside class="pomo-r">
      <div class="pomo-rhead">
        <span class="pr-emoji">${emojiOf(S.project(task && task.projectId)) || '🍅'}</span>
        <span class="pr-title">${boundName ? esc(boundName) : '未绑定任务'}</span>
        <span class="spacer"></span>
        <button class="icon-btn" data-bind title="绑定任务或习惯">${icon('link', 17)}</button>
      </div>
      <div class="pomo-tl">
        ${tlRows
          .map((h) => {
            const inHour = recs.filter((p) => new Date(p.startTime).getHours() === h);
            const blocks = inHour
              .map((p) => {
                const d = new Date(p.startTime);
                const top = (d.getMinutes() / 60) * 40;
                const hgt = Math.max(10, (p.duration / 60) * 40);
                return `<div class="tl-blk" style="top:${top}px;height:${hgt}px"></div>`;
              })
              .join('');
            return `<div class="tl-h"><span class="tl-hl">${h}</span><div class="tl-hb">${blocks}</div></div>`;
          })
          .join('')}
        ${nowTop > 0 && nowTop < (TL_END - TL_START) * 40 ? `<div class="tl-now" style="top:${nowTop}px"></div>` : ''}
      </div>
      <div class="pomo-note">
        <div class="pn-head">专注笔记</div>
        <textarea placeholder="记录你的想法…">${esc(P.note)}</textarea>
      </div>
    </aside>
  </div>`;

  container.querySelectorAll('[data-bind]').forEach((b) => b.addEventListener('click', (e) => bindPanel(e.currentTarget, ctx)));
  container.querySelector('[data-act="more"]').addEventListener('click', (e) =>
    menu(e.currentTarget, [
      { label: '专注设置', icon: 'settings', onClick: () => openPomoSettings(ctx) },
      { label: '重置计时', icon: 'reset', onClick: () => { P.running = false; P.startedAt = null; P.total = durationFor(P.mode); P.remaining = P.total; save(); ctx.refreshList(); } },
      { label: '结束并记录', icon: 'check', onClick: () => finish(ctx, false) }
    ], { align: 'right' })
  );

  const ta = container.querySelector('.pomo-note textarea');
  ta.addEventListener('input', () => { P.note = ta.value; save(); });

  container.querySelector('[data-act="toggle"]').addEventListener('click', () => {
    if (P.running) {
      P.running = false;
      P.startedAt = null;
    } else {
      if (P.remaining <= 0) P.remaining = P.total;
      P.running = true;
      P.startedAt = Date.now();
    }
    save();
    ctx.refreshList();
  });

  startTicker(ctx);
}

function openPomoSettings(ctx) {
  // 复用设置面板里的番茄部分
  if (typeof ctx.openSettings === 'function') ctx.openSettings();
}

function startTicker(ctx) {
  if (P.tick) clearInterval(P.tick);
  P.tick = setInterval(() => {
    if (!P.running) return;
    const left = Math.max(0, P.total - Math.floor((Date.now() - P.startedAt) / 1000));
    if (left === P.remaining) return;
    P.remaining = left;
    const node = document.querySelector('.pomo-time2 .t');
    if (node) node.textContent = `${pad(Math.floor(left / 60))}:${pad(left % 60)}`;
    const ring = document.querySelector('.pomo-ring2 .prog2');
    if (ring) ring.setAttribute('stroke-dashoffset', String(CIRC * (left / P.total)));
    if (left <= 0) finish(ctx, false);
  }, 500);
}

function finish(ctx, skipped) {
  P.running = false;
  P.startedAt = null;
  const wasFocus = P.mode === 'focus';
  if (wasFocus && !skipped) {
    const minutes = Math.round(P.total / 60);
    S.addPomodoro({
      duration: minutes,
      type: 'focus',
      taskId: P.taskId,
      habitId: P.habitId || null,
      projectId: P.taskId ? (S.task(P.taskId) || {}).projectId : null,
      note: P.note || ''
    });
    if (S.settings.pomo.sound !== false) beep('done');
    if (window.Notification && Notification.permission === 'granted') {
      new Notification('专注完成', { body: `已记录 ${minutes} 分钟专注，休息一下吧`, silent: true });
    }
    toast(`完成一个 ${minutes} 分钟番茄`);
    const doneToday = S.todayPomodoros().filter((p) => p.type === 'focus').length;
    const every = S.settings.pomo.longEvery || 4;
    P.mode = doneToday % every === 0 ? 'long' : 'short';
  } else if (!wasFocus && !skipped) {
    if (S.settings.pomo.sound !== false) beep('done');
    toast('休息结束，开始下一个番茄吧');
    P.mode = 'focus';
  } else {
    P.mode = 'focus';
  }
  P.total = durationFor(P.mode);
  P.remaining = P.total;
  P.note = '';
  save();
  ctx.refreshList();
}
