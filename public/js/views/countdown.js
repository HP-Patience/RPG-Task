// 倒数纪念日
import { icon } from '../icons.js';
import { S } from '../store.js';
import { esc, startOfDay, PROJECT_COLORS } from '../util.js';
import { menu, modal, confirmDialog, toast } from '../ui.js';

export function renderCountdown(container, ctx) {
  const items = (S.state.countdowns || []).slice().sort((a, b) => a.date - b.date);

  container.innerHTML = `<div class="cd-wrap">
    ${items.length
      ? items
          .map((c) => {
            const days = Math.round((startOfDay(c.date) - startOfDay()) / 86400000);
            const d = new Date(c.date);
            const label = days === 0 ? '就是今天' : days > 0 ? `距 ${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} 还有` : `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} 已过`;
            return `<div class="cd-card" data-id="${c.id}">
              <div class="cd-head"><span class="cd-dot" style="background:${c.color}"></span><span>${esc(c.name)}</span></div>
              <div class="cd-num" style="color:${days < 0 ? 'var(--text-3)' : 'var(--accent)'}">${Math.abs(days)}</div>
              <div class="cd-sub">${esc(label)}</div>
            </div>`;
          })
          .join('')
      : `<div class="empty-wrap"><div class="empty-state"><div class="big">还没有倒数日</div><div>添加生日、纪念日或项目截止日，看还剩多少天</div></div></div>`}
  </div>`;

  container.querySelectorAll('.cd-card').forEach((card) => {
    const id = card.dataset.id;
    card.addEventListener('click', (e) => {
      menu(e.currentTarget, [
        { label: '编辑', icon: 'edit', onClick: () => openCountdownTable(ctx) },
        {
          label: '删除', icon: 'trash', danger: true,
          onClick: async () => {
            if (await confirmDialog({ title: '删除倒数日', message: '确定删除？', danger: true, okText: '删除' })) {
              S.state.countdowns = S.state.countdowns.filter((x) => x.id !== id);
              S.touch();
              ctx.refreshList();
            }
          }
        }
      ]);
    });
  });
}

export function addCountdown(ctx) {
  openCountdownTable(ctx);
}

function isoDay(ts) {
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function rowHtml(r) {
  return `<div class="cd-tr" data-row>
    <input class="input" data-f="name" value="${esc(r.name || '')}" placeholder="例如：生日" />
    <input class="input" data-f="date" type="date" value="${r.date || ''}" />
    <input class="cd-color" data-f="color" type="color" value="${r.color || PROJECT_COLORS[0]}" title="颜色" />
    <button class="icon-btn" data-row-del title="删除这一行">${icon('close', 15)}</button>
  </div>`;
}

/* 纪念日设置：一张表格里填名称/日期/颜色，一次保存多条 */
function openCountdownTable(ctx) {
  const list = (S.state.countdowns || []).slice().sort((a, b) => a.date - b.date);
  const draft = list.length
    ? list.map((c) => ({ name: c.name, date: isoDay(c.date), color: c.color || PROJECT_COLORS[0] }))
    : [{ name: '', date: isoDay(Date.now()), color: PROJECT_COLORS[0] }];

  const m = modal({
    title: '纪念日设置',
    width: 660,
    body: `<div class="cd-table">
        <div class="cd-tr cd-th"><span>名称</span><span>日期</span><span>颜色</span><span></span></div>
        <div class="cd-rows">${draft.map(rowHtml).join('')}</div>
        <button class="btn ghost cd-addrow" data-add-row>${icon('plus', 14)} 添加一行</button>
      </div>`,
    footer: `<button class="btn" data-cancel>取消</button><button class="btn primary" data-save>保存</button>`
  });

  const rowsBox = m.box.querySelector('.cd-rows');
  m.box.querySelector('[data-add-row]').onclick = () => {
    rowsBox.insertAdjacentHTML('beforeend', rowHtml({ name: '', date: isoDay(Date.now()), color: PROJECT_COLORS[0] }));
    const names = rowsBox.querySelectorAll('[data-f="name"]');
    names[names.length - 1].focus();
  };
  rowsBox.addEventListener('click', (e) => {
    const del = e.target.closest('[data-row-del]');
    if (del) del.closest('.cd-tr').remove();
  });

  m.box.querySelector('[data-cancel]').onclick = () => m.close();
  m.box.querySelector('[data-save]').onclick = () => {
    const keepId = new Map(list.map((c) => [`${c.name}|${isoDay(c.date)}`, c.id]));
    const out = [];
    rowsBox.querySelectorAll('[data-row]').forEach((row, i) => {
      const name = row.querySelector('[data-f="name"]').value.trim();
      const dateStr = row.querySelector('[data-f="date"]').value;
      if (!name || !dateStr) return;
      const ts = new Date(dateStr + 'T00:00:00').getTime();
      if (isNaN(ts)) return;
      out.push({
        id: keepId.get(`${name}|${dateStr}`) || 'cd' + Date.now() + i,
        name,
        date: ts,
        color: row.querySelector('[data-f="color"]').value || PROJECT_COLORS[0]
      });
    });
    S.state.countdowns = out;
    S.touch();
    m.close();
    ctx.refreshList();
    toast(out.length ? `已保存 ${out.length} 个纪念日` : '已清空纪念日');
  };
}
