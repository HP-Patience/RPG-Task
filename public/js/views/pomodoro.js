// 番茄专注
import { icon } from '../icons.js';
import { S } from '../store.js';
import { esc, pad, addDays, dayKey, isSameDay, fmtTime, beep } from '../util.js';
import { menu, toast } from '../ui.js';

const LS_KEY = 'dida.pomo.v2';
const CIRC = 2 * Math.PI * 142;

const P = { mode: 'focus', remaining: 0, running: false, startedAt: null, taskId: null, tick: null, total: 0 };

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
    if (!raw) return;
    P.mode = raw.mode || 'focus';
    P.taskId = raw.taskId || null;
    P.total = raw.total || 0;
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
    localStorage.setItem(LS_KEY, JSON.stringify({ mode: P.mode, remaining: P.remaining, running: P.running, startedAt: P.startedAt, total: P.total, taskId: P.taskId }));
  } catch (_) {}
}
function durationFor(mode) {
  const c = S.settings.pomo;
  if (mode === 'focus') return (c.focus || 25) * 60;
  if (mode === 'short') return (c.short || 5) * 60;
  return (c.long || 15) * 60;
}

export function renderPomodoro(container, ctx) {
  if (!P.total) {
    load();
    if (!P.total) P.total = durationFor(P.mode);
    if (!P.remaining) P.remaining = P.total;
  }
  const c = S.settings.pomo;
  const todayRecs = S.todayPomodoros().filter((p) => p.type === 'focus');
  const todayMin = todayRecs.reduce((n, p) => n + (p.duration || 0), 0);
  const allPomo = S.state.pomodoros.filter((p) => p.type === 'focus');
  const allMin = allPomo.reduce((n, p) => n + (p.duration || 0), 0);
  const task = P.taskId ? S.task(P.taskId) : null;

  const mm = pad(Math.floor(P.remaining / 60));
  const ss = pad(P.remaining % 60);
  const prog = P.total ? 1 - P.remaining / P.total : 0;

  container.innerHTML = `<div class="pomo-wrap">
    <div class="pomo-left">
      <div class="pomo-mode">
        <button data-mode="focus" class="${P.mode === 'focus' ? 'on' : ''}">番茄计时</button>
        <button data-mode="short" class="${P.mode === 'short' ? 'on' : ''}">短休息</button>
        <button data-mode="long" class="${P.mode === 'long' ? 'on' : ''}">长休息</button>
      </div>
      <div class="pomo-ring">
        <svg width="300" height="300" viewBox="0 0 300 300">
          <circle class="track" cx="150" cy="150" r="142" fill="none" stroke-width="3"/>
          <circle class="prog" cx="150" cy="150" r="142" fill="none" stroke-width="3"
            stroke-dasharray="${CIRC}" stroke-dashoffset="${CIRC * (1 - prog)}"/>
        </svg>
        <div class="pomo-time">
          <div class="t">${mm}:${ss}</div>
          <div class="s" data-task>${task ? esc(task.title) : P.running ? '专注中…' : '准备好开始专注吧'}</div>
        </div>
      </div>
      <div class="pomo-actions">
        <button class="pomo-btn ghost" data-act="reset" title="重置">${icon('reset', 18)}</button>
        <button class="pomo-btn" data-act="toggle">${P.running ? icon('pause', 15) + '暂停' : '开始'}</button>
        <button class="pomo-btn ghost" data-act="skip" title="跳过">${icon('skip', 16)}</button>
      </div>
      <button class="btn ghost" data-act="pick" style="font-size:12.5px;height:30px">${icon('target', 15)} ${task ? '更换任务' : '关联任务'}</button>
    </div>

    <div class="pomo-right">
      <h3 style="font-size:13px;color:var(--text-2);font-weight:500;margin:0 0 12px">概览</h3>
      <div class="pomo-stat-grid">
        <div class="stat-cell"><div class="k">今日番茄</div><div class="v">${todayRecs.length}<small> / ${c.dailyGoal || 4}</small></div></div>
        <div class="stat-cell"><div class="k">今日专注时长</div><div class="v">${todayMin}<small> m</small></div></div>
        <div class="stat-cell"><div class="k">总番茄</div><div class="v">${allPomo.length}</div></div>
        <div class="stat-cell"><div class="k">总专注时长</div><div class="v">${allMin}<small> m</small></div></div>
      </div>

      <div class="pomo-sec">
        <h3>最近 7 天</h3>
        <div class="pomo-bars">
          ${Array.from({ length: 7 }, (_, i) => {
            const d = addDays(new Date(), -6 + i);
            const n = allPomo.filter((p) => isSameDay(p.startTime, d)).length;
            const max = Math.max(1, ...Array.from({ length: 7 }, (_, j) => allPomo.filter((p) => isSameDay(p.startTime, addDays(new Date(), -6 + j))).length));
            return `<div class="b" title="${dayKey(d)}：${n} 个"><i style="height:${(n / max) * 100}%"></i></div>`;
          }).join('')}
        </div>
        <div class="pomo-bars-x">${Array.from({ length: 7 }, (_, i) => `<span>${'日一二三四五六'[addDays(new Date(), -6 + i).getDay()]}</span>`).join('')}</div>
      </div>

      <div class="pomo-sec">
        <h3>专注记录<span class="spacer"></span></h3>
        ${
          todayRecs.length
            ? todayRecs
                .slice()
                .reverse()
                .map((p) => {
                  const t = p.taskId ? S.task(p.taskId) : null;
                  return `<div class="pomo-row"><span class="t">${esc(t ? t.title : '未关联任务')}</span><span class="d">${p.duration} 分钟 · ${fmtTime(p.startTime)}</span></div>`;
                })
                .join('')
            : `<div style="font-size:13px;color:var(--text-3);padding:14px 2px">还没有专注记录</div>`
        }
      </div>
    </div>
  </div>`;

  container.querySelectorAll('[data-mode]').forEach((b) =>
    b.addEventListener('click', () => {
      P.mode = b.dataset.mode;
      P.running = false;
      P.startedAt = null;
      P.total = durationFor(P.mode);
      P.remaining = P.total;
      save();
      ctx.refreshList();
    })
  );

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
  container.querySelector('[data-act="reset"]').addEventListener('click', () => {
    P.running = false;
    P.startedAt = null;
    P.total = durationFor(P.mode);
    P.remaining = P.total;
    save();
    ctx.refreshList();
  });
  container.querySelector('[data-act="skip"]').addEventListener('click', () => finish(ctx, true));
  container.querySelector('[data-act="pick"]').addEventListener('click', (e) => {
    const items = S.todayTasks().map((t) => ({
      label: t.title || '(无标题)', icon: 'target', checked: t.id === P.taskId,
      onClick: () => { P.taskId = t.id; save(); ctx.refreshList(); }
    }));
    items.unshift({ label: '不关联任务', icon: 'minus', checked: !P.taskId, onClick: () => { P.taskId = null; save(); ctx.refreshList(); } });
    items.splice(1, 0, { sep: true });
    menu(e.currentTarget, items, { width: 240 });
  });

  startTicker(ctx);
}

function startTicker(ctx) {
  if (P.tick) clearInterval(P.tick);
  P.tick = setInterval(() => {
    if (!P.running) return;
    const left = Math.max(0, P.total - Math.floor((Date.now() - P.startedAt) / 1000));
    if (left === P.remaining) return;
    P.remaining = left;
    const node = document.querySelector('.pomo-time .t');
    if (node) node.textContent = `${pad(Math.floor(left / 60))}:${pad(left % 60)}`;
    const ring = document.querySelector('.pomo-ring .prog');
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
    S.addPomodoro({ duration: minutes, type: 'focus', taskId: P.taskId, projectId: P.taskId ? (S.task(P.taskId) || {}).projectId : null });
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
  save();
  ctx.refreshList();
}
