// 习惯打卡
import { icon } from '../icons.js';
import { S } from '../store.js';
import { esc, startOfDay, addDays, dayKey, isSameDay, weekStartDate, WEEK_CN, PROJECT_COLORS, hexToRgba } from '../util.js';
import { menu, promptDialog, confirmDialog, modal, toast } from '../ui.js';

const ICONS = ['⭐', '🏃', '📖', '💧', '🧘', '💪', '🌙', '🥗', '🎸', '✍️', '🧹', '☀️'];
let selectedHabit = null;
// 左侧格子显示范围：本周 7 格，或最近 30 天（记录一直保留，随时可以回看）
let habitRange = 7;

export function renderHabits(container, ctx) {
  const habits = S.state.habits.filter((h) => !h.archived);
  const weekStart = weekStartDate(new Date(), 1);
  const days =
    habitRange === 7
      ? Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))
      : Array.from({ length: 30 }, (_, i) => addDays(startOfDay(), i - 29));
  if (!selectedHabit || !habits.some((h) => h.id === selectedHabit)) selectedHabit = habits[0] ? habits[0].id : null;
  const cur = habits.find((h) => h.id === selectedHabit);

  const rangeBar = `<div class="habit-range">
      <div class="seg">
        <button data-range="7" class="${habitRange === 7 ? 'on' : ''}">本周</button>
        <button data-range="30" class="${habitRange === 30 ? 'on' : ''}">近 30 天</button>
      </div>
    </div>`;

  const weekHeader = `<div class="habit-week">
      <div style="width:100%;display:flex;gap:8px;justify-content:flex-end;padding-right:2px">
        ${days
          .map(
            (d) => `<div class="hw"><span>${WEEK_CN[d.getDay()] === '一' ? '周一' : '周' + WEEK_CN[d.getDay()]}</span>
              <span class="circle${isSameDay(d, new Date()) ? ' on' : ''}">${d.getDate()}</span></div>`
          )
          .join('')}
      </div>
    </div>`;

  container.innerHTML = `<div class="habit-wrap">
    <div class="habit-left">
      ${habits.length ? rangeBar : ''}
      ${habits.length && habitRange === 7 ? weekHeader : ''}
      ${
        habits.length
          ? `<div class="habit-grid">${habits
              .map((h) => {
                const streak = S.habitStreak(h);
                const total = Object.keys(h.records || {}).length;
                return `<div class="habit-card${h.id === selectedHabit ? ' active' : ''}" data-id="${h.id}">
                  <div class="habit-head">
                    <div class="habit-ico" style="background:${h.color}1a;color:${h.color}">${esc(h.icon || '⭐')}</div>
                    <div style="flex:1;min-width:0">
                      <div class="habit-name">${esc(h.name)}</div>
                      <div class="habit-sub">${streak} 天 · ${total} 次${h.checkMode === 'auto' || h.checkMode === 'manual' ? ` · 目标 ${h.goal}${h.unit || '次'}` : ''}</div>
                    </div>
                    <button class="row-more" data-more style="opacity:0">${icon('more', 15)}</button>
                  </div>
                  <div class="habit-days${habitRange > 7 ? ' many' : ''}">
                    ${days
                      .map((d) => {
                        const k = dayKey(d);
                        const val = S.habitValue(h, k);
                        const on = val > 0;
                        const full = val >= (h.goal || 1);
                        const showNum = on && (h.checkMode === 'auto' || h.checkMode === 'manual') && val < (h.goal || 1);
                        return `<div class="hd${on ? ' on' : ''}${full ? ' full' : ''}" data-day="${k}" title="${k} · ${val}/${h.goal || 1}"
                          style="${on ? `background:${full ? h.color : hexToRgba(h.color, 0.35)};color:#fff` : ''}">${on ? (showNum ? val : icon('check', 14)) : ''}</div>`;
                      })
                      .join('')}
                  </div>
                </div>`;
              })
              .join('')}</div>`
          : `<div class="empty-wrap"><div class="empty-state"><div class="big">还没有习惯</div><div>添加一个想坚持的习惯，每天打卡</div>
              <button class="btn primary" data-add style="margin-top:8px">${icon('plus', 15)} 新建习惯</button></div></div>`
      }
      ${habits.length ? `<button class="btn ghost" data-add style="margin-top:14px">${icon('plus', 15)} 新建习惯</button>` : ''}
    </div>
    <div class="habit-right">
      ${
        cur
          ? `<div class="habit-stat">
              <div class="stat-cell"><div class="k"><i class="dot" style="background:${cur.color}"></i>月打卡</div><div class="v">${monthCount(cur)}<small> 天</small></div></div>
              <div class="stat-cell"><div class="k"><i class="dot" style="background:${cur.color}"></i>总打卡</div><div class="v">${Object.keys(cur.records || {}).length}<small> 天</small></div></div>
              <div class="stat-cell"><div class="k"><i class="dot warn"></i>月完成率</div><div class="v">${monthRate(cur)}<small> %</small></div></div>
              <div class="stat-cell"><div class="k"><i class="dot warn"></i>当前连续</div><div class="v">${S.habitStreak(cur)}<small> 天</small></div></div>
            </div>
            <div class="pomo-sec" style="margin-top:0">
              <h3>${new Date().getFullYear()}年${new Date().getMonth() + 1}月</h3>
              <div class="habit-cal-head">${['日', '一', '二', '三', '四', '五', '六'].map((w) => `<span>${w}</span>`).join('')}</div>
              <div class="habit-cal">${monthCells(cur)}</div>
            </div>
            <div class="pomo-sec">
              <h3>打卡日志</h3>
              ${
                Object.keys(cur.records || {}).length
                  ? Object.keys(cur.records)
                      .sort()
                      .reverse()
                      .slice(0, 8)
                      .map((k) => `<div class="pomo-row"><span class="t">${k}</span><span class="d">${cur.records[k]} ${esc(cur.unit || '次')}</span></div>`)
                      .join('')
                  : `<div style="font-size:13px;color:var(--text-3);padding:14px 2px">这个月还没有打卡日志</div>`
              }
            </div>`
          : `<div style="color:var(--text-3);font-size:13px;padding:40px 0;text-align:center">选择左侧的习惯查看详情</div>`
      }
    </div>
  </div>`;

  container.querySelectorAll('[data-range]').forEach((btn) =>
    btn.addEventListener('click', () => {
      habitRange = Number(btn.dataset.range) || 7;
      ctx.refreshList();
    })
  );

  container.querySelectorAll('.habit-card').forEach((card) => {
    const id = card.dataset.id;
    card.addEventListener('click', (e) => {
      if (e.target.closest('[data-day]') || e.target.closest('[data-more]')) return;
      selectedHabit = id;
      ctx.refreshList();
    });
    card.querySelectorAll('[data-day]').forEach((cell) =>
      cell.addEventListener('click', async (e) => {
        e.stopPropagation();
        const h = S.state.habits.find((x) => x.id === id);
        const k = cell.dataset.day;
        if ((h.checkMode || 'all') === 'manual') {
          const cur = S.habitValue(h, k);
          const v = await promptDialog({
            title: `记录「${h.name}」`,
            value: String(cur || ''),
            placeholder: `完成量（目标 ${h.goal}${h.unit || '次'}）`,
            okText: '记录'
          });
          if (v === null) return;
          const num = Math.max(0, parseInt(v, 10) || 0);
          h.records = h.records || {};
          if (num) h.records[k] = num;
          else delete h.records[k];
          S.touch();
        } else {
          S.toggleCheckIn(id, new Date(k + 'T00:00:00'));
        }
        selectedHabit = id;
        ctx.refreshList();
      })
    );
    card.querySelector('[data-more]').addEventListener('click', (e) => {
      e.stopPropagation();
      menu(e.currentTarget, [
        { label: '编辑习惯', icon: 'edit', onClick: () => editHabit(id, ctx) },
        { label: '归档', icon: 'inbox', onClick: () => { S.updateHabit(id, { archived: true }); ctx.refreshList(); } },
        { label: '删除', icon: 'trash', danger: true, onClick: async () => {
          if (await confirmDialog({ title: '删除习惯', message: '删除后打卡记录也会一并清除，确定吗？', danger: true, okText: '删除' })) {
            S.removeHabit(id);
            ctx.refreshList();
          }
        } }
      ]);
    });
    card.addEventListener('mouseenter', () => (card.querySelector('[data-more]').style.opacity = '1'));
    card.addEventListener('mouseleave', () => (card.querySelector('[data-more]').style.opacity = '0'));
  });

  // 月历点格子补记
  container.querySelectorAll('.habit-cal [data-ts]').forEach((cell) =>
    cell.addEventListener('click', async () => {
      if (!cur) return;
      const date = new Date(+cell.dataset.ts);
      if ((cur.checkMode || 'all') === 'manual') {
        const k = dayKey(date);
        const now = S.habitValue(cur, k);
        const v = await promptDialog({
          title: `补记「${cur.name}」${date.getMonth() + 1}月${date.getDate()}日`,
          value: String(now || ''),
          placeholder: `完成量（目标 ${cur.goal}${cur.unit || '次'}）`,
          okText: '记录'
        });
        if (v === null) return;
        const num = Math.max(0, parseInt(v, 10) || 0);
        cur.records = cur.records || {};
        if (num) cur.records[k] = num;
        else delete cur.records[k];
        S.touch();
      } else {
        S.toggleCheckIn(cur.id, date);
      }
      ctx.refreshList();
    })
  );

  container.querySelectorAll('[data-add]').forEach((b) => b.addEventListener('click', () => editHabit(null, ctx)));
}

