// 倒数纪念日
import { icon } from '../icons.js';
import { S } from '../store.js';
import { esc, startOfDay, PROJECT_COLORS } from '../util.js';
import { menu, promptDialog, confirmDialog, toast } from '../ui.js';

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
        { label: '编辑', icon: 'edit', onClick: () => editCountdown(id, ctx) },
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
  editCountdown(null, ctx);
}

function editCountdown(id, ctx) {
  const c = id ? (S.state.countdowns || []).find((x) => x.id === id) : null;
  const name = window.prompt('名称', c ? c.name : '');
  if (!name) return;
  const dateStr = window.prompt('日期（YYYY-MM-DD）', c ? new Date(c.date).toISOString().slice(0, 10) : '');
  if (!dateStr) return;
  const date = new Date(dateStr + 'T00:00:00').getTime();
  if (isNaN(date)) { toast('日期格式不对'); return; }
  if (!S.state.countdowns) S.state.countdowns = [];
  if (c) Object.assign(c, { name, date });
  else S.state.countdowns.push({ id: 'cd' + Date.now(), name, date, color: PROJECT_COLORS[S.state.countdowns.length % PROJECT_COLORS.length] });
  S.touch();
  ctx.refreshList();
}
