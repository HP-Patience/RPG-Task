// 统计：总览 / 任务 / 专注 / 回顾
import { S } from '../store.js';
import { esc, addDays, isSameDay, startOfDay } from '../util.js';

let tab = 'overview';
let reviewPeriod = 'week';

const REVIEW_PERIODS = [
  { k: 'week', label: '本周' },
  { k: 'lastWeek', label: '上周' },
  { k: 'days:30', label: '近 30 天' }
];

// 回顾由服务端统一算（lib/review.cjs），这里只缓存渲染结果，数据一变就失效
const reviewCache = new Map();
S.on('saved', () => reviewCache.clear());
S.on('player-change', () => reviewCache.clear());

async function loadReview(period, ctx) {
  try {
    const res = await fetch(`/api/review?period=${encodeURIComponent(period)}`);
    const j = await res.json().catch(() => null);
    if (!j || !j.ok) return;
    reviewCache.set(period, j.report);
    if (tab === 'review' && reviewPeriod === period) ctx.refreshList();
  } catch (_) { /* 服务没起来就下次再说 */ }
}

/* ------------------------------ 回顾 ------------------------------ */

function bar(value, max, width = 100) {
  const pct = max ? Math.max(0, Math.min(1, value / max)) : 0;
  return `<span class="review-bar"><i style="width:${(pct * 100).toFixed(1)}%"></i></span>`;
}

function deltaText(n, unit = '%') {
  if (n === null || n === undefined) return '<span class="review-delta flat">上期无记录</span>';
  if (n === 0) return '<span class="review-delta flat">±0%</span>';
  return `<span class="review-delta ${n > 0 ? 'up' : 'down'}">${n > 0 ? '+' : ''}${n}${unit}</span>`;
}