function monthCount(h) {
  const now = new Date();
  return Object.keys(h.records || {}).filter((k) => {
    const [y, m] = k.split('-').map(Number);
    return y === now.getFullYear() && m === now.getMonth() + 1;
  }).length;
}
function monthRate(h) {
  const now = new Date();
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  return Math.round((monthCount(h) / daysInMonth) * 100);
}
function monthCells(h) {
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth(), 1);
  const startPad = first.getDay();
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < startPad; i++) cells.push('<div></div>');
  for (let d = 1; d <= daysInMonth; d++) {
    const dt = new Date(now.getFullYear(), now.getMonth(), d);
    const val = S.habitValue(h, dayKey(dt));
    const on = val > 0;
    const full = val >= (h.goal || 1);
    const showNum = on && !full && (h.checkMode === 'auto' || h.checkMode === 'manual');
    const isToday = dt.toDateString() === now.toDateString();
    cells.push(`<div class="hcell${isToday ? ' today' : ''}" data-ts="${dt.getTime()}" title="${dayKey(dt)}"><span class="hn">${d}</span><span class="hdot${on ? ' on' : ''}" style="${on ? `background:${full ? h.color : hexToRgba(h.color, 0.35)}` : ''}">${on ? (showNum ? `<i>${val}</i>` : icon('check', 11)) : ''}</span></div>`);
  }
  return cells.join('');
}

