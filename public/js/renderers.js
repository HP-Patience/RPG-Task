// 任务行等可复用片段
import { icon, checkIcon } from './icons.js';
import { esc, startOfDay, fmtTime, WEEK_CN } from './util.js';
import { S, repeatText } from './store.js';

export function dateLabel(task) {
  if (!task.dueDate) return null;
  const completed = task.status === 2;
  const d = new Date(task.dueDate);
  const diff = Math.round((startOfDay(d) - startOfDay()) / 86400000);
  let text;
  if (diff === 0) text = '今天';
  else if (diff === 1) text = '明天';
  else if (diff === 2) text = '后天';
  else if (diff === -1) text = '昨天';
  else if (diff > 2 && diff < 7) text = '周' + WEEK_CN[d.getDay()];
  else if (diff < -1 && diff > -7) text = '周' + WEEK_CN[d.getDay()];
  else if (d.getFullYear() === new Date().getFullYear()) text = `${d.getMonth() + 1}月${d.getDate()}日`;
  else text = `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
  if (!task.allDay) text += ' ' + fmtTime(d);
  let cls = 'date';
  if (!completed) {
    if (diff < 0) cls += ' overdue';
    else if (diff === 0) cls += ' today';
    else if (diff === 1) cls += ' tomorrow';
  }
  return { text, cls };
}

export function metaHtml(task, opts = {}) {
  const bits = [];
  if (task.pinnedTime) bits.push(`<span class="meta-chip">${icon('star', 12)}</span>`);
  if (task.repeat) bits.push(`<span class="meta-chip">${icon('repeat', 12)}</span>`);
  if (task.content && task.content.trim()) bits.push(`<span class="meta-chip">${icon('note', 12)}</span>`);
  if (task.reminders && task.reminders.length) bits.push(`<span class="meta-chip">${icon('bell', 12)}</span>`);
  const dl = dateLabel(task);
  if (dl) bits.push(`<span class="meta-chip ${dl.cls}">${icon('clock', 12)}${esc(dl.text)}</span>`);
  if (!opts.hideTags) {
    for (const g of (task.tags || []).slice(0, 3)) bits.push(`<span class="tag-chip">#${esc(g)}</span>`);
    if ((task.tags || []).length > 3) bits.push(`<span class="tag-chip">+${task.tags.length - 3}</span>`);
  }
  if (task.priority) bits.push(`<span class="prio-flag p${task.priority}">${icon('flag', 13)}</span>`);
  return bits.join('');
}

export function sublineHtml(task) {
  const kids = S.children(task.id);
  if (!kids.length) return '';
  const done = kids.filter((k) => k.status === 2).length;
  const pct = Math.round((done / kids.length) * 100);
  return `<div class="task-sub"><span class="sub-count">${icon('list', 11)}<span>${done}/${kids.length}</span>
    <span class="bar"><i style="width:${pct}%"></i></span></span></div>`;
}

export function taskRowHtml(task, opts = {}) {
  const done = task.status === 2;
  return `<div class="task-row${done ? ' done' : ''}${opts.selected ? ' selected' : ''}" data-id="${task.id}" ${
    opts.draggable === false ? '' : 'draggable="true"'
  }>
    <div class="check${task.priority ? ' p' + task.priority : ''}" data-check>${checkIcon(11)}</div>
    <div class="task-main">
      <div class="task-line">
        <div class="task-title">${highlight(task.title, opts.highlight)}</div>
        <div class="task-meta">${metaHtml(task, opts)}</div>
        ${opts.noMore ? '' : `<button class="row-more" data-more>${icon('more', 15)}</button>`}
      </div>
      ${sublineHtml(task)}
    </div>
  </div>`;
}

export function highlight(text, q) {
  const safe = esc(text || '');
  if (!q) return safe;
  try {
    const re = new RegExp('(' + q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi');
    return safe.replace(re, '<span class="hl">$1</span>');
  } catch (_) {
    return safe;
  }
}

/* -------------------------- 行交互（列表通用） -------------------------- */
export function bindRows(root, ctx, opts = {}) {
  root.querySelectorAll('.task-row').forEach((row) => {
    const id = row.dataset.id;

    row.addEventListener('click', (e) => {
      if (e.target.closest('[data-check]')) return;
      if (e.target.closest('[data-more]')) return;
      ctx.openTask(id);
    });

    row.querySelector('[data-check]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      const res = S.toggleTask(id);
      if (res && res.repeated) {
        ctx.toast('已完成，下次：' + new Date(res.next).toLocaleDateString('zh-CN'));
      }
      ctx.refresh();
    });

    row.querySelector('[data-more]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      ctx.taskMenu(id, row.querySelector('[data-more]'));
    });

    row.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      ctx.taskMenu(id, { getBoundingClientRect: () => new DOMRect(e.clientX, e.clientY, 0, 0) });
    });

    if (opts.draggable !== false) {
      row.addEventListener('dragstart', (e) => {
        e.dataTransfer.setData('text/task', id);
        e.dataTransfer.effectAllowed = 'move';
        row.classList.add('dragging');
      });
      row.addEventListener('dragend', () => row.classList.remove('dragging'));
      row.addEventListener('dragover', (e) => {
        e.preventDefault();
        const r = row.getBoundingClientRect();
        const after = e.clientY > r.top + r.height / 2;
        row.classList.toggle('drop-above', !after);
        row.classList.toggle('drop-below', after);
      });
      row.addEventListener('dragleave', () => row.classList.remove('drop-above', 'drop-below'));
      row.addEventListener('drop', (e) => {
        e.preventDefault();
        row.classList.remove('drop-above', 'drop-below');
        const dragId = e.dataTransfer.getData('text/task');
        if (!dragId || dragId === id) return;
        const r = row.getBoundingClientRect();
        const after = e.clientY > r.top + r.height / 2;
        S.reorder(dragId, id, after);
        ctx.refresh();
      });
    }
  });
}

export function taskMenuItems(id, ctx) {
  const t = S.task(id);
  if (!t) return [];
  const items = [];
  items.push({ label: '编辑', icon: 'edit', onClick: () => ctx.openTask(id) });
  items.push({
    label: t.status === 2 ? '标记未完成' : '标记完成',
    icon: 'check',
    onClick: () => {
      S.toggleTask(id);
      ctx.refresh();
    }
  });
  items.push({ sep: true });
  items.push({ label: '日期', icon: 'calendar', onClick: () => ctx.pickDateFor(id) });
  items.push({ label: '优先级', icon: 'flag', onClick: () => ctx.prioMenu(id) });
  items.push({ label: '移动到清单', icon: 'folder', onClick: () => ctx.moveTaskMenu(id) });
  if (t.parentId) items.push({ label: '转为独立任务', icon: 'arrowUp', onClick: () => { S.updateTask(id, { parentId: null }); ctx.refresh(); } });
  items.push({ sep: true });
  items.push({ label: '复制任务', icon: 'note', onClick: () => ctx.duplicateTask(id) });
  if (t.deleted) {
    items.push({ label: '恢复', icon: 'reset', onClick: () => { S.restoreTask(id); ctx.refresh(); } });
    items.push({ label: '彻底删除', icon: 'trash', danger: true, onClick: () => ctx.purgeTask(id) });
  } else {
    items.push({ label: '删除', icon: 'trash', danger: true, onClick: () => { S.removeTask(id); ctx.refresh(); } });
  }
  return items;
}

export function repeatLabel(t) {
  return t.repeat ? repeatText(t.repeat) : '';
}
