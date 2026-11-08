// 番茄专注
import { icon } from '../icons.js';
import { S } from '../store.js';
import { esc, pad, startOfDay, addDays, dayKey, isSameDay, fmtTime, beep } from '../util.js';
import { menu, toast } from '../ui.js';

const LS_KEY = 'dida.pomo.v1';
const CIRC = 2 * Math.PI * 104;

const P = {
  mode: 'focus', // focus | short | long
  remaining: 0, // 秒
  running: false,
  startedAt: null,
  taskId: null,
  tick: null
};

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
    if (!raw) return;
    P.mode = raw.mode || 'focus';
    P.taskId = raw.taskId || null;
    P.remaining = Math.max(0, raw.remaining || 0);
    if (raw.running && raw.startedAt) {
      const elapsed = Math.floor((Date.now() - raw.startedAt) / 1000);
      const left = (raw.total || 0) - elapsed;
      if (left > 0) {
        P.running = true;
        P.startedAt = raw.startedAt;
        P.remaining = left;
        P.total = raw.total;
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
      JSON.stringify({ mode: P.mode, remaining: P.remaining, running: P.running, startedAt: P.startedAt, total: P.total, taskId: P.taskId })
    );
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
  const goal = c.dailyGoal || 4;
  const pct = Math.min(1, todayRecs.length / goal);
  const task = P.taskId ? S.task(P.taskId) : null;

  const last7 = [];
  for (let i = 6; i >= 0; i--) {
    const d = addDays(new Date(), -i);
    const n = S.state.pomodoros.filter((p) => p.type === 'focus' && isSameDay(p.startTime, d)).length;
    last7.push({ d, n });
  }
  const maxN = Math.max(1, ...last7.map((x) => x.n));

  const mm = pad(Math.floor(P.remaining / 60));
  const ss = pad(P.remaining % 60);
  const prog = P.total ? 1 - P.remaining / P.total : 0;

  container.innerHTML = `<div class="pomo-wrap">
    <div class="pomo-card">
      <div class="pomo-mode">
        <button data-mode="focus" class="${P.mode === 'focus' ? 'on' : ''}">专注</button>
        <button data-mode="short" class="${P.mode === 'short' ? 'on' : ''}">短休息</button>
        <button data-mode="long" class="${P.mode === 'long' ? 'on' : ''}">长休息</button>
      </div>
      <div class="pomo-ring">
        <svg width="240" height="240" viewBox="0 0 240 240">
          <circle class="track" cx="120" cy="120" r="104" fill="none" stroke-width="8"/>
          <circle class="prog" cx="120" cy="120" r="104" fill="none" stroke-width="8"
            stroke-dasharray="${CIRC}" stroke-dashoffset="${CIRC * (1 - prog)}"/>
        </svg>
        <div class="pomo-time">
          <div class="t">${mm}:${ss}</div>
          <div class="s" data-task>${task ? esc(task.title) : '未关联任务'}</div>
        </div>
      </div>
      <div class="pomo-actions">
        <button class="pomo-btn ghost" data-act="reset" title="重置">${icon('reset', 17)}</button>
        <button class="pomo-btn" data-act="toggle">${P.running ? icon('pause', 15) + '暂停' : icon('play', 13) + '开始专注'}</button>
        <button class="pomo-btn ghost" data-act="skip" title="跳过">${icon('skip', 16)}</button>
      </div>
      <button class="btn ghost" data-act="pick" style="font-size:12px;height:28px">${icon('target', 14)} 关联任务</button>
    </div>

    <div class="pomo-stats">
      <div class="stat-card"><span class="k">今日番茄</span><span class="v">${todayRecs.length}<span style="font-size:12px;color:var(--text-3)"> / ${goal}</span></span>
        <div style="height:3px;background:var(--border-strong);border-radius:2px;overflow:hidden;margin-top:6px"><i style="display:block;height:100%;width:${pct * 100}%;background:var(--accent)"></i></div>
      </div>
      <div class="stat-card"><span class="k">今日专注</span><span class="v">${todayMin}<span style="font-size:12px;color:var(--text-3)"> 分钟</span></span></div>
      <div class="stat-card"><span class="k">累计番茄</span><span class="v">${S.state.pomodoros.filter((p) => p.type === 'focus').length}</span></div>
    </div>

    <div class="stat-card" style="width:100%;max-width:520px">
      <span class="k">最近 7 天</span>
      <div class="pomo-bars">
        ${last7
          .map(
            (x) => `<div class="b" title="${dayKey(x.d)}：${x.n} 个"><i style="height:${(x.n / maxN) * 100}%"></i></div>`
          )
          .join('')}
      </div>
      <div class="pomo-bars-x">${last7.map((x) => `<span>${'日一二三四五六'[x.d.getDay()]}</span>`).join('')}</div>
    </div>

    <div class="pomo-log">
      <h3>今日记录</h3>
      ${
        todayRecs.length
          ? todayRecs
              .slice()
              .reverse()
              .map((p) => {
                const t = p.taskId ? S.task(p.taskId) : null;
                return `<div class="pomo-row">
                  <span style="color:var(--p1)">${icon('target', 13)}</span>
                  <span class="t">${esc(t ? t.title : '未关联任务')}</span>
                  <span class="d">${p.duration} 分钟 · ${fmtTime(p.startTime)}</span>
                </div>`;
              })
              .join('')
          : `<div style="font-size:12.5px;color:var(--text-3);padding:8px 2px">今天还没有完成的番茄钟</div>`
      }
    </div>
  </div>`;

  container.querySelectorAll('[data-mode]').forEach((b) =>
    b.addEventListener('click', () => {
      P.mode = b.dataset.mode;
      P.running = false;
      P.total = durationFor(P.mode);
      P.remaining = P.total;
      P.startedAt = null;
      save();
      ctx.refreshList();
    })
  );

  container.querySelector('[data-act="toggle"]').addEventListener('click', () => {
    if (P.running) {
      P.running = false;
      P.startedAt = null;
      save();
      ctx.refreshList();
    } else {
      if (P.remaining <= 0) P.remaining = P.total;
      P.running = true;
      P.startedAt = Date.now();
      save();
      ctx.refreshList();
    }
  });

  container.querySelector('[data-act="reset"]').addEventListener('click', () => {
    P.running = false;
    P.startedAt = null;
    P.total = durationFor(P.mode);
    P.remaining = P.total;
    save();
    ctx.refreshList();
  });

  container.querySelector('[data-act="skip"]').addEventListener('click', () => {
    finish(ctx, true);
  });

  container.querySelector('[data-act="pick"]').addEventListener('click', (e) => {
    const items = S.todayTasks().map((t) => ({
      label: t.title || '(无标题)',
      icon: 'target',
      checked: t.id === P.taskId,
      onClick: () => {
        P.taskId = t.id;
        save();
        ctx.refreshList();
      }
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
    const elapsed = Math.floor((Date.now() - P.startedAt) / 1000);
    const left = Math.max(0, P.total - elapsed);
    if (left === P.remaining) return;
    P.remaining = left;
    const node = document.querySelector('.pomo-time .t');
    if (node) node.textContent = `${pad(Math.floor(left / 60))}:${pad(left % 60)}`;
    const ring = document.querySelector('.pomo-ring .prog');
    if (ring) ring.setAttribute('stroke-dashoffset', String(CIRC * (left / P.total)));
    if (left <= 0) {
      finish(ctx, false);
    }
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
      new Notification('专注完成 🍅', { body: `已记录 ${minutes} 分钟专注，休息一下吧`, silent: true });
    }
    toast(`完成一个 ${minutes} 分钟番茄钟`);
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
  if (S.settings.pomo.autoStart && wasFocus && !skipped) {
    P.running = true;
    P.startedAt = Date.now();
    save();
    ctx.refreshList();
  }
}
