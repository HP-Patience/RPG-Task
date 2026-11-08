// 习惯打卡
import { icon } from '../icons.js';
import { S } from '../store.js';
import { esc, startOfDay, addDays, dayKey, isSameDay, weekStartDate, WEEK_CN, fmtTime } from '../util.js';
import { menu, promptDialog, confirmDialog, modal, toast } from '../ui.js';
import { PROJECT_COLORS } from '../util.js';

const ICONS = ['⭐', '🏃', '📖', '💧', '🧘', '💪', '🌙', '🥗', '🎸', '✍️', '🧹', '☀️'];

export function renderHabits(container, ctx) {
  const weekStart = weekStartDate(new Date(), 1);
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const habits = S.state.habits.filter((h) => !h.archived);

  const totalChecks = habits.reduce((n, h) => n + Object.keys(h.records || {}).length, 0);
  const todayDone = habits.filter((h) => (h.records || {})[dayKey(new Date())]).length;

  container.innerHTML = `<div class="habit-wrap">
    <div class="pomo-stats" style="margin-bottom:18px">
      <div class="stat-card"><span class="k">习惯数</span><span class="v">${habits.length}</span></div>
      <div class="stat-card"><span class="k">今日完成</span><span class="v">${todayDone}<span style="font-size:12px;color:var(--text-3)"> / ${habits.length}</span></span></div>
      <div class="stat-card"><span class="k">累计打卡</span><span class="v">${totalChecks}</span></div>
    </div>

    <div style="display:flex;align-items:center;gap:12px;padding:0 6px 8px;color:var(--text-3);font-size:11.5px">
      <div style="width:30px;flex:none"></div>
      <div class="habit-main">习惯</div>
      <div class="habit-days" style="justify-content:flex-end">
        ${days.map((d) => `<div style="width:34px;text-align:center">${WEEK_CN[d.getDay()]}<div style="font-size:11px;opacity:.75">${d.getDate()}</div></div>`).join('')}
      </div>
      <div class="habit-streak">连续</div>
      <div style="width:22px;flex:none"></div>
    </div>

    ${
      habits.length
        ? habits
            .map((h) => {
              const streak = S.habitStreak(h);
              return `<div class="habit-row" data-id="${h.id}">
                <div class="habit-ico" style="background:${h.color}">${esc(h.icon || '⭐')}</div>
                <div class="habit-main">
                  <div class="habit-name">${esc(h.name)}</div>
                  <div class="habit-sub">目标 ${h.goal} ${esc(h.unit || '次')} · 共 ${Object.keys(h.records || {}).length} 次</div>
                </div>
                <div class="habit-days">
                  ${days
                    .map((d) => {
                      const k = dayKey(d);
                      const on = !!(h.records || {})[k];
                      return `<div class="hd${on ? ' on' : ''}${isSameDay(d, new Date()) ? ' today' : ''}" data-day="${k}" title="${k}" style="${
                        on ? `background:${h.color};border-color:${h.color};color:#fff` : ''
                      }">${on ? icon('check', 15) : d.getDate()}</div>`;
                    })
                    .join('')}
                </div>
                <div class="habit-streak">${streak ? `<span style="color:var(--p2)">${icon('fire', 13)}</span> ${streak} 天` : '—'}</div>
                <button class="row-more" data-more style="opacity:0">${icon('more', 15)}</button>
              </div>`;
            })
            .join('')
        : `<div class="empty-state"><div class="big">还没有习惯</div><div>添加一个想坚持的习惯，每天打卡</div></div>`
    }

    <button class="btn" data-add style="margin-top:14px">${icon('plus', 14)} 新建习惯</button>
  </div>`;

  container.querySelectorAll('.habit-row').forEach((row) => {
    const id = row.dataset.id;
    row.querySelectorAll('[data-day]').forEach((cell) =>
      cell.addEventListener('click', () => {
        const h = S.state.habits.find((x) => x.id === id);
        const k = cell.dataset.day;
        h.records = h.records || {};
        if (h.records[k]) delete h.records[k];
        else h.records[k] = h.goal || 1;
        S.touch();
        ctx.refreshList();
      })
    );
    row.querySelector('[data-more]').addEventListener('click', (e) => {
      e.stopPropagation();
      menu(e.currentTarget, [
        { label: '编辑习惯', icon: 'edit', onClick: () => editHabit(id, ctx) },
        { label: '归档', icon: 'inbox', onClick: () => { S.updateHabit(id, { archived: true }); ctx.refreshList(); } },
        {
          label: '删除',
          icon: 'trash',
          danger: true,
          onClick: async () => {
            if (await confirmDialog({ title: '删除习惯', message: '删除后打卡记录也会一并清除，确定吗？', danger: true, okText: '删除' })) {
              S.removeHabit(id);
              ctx.refreshList();
            }
          }
        }
      ]);
    });
    row.addEventListener('mouseenter', () => (row.querySelector('[data-more]').style.opacity = '1'));
    row.addEventListener('mouseleave', () => (row.querySelector('[data-more]').style.opacity = '0'));
  });

  container.querySelector('[data-add]').addEventListener('click', () => editHabit(null, ctx));
}