function reviewHtml(r) {
  const c = r.current;
  const d = r.delta;
  const spendMax = Math.max(1, ...c.spend.map((s) => s.gold));
  const bucketMax = Math.max(1, ...c.buckets.map((b) => b.count));
  const dayMax = Math.max(1, ...r.daily.map((x) => x.done), ...(r.prevDaily || []).map((x) => x.done));

  const spend = c.spend.length
    ? c.spend.map((s) => `<div class="review-row">
        <span class="review-row-label">${esc(s.label)}</span>
        ${bar(s.gold, spendMax)}
        <span class="review-row-num">${s.gold} 金</span>
      </div>`).join('')
    : '<p class="rpg-empty">这期没有花钱</p>';

  const buckets = c.buckets.map((b) => `<div class="review-row">
      <span class="review-row-label">${b.label}</span>
      ${bar(b.count, bucketMax)}
      <span class="review-row-num">${b.count} 个${b.count ? ` · 均 ${Math.round(b.xp / b.count)} XP` : ''}</span>
    </div>`).join('');

  const days = r.daily.map((x, i) => {
    const pv = (r.prevDaily || [])[i] || { done: 0 };
    return `<div class="review-day">
      <div class="rd-pair">
        <div class="rd-col cur"><i style="height:${Math.max(2, (x.done / dayMax) * 100)}%"></i></div>
        <div class="rd-col prev"><i style="height:${Math.max(2, (pv.done / dayMax) * 100)}%"></i></div>
      </div>
      <div class="rd-label">${x.label}</div>
      <div class="rd-num">${x.done || ''}${pv.done ? `<em>${pv.done}</em>` : ''}</div>
    </div>`;
  }).join('');

  const compare = (r.compare || []).map((x) => {
    const max = Math.max(x.cur, x.prev, 1);
    return `<div class="cmp-row">
      <span class="cmp-label">${esc(x.label)}</span>
      <div class="cmp-bars">
        <div class="cmp-bar cur"><i style="width:${(x.cur / max) * 100}%"></i></div>
        <div class="cmp-bar prev"><i style="width:${(x.prev / max) * 100}%"></i></div>
      </div>
      <span class="cmp-nums"><b>${x.cur}${esc(x.unit)}</b><em>${x.prev}${esc(x.unit)}</em></span>
    </div>`;
  }).join('');

  const top = c.top.length
    ? c.top.map((t) => `<div class="review-top">
        <span class="rt-xp">+${t.xp} XP</span>
        <span class="rt-title">${esc(t.title)}</span>
        ${t.complexity ? `<span class="rt-diff">难度 +${t.complexity}</span>` : ''}
      </div>`).join('')
    : '<p class="rpg-empty">这期还没有完成记录</p>';

  return `<div class="stats-grid">
    <div class="stat-card full">
      <h3>${esc(r.label)} · ${esc(r.fromDate)} ~ ${esc(r.toDate)}</h3>
      <div class="stat-big review-kpi">
        <div><div class="v">${c.done}${c.subs ? `<small>+${c.subs}</small>` : ''}</div><div class="k">完成任务 ${deltaText(d.done)}</div></div>
        <div><div class="v">${c.xp}<small>XP</small></div><div class="k">获得经验 ${deltaText(d.xp)}</div></div>
        <div><div class="v ${c.goldNet < 0 ? 'neg' : c.goldNet > 0 ? 'pos' : ''}">${c.goldNet >= 0 ? '+' : ''}${c.goldNet}</div><div class="k">净金币（收 ${c.goldIn} / 支 ${c.goldOut}）</div></div>
        <div><div class="v">${(c.minutes / 60).toFixed(1)}<small>h</small></div><div class="k">专注 ${c.pomodoros} 个番茄 ${deltaText(d.minutes)}</div></div>
      </div>
    </div>

    <div class="stat-card">
      <h3>本周 vs 上周</h3>
      <div class="cmp-legend"><span class="dot cur"></span>本期<span class="dot prev"></span>上期</div>
      <div class="cmp-rows">${compare}</div>
    </div>

    <div class="stat-card">
      <h3>金币去向</h3>
      <div class="review-rows">${spend}</div>
    </div>

    <div class="stat-card">
      <h3>难度分布</h3>
      <div class="review-rows">${buckets}</div>
      <p class="rpg-tip">平均每任务 ${c.avgXp} XP · 平均难度 ${c.avgComplexity}</p>
    </div>

    <div class="stat-card">
      <h3>最值钱的几个</h3>
      <div class="review-tops">${top}</div>
    </div>

    <div class="stat-card full">
      <h3>每日完成 <span class="cmp-legend inline"><span class="dot cur"></span>本期<span class="dot prev"></span>上期</span></h3>
      <div class="review-days">${days}</div>
    </div>

    <div class="stat-card full">
      <h3>看点</h3>
      <div class="review-insights">
        ${r.insights.map((s) => `<div class="ri"><span>·</span>${esc(s)}</div>`).join('')}
      </div>
    </div>
  </div>`;
}

/* ------------------------------ 主渲染 ------------------------------ */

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

  const overview = `<div class="stats-grid">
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
    </div>`;

  const taskTab = `<div class="stats-grid">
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
    </div>`;

  const focusTab = `<div class="stats-grid">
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
    </div>`;

  const cached = reviewCache.get(reviewPeriod);
  const reviewTab = `<div class="review-wrap">
      <div class="review-periods">
        <div class="seg">${REVIEW_PERIODS.map((p) => `<button data-period="${p.k}" class="${reviewPeriod === p.k ? 'on' : ''}">${p.label}</button>`).join('')}</div>
      </div>
      ${cached ? reviewHtml(cached) : '<div class="stat-card full"><h3>回顾</h3><p class="rpg-empty">正在汇总…</p></div>'}
    </div>`;

  const body = tab === 'review' ? reviewTab : tab === 'task' ? taskTab : tab === 'focus' ? focusTab : overview;

  container.innerHTML = `<div class="stats-wrap">
    <div class="stats-tabs"><div class="seg">
      ${tabBtn('overview', '总览')}${tabBtn('task', '任务')}${tabBtn('focus', '专注')}${tabBtn('review', '回顾')}
    </div></div>
    ${body}
  </div>`;

  container.querySelectorAll('[data-tab]').forEach((b) =>
    b.addEventListener('click', () => {
      tab = b.dataset.tab;
      ctx.refreshList();
    })
  );

  container.querySelectorAll('[data-period]').forEach((b) =>
    b.addEventListener('click', () => {
      reviewPeriod = b.dataset.period;
      ctx.refreshList();
    })
  );

  if (tab === 'review' && !cached) loadReview(reviewPeriod, ctx);
}
