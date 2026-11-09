// 统计：总览 / 任务 / 专注
import { S } from '../store.js';
import { esc, addDays, dayKey, isSameDay, startOfDay } from '../util.js';

let tab = 'overview';

export function renderStats(container, ctx) {
  const tasks = S.tasksAll().filter((t) => !t.parentId);
  const doneTasks = tasks.filter((t) => t.status === 2);
  const todayDone = doneTasks.filter((t) => t.completedTime && isSameDay(t.completedTime, Date.now()));
  const todayPomo = S.todayPomodoros().filter((p) => p.type === 'focus');
  const todayMin = todayPomo.reduce((n, p) => n + (p.duration || 0), 0);
  const allPomo = S.state.pomodoros.filter((p) => p.type === 'focus');
  const allMin = allPomo.reduce((n, p) => n + (p.duration || 0), 0);
  const rate = tasks.length ? Math.round((doneTasks.length / tasks.length) * 100) : 0;

  const last7 = [];
  for (let i = 6; i >= 0; i--) {
    const d = addDays(new Date(), -i);
    last7.push({
      d,
      done: doneTasks.filter((t) => t.completedTime && isSameDay(t.completedTime, d)).length,
      pomo: allPomo.filter((p) => isSameDay(p.startTime, d)).length
    });
  }
  const maxDone = Math.max(1, ...last7.map((x) => x.done));
  const maxPomo = Math.max(1, ...last7.map((x) => x.pomo));

  const tabBtn = (k, label) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}">${label}</button>`;

  const donut = (pct, size = 130) => {
    const r = size / 2 - 8;
    const c = 2 * Math.PI * r;
    return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--border-strong)" stroke-width="10"/>
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--accent)" stroke-width="10"
        stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - pct / 100)}"
        transform="rotate(-90 ${size / 2} ${size / 2})"/>
      <text x="${size / 2}" y="${size / 2 + 6}" text-anchor="middle" font-size="18" font-weight="600" fill="var(--text)">${pct}%</text>
    </svg>`;
  };

  const bars = (data, key, max) => `<div style="display:flex;align-items:flex-end;gap:10px;height:120px">
      ${data
        .map(
          (x) => `<div style="flex:1;height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:6px">
            <div style="width:100%;background:var(--bg-input);border-radius:5px;height:100%;display:flex;align-items:flex-end">
              <div style="width:100%;background:var(--accent);border-radius:5px;height:${(x[key] / max) * 100}%;min-height:2px"></div>
            </div>
            <span style="font-size:11px;color:var(--text-3)">${'日一二三四五六'[x.d.getDay()]}</span>
          </div>`
        )
        .join('')}
    </div>`;

  container.innerHTML = `<div class="stats-wrap">
    <div class="stats-tabs"><div class="seg">
      ${tabBtn('overview', '总览')}${tabBtn('task', '任务')}${tabBtn('focus', '专注')}
    </div></div>
    ${
      tab === 'overview'
        ? `<div class="stats-grid">
            <div class="stat-card full">
              <h3>概览</h3>
              <div class="stat-big">
                <div><div class="v">${todayDone.length}</div><div class="k">今日完成</div></div>
                <div><div class="v">${doneTasks.length}</div><div class="k">总完成</div></div>
                <div><div class="v">${todayMin}<small>m</small></div><div class="k">今日专注时长</div></div>
                <div><div class="v">${allMin}<small>m</small></div><div class="k">总专注时长</div></div>
              </div>
            </div>
            <div class="stat-card">
              <h3>完成率分布</h3>
              <div class="donut">${donut(rate)}
                <div class="legend">
                  <div class="li"><i style="background:var(--accent)"></i>已完成 ${doneTasks.length}</div>
                  <div class="li"><i style="background:var(--border-strong)"></i>未完成 ${tasks.length - doneTasks.length}</div>
                  <div class="li"><i style="background:var(--p1)"></i>已逾期 ${tasks.filter((t) => t.status !== 2 && t.dueDate && t.dueDate < startOfDay().getTime()).length}</div>
                </div>
              </div>
            </div>
            <div class="stat-card">
              <h3>最近番茄</h3>
              <div class="stat-big">
                <div><div class="v">${todayPomo.length}</div><div class="k">今日番茄</div></div>
                <div><div class="v">${allPomo.length}</div><div class="k">总番茄</div></div>
              </div>
              <div style="margin-top:14px">${bars(last7, 'pomo', maxPomo)}</div>
            </div>
          </div>`
        : tab === 'task'
        ? `<div class="stats-grid">
            <div class="stat-card">
              <h3>概览</h3>
              <div class="stat-big">
                <div><div class="v">${todayDone.length}</div><div class="k">完成数</div></div>
                <div><div class="v">${rate}%</div><div class="k">完成率</div></div>
              </div>
            </div>
            <div class="stat-card">
              <h3>完成率分布</h3>
              <div class="donut">${donut(rate)}
                <div class="legend">
                  <div class="li"><i style="background:var(--p1)"></i>逾期完成 0</div>
                  <div class="li"><i style="background:var(--accent)"></i>按时完成 ${todayDone.length}</div>
                  <div class="li"><i style="background:var(--p2)"></i>无日期任务 ${tasks.filter((t) => !t.dueDate).length}</div>
                  <div class="li"><i style="background:var(--border-strong)"></i>未完成 ${tasks.length - doneTasks.length}</div>
                </div>
              </div>
            </div>
            <div class="stat-card full">
              <h3>最近已完成趋势</h3>
              ${bars(last7, 'done', maxDone)}
            </div>
          </div>`
        : `<div class="stats-grid">
            <div class="stat-card full">
              <h3>概览</h3>
              <div class="stat-big">
                <div><div class="v">${todayPomo.length}</div><div class="k">今日番茄</div></div>
                <div><div class="v">${allPomo.length}</div><div class="k">总番茄</div></div>
                <div><div class="v">${todayMin}<small>m</small></div><div class="k">今日专注时长</div></div>
                <div><div class="v">${allMin}<small>m</small></div><div class="k">总专注时长</div></div>
              </div>
            </div>
            <div class="stat-card full">
              <h3>专注趋势</h3>
              ${bars(last7, 'pomo', maxPomo)}
            </div>
            <div class="stat-card full">
              <h3>专注记录</h3>
              ${
                todayPomo.length
                  ? todayPomo
                      .slice()
                      .reverse()
                      .map((p) => {
                        const t = p.taskId ? S.task(p.taskId) : null;
                        return `<div class="pomo-row"><span class="t">${esc(t ? t.title : '未关联任务')}</span><span class="d">${p.duration} 分钟 · ${new Date(p.startTime).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}</span></div>`;
                      })
                      .join('')
                  : `<div style="padding:24px 0;text-align:center;color:var(--text-3);font-size:13px">今天还没有专注记录</div>`
              }
            </div>
          </div>`
    }
  </div>`;

  container.querySelectorAll('[data-tab]').forEach((b) =>
    b.addEventListener('click', () => {
      tab = b.dataset.tab;
      ctx.refreshList();
    })
  );
}