function editHabit(id, ctx) {
  const h = id ? S.state.habits.find((x) => x.id === id) : null;
  let icon = h ? h.icon : ICONS[0];
  let color = h ? h.color : PROJECT_COLORS[0];
  const m = modal({
    title: h ? '编辑习惯' : '新建习惯',
    width: 440,
    body: `<div class="field"><label>名称</label><input class="input" id="h-name" value="${esc(h ? h.name : '')}" placeholder="例如：每天阅读 30 分钟" /></div>
      <div class="field"><label>图标</label><div class="swatches" id="h-icons">
        ${ICONS.map((i) => `<button class="swatch" data-i="${i}" style="background:var(--bg-input);display:flex;align-items:center;justify-content:center;font-size:15px">${i}</button>`).join('')}
      </div></div>
      <div class="field"><label>颜色</label><div class="swatches" id="h-colors">
        ${PROJECT_COLORS.map((c) => `<span class="swatch" data-c="${c}" style="background:${c}"></span>`).join('')}
      </div></div>
      <div class="row">
        <div class="field" style="flex:1;margin:0"><label>目标</label><input class="input" id="h-goal" type="number" min="1" value="${h ? h.goal : 1}" /></div>
        <div class="field" style="flex:1;margin:0"><label>单位</label><input class="input" id="h-unit" value="${esc(h ? h.unit : '次')}" /></div>
      </div>`,
    footer: `<button class="btn" data-cancel>取消</button><button class="btn primary" data-save>保存</button>`
  });
  const paint = () => {
    m.box.querySelectorAll('#h-icons .swatch').forEach((b) => (b.style.borderColor = b.dataset.i === icon ? 'var(--text)' : 'transparent'));
    m.box.querySelectorAll('#h-colors .swatch').forEach((b) => (b.style.borderColor = b.dataset.c === color ? 'var(--text)' : 'transparent'));
  };
  m.box.querySelectorAll('#h-icons .swatch').forEach((b) => b.addEventListener('click', () => { icon = b.dataset.i; paint(); }));
  m.box.querySelectorAll('#h-colors .swatch').forEach((b) => b.addEventListener('click', () => { color = b.dataset.c; paint(); }));
  paint();
  m.box.querySelector('#h-name').focus();
  m.box.querySelector('[data-cancel]').onclick = () => m.close();
  m.box.querySelector('[data-save]').onclick = () => {
    const name = m.box.querySelector('#h-name').value.trim();
    if (!name) {
      toast('请填写习惯名称');
      return;
    }
    const patch = {
      name,
      icon,
      color,
      goal: Math.max(1, parseInt(m.box.querySelector('#h-goal').value, 10) || 1),
      unit: m.box.querySelector('#h-unit').value.trim() || '次'
    };
    if (h) S.updateHabit(h.id, patch);
    else S.addHabit(patch);
    m.close();
    ctx.refreshList();
  };
}