function editHabit(id, ctx) {
  const h = id ? S.state.habits.find((x) => x.id === id) : null;
  let iconv = h ? h.icon : ICONS[0];
  let color = h ? h.color : PROJECT_COLORS[0];
  let cmode = h ? h.checkMode || 'all' : 'all';
  const m = modal({
    title: h ? '编辑习惯' : '添加习惯',
    width: 460,
    body: `<div class="field"><label>名称</label><input class="input" id="h-name" value="${esc(h ? h.name : '')}" placeholder="例如：喝水" /></div>
      <div class="field"><label>图标</label><div class="swatches" id="h-icons">
        ${ICONS.map((i) => `<button class="swatch" data-i="${i}" style="background:var(--bg-input);display:flex;align-items:center;justify-content:center;font-size:15px">${i}</button>`).join('')}
      </div></div>
      <div class="field"><label>颜色</label><div class="swatches" id="h-colors">
        ${PROJECT_COLORS.map((c) => `<span class="swatch" data-c="${c}" style="background:${c}"></span>`).join('')}
      </div></div>
      <div class="row">
        <div class="field" style="flex:1;margin:0"><label>目标</label><input class="input" id="h-goal" type="number" min="1" value="${h ? h.goal : 1}" /></div>
        <div class="field" style="flex:1;margin:0"><label>单位</label><input class="input" id="h-unit" value="${esc(h ? h.unit : '次')}" /></div>
      </div>
      <div class="field"><label>打卡时</label>
        <div class="hmodes" id="h-modes">
          <button data-m="auto" class="${h && h.checkMode === 'auto' ? 'on' : ''}">
            <b>自动记录</b><span>每点一次记一个固定量，如喝完一杯水</span></button>
          <button data-m="manual" class="${h && h.checkMode === 'manual' ? 'on' : ''}">
            <b>手动记录</b><span>每次输入完成量，如背了几页单词</span></button>
          <button data-m="all" class="${!h || h.checkMode === 'all' ? 'on' : ''}">
            <b>完成全部</b><span>点一次直接完成目标，如早睡</span></button>
        </div>
      </div>
      <div class="field"><label>分组</label>
        <select class="input" id="h-group">
          <option value="morning" ${h && h.group === 'morning' ? 'selected' : ''}>上午</option>
          <option value="afternoon" ${h && h.group === 'afternoon' ? 'selected' : ''}>下午</option>
          <option value="evening" ${h && h.group === 'evening' ? 'selected' : ''}>晚上</option>
          <option value="anytime" ${!h || !h.group || h.group === 'anytime' ? 'selected' : ''}>其他</option>
        </select>
      </div>`,
    footer: `<button class="btn" data-cancel>取消</button><button class="btn primary" data-save>保存</button>`
  });
  const paint = () => {
    m.box.querySelectorAll('#h-icons .swatch').forEach((b) => (b.style.borderColor = b.dataset.i === iconv ? 'var(--text)' : 'transparent'));
    m.box.querySelectorAll('#h-colors .swatch').forEach((b) => (b.style.borderColor = b.dataset.c === color ? 'var(--text)' : 'transparent'));
  };
  m.box.querySelectorAll('#h-icons .swatch').forEach((b) => b.addEventListener('click', () => { iconv = b.dataset.i; paint(); }));
  m.box.querySelectorAll('#h-modes button').forEach((b) =>
    b.addEventListener('click', () => {
      cmode = b.dataset.m;
      m.box.querySelectorAll('#h-modes button').forEach((x) => x.classList.toggle('on', x === b));
    })
  );
  m.box.querySelectorAll('#h-colors .swatch').forEach((b) => b.addEventListener('click', () => { color = b.dataset.c; paint(); }));
  paint();
  m.box.querySelector('#h-name').focus();
  m.box.querySelector('[data-cancel]').onclick = () => m.close();
  m.box.querySelector('[data-save]').onclick = () => {
    const name = m.box.querySelector('#h-name').value.trim();
    if (!name) { toast('请填写习惯名称'); return; }
    const patch = {
      name, icon: iconv, color,
      goal: Math.max(1, parseInt(m.box.querySelector('#h-goal').value, 10) || 1),
      unit: m.box.querySelector('#h-unit').value.trim() || '次',
      checkMode: cmode,
      group: m.box.querySelector('#h-group').value
    };
    if (h) S.updateHabit(h.id, patch);
    else {
      const nh = S.addHabit(patch);
      selectedHabit = nh.id;
    }
    m.close();
    ctx.refreshList();
  };
}
