// 右侧任务详情面板
import { icon, checkIcon } from './icons.js';
import { S, repeatText, nextRepeatDate } from './store.js';
import { esc, fmtDateTime, fmtFullDate, startOfDay, addDays, pad, renderMarkdown, fmtTime, WEEK_CN } from './util.js';
import { datePicker, menu, toast, promptDialog, confirmDialog } from './ui.js';
import { dateLabel } from './renderers.js';

const PRIO_LABEL = { 0: '无优先级', 1: '低优先级', 2: '中优先级', 3: '高优先级' };
const PRIO_COLOR = { 0: 'var(--text-3)', 1: 'var(--p3)', 2: 'var(--p2)', 3: 'var(--p1)' };

export function renderDetail(container, ctx) {
  const t = S.task(ctx.selectedTaskId);
  if (!t || t.deleted) {
    container.classList.add('hidden');
    container.innerHTML = '';
    return;
  }
  container.classList.remove('hidden');
  const done = t.status === 2;
  const proj = S.project(t.projectId);
  const kids = S.children(t.id);

  container.innerHTML = `
    <div class="dt-head">
      <span class="dt-title-label">任务详情</span>
      <button class="icon-btn" data-act="pin" title="${t.pinnedTime ? '取消置顶' : '置顶'}">${icon('star', 16)}</button>
      <button class="icon-btn" data-act="more" title="更多">${icon('more', 16)}</button>
      <button class="icon-btn" data-act="close" title="关闭">${icon('close', 17)}</button>
    </div>
    <div class="dt-scroll">
      <div class="dt-check">
        <div class="check ${done ? 'done' : ''}${t.priority ? ' p' + t.priority : ''}" data-check style="${done ? 'background:var(--text-3);border-color:var(--text-3);color:#fff' : ''}">${checkIcon(11)}</div>
        <span style="font-size:12px;color:var(--text-3)">${done ? '已完成' : '标记完成'}</span>
      </div>
      <textarea class="dt-title" rows="1" placeholder="任务标题">${esc(t.title)}</textarea>
      <div class="dt-props">
        ${propRow('date', 'clock', t.dueDate ? dateLabel(t) : null, '日期')}
        ${propRow('priority', 'flag', t.priority ? { text: PRIO_LABEL[t.priority], color: PRIO_COLOR[t.priority] } : null, '优先级')}
        ${propRow('reminder', 'bell', t.reminders && t.reminders.length ? { text: reminderText(t) } : null, '提醒')}
        ${propRow('repeat', 'repeat', t.repeat ? { text: repeatText(t.repeat) } : null, '重复')}
        ${propRow('tags', 'tag', t.tags && t.tags.length ? { text: t.tags.map((g) => '#' + g).join(' ') } : null, '标签')}
        ${propRow('project', 'folder', { text: proj ? proj.name : '收集箱' }, '清单')}
      </div>

      <div class="dt-block">
        <div class="dt-block-head">
          <span>子任务</span>
          ${kids.length ? `<span style="color:var(--text-3);font-weight:400">${kids.filter((k) => k.status === 2).length}/${kids.length}</span>` : ''}
        </div>
        <div class="sub-list">
          ${kids
            .map(
              (k) => `<div class="sub-item${k.status === 2 ? ' done' : ''}" data-sub="${k.id}">
                <div class="check" data-subcheck style="${k.status === 2 ? 'background:var(--text-3);border-color:var(--text-3);color:#fff' : ''}">${checkIcon(9)}</div>
                <div class="sub-title" data-subedit>${esc(k.title)}</div>
                <button class="row-more" data-subdel style="opacity:0">${icon('close', 13)}</button>
              </div>`
            )
            .join('')}
          <div class="sub-add">${icon('plus', 14)}<input data-subadd placeholder="添加子任务" /></div>
        </div>
      </div>

      <div class="dt-block">
        <div class="dt-block-head">
          <span>备注</span>
          <span class="spacer"></span>
          <div class="seg" data-mdseg>
            <button class="${ctx.mdPreview ? '' : 'on'}" data-md="edit">编辑</button>
            <button class="${ctx.mdPreview ? 'on' : ''}" data-md="preview">预览</button>
          </div>
        </div>
        <div data-mdbox></div>
      </div>

      <div class="dt-meta">
        <span>创建于 ${esc(fmtDateTime(t.createdTime))}</span>
        ${t.completedTime ? `<span>完成于 ${esc(fmtDateTime(t.completedTime))}</span>` : ''}
        ${t.modifiedTime ? `<span>修改于 ${esc(fmtDateTime(t.modifiedTime))}</span>` : ''}
      </div>
    </div>
    <div class="dt-foot">
      <button class="icon-btn" data-act="del" title="删除">${icon('trash', 16)}</button>
      <button class="icon-btn" data-act="dup" title="复制">${icon('note', 16)}</button>
      <span class="spacer"></span>
      <button class="btn ghost" data-act="close2">关闭</button>
    </div>`;

  /* ------------------------------- 标题 ------------------------------- */
  const ta = container.querySelector('.dt-title');
  const autosize = () => {
    ta.style.height = 'auto';
    ta.style.height = Math.max(24, ta.scrollHeight) + 'px';
  };
  autosize();
  ta.addEventListener('input', () => {
    autosize();
    S.updateTask(t.id, { title: ta.value }, { reason: 'quiet' });
    ctx.refreshList();
  });
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      ta.blur();
    }
  });

  /* ------------------------------- 完成 ------------------------------- */
  container.querySelector('[data-check]').addEventListener('click', () => {
    const res = S.toggleTask(t.id);
    if (res && res.repeated) toast('已完成，下次：' + fmtFullDate(res.next));
    ctx.refreshAll();
  });

  /* ------------------------------- 属性行 ----------------------------- */
  container.querySelectorAll('[data-prop]').forEach((row) => {
    row.addEventListener('click', (e) => {
      const p = row.dataset.prop;
      if (p === 'date') openDatePicker(row, t, ctx);
      if (p === 'priority') openPriority(row, t, ctx);
      if (p === 'reminder') openReminder(row, t, ctx);
      if (p === 'repeat') openRepeat(row, t, ctx);
      if (p === 'tags') openTags(row, t, ctx);
      if (p === 'project') openProject(row, t, ctx);
    });
  });

  /* ------------------------------- 子任务 ----------------------------- */
  container.querySelectorAll('[data-sub]').forEach((row) => {
    const kid = S.task(row.dataset.sub);
    if (!kid) return;
    row.querySelector('[data-subcheck]').addEventListener('click', (e) => {
      e.stopPropagation();
      S.toggleTask(kid.id);
      ctx.refreshAll();
    });
    const label = row.querySelector('[data-subedit]');
    label.addEventListener('click', () => {
      const input = document.createElement('input');
      input.value = kid.title;
      label.replaceWith(input);
      input.focus();
      input.select();
      const commit = () => {
        const v = input.value.trim();
        if (v) S.updateTask(kid.id, { title: v });
        else S.removeTask(kid.id);
        ctx.refreshAll();
      };
      input.addEventListener('blur', commit);
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') input.blur();
        if (e.key === 'Escape') ctx.refreshAll();
      });
    });
    row.querySelector('[data-subdel]').addEventListener('click', (e) => {
      e.stopPropagation();
      S.removeTask(kid.id);
      ctx.refreshAll();
    });
    row.addEventListener('mouseenter', () => (row.querySelector('[data-subdel]').style.opacity = '1'));
    row.addEventListener('mouseleave', () => (row.querySelector('[data-subdel]').style.opacity = '0'));
  });

  const subAdd = container.querySelector('[data-subadd]');
  subAdd.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    const v = subAdd.value.trim();
    if (!v) return;
    S.addTask({ title: v, parentId: t.id, projectId: t.projectId });
    subAdd.value = '';
    ctx.refreshAll();
    setTimeout(() => {
      const again = container.querySelector('[data-subadd]');
      if (again) again.focus();
    }, 30);
  });

  /* ------------------------------- 备注 ------------------------------- */
  renderNotes(container, t, ctx);

  /* ------------------------------- 底部 ------------------------------- */
  container.querySelector('[data-act="close"]').onclick = () => ctx.closeTask();
  container.querySelector('[data-act="close2"]').onclick = () => ctx.closeTask();
  container.querySelector('[data-act="pin"]').onclick = () => {
    S.updateTask(t.id, { pinnedTime: t.pinnedTime ? null : Date.now() });
    ctx.refreshAll();
  };
  container.querySelector('[data-act="dup"]').onclick = () => ctx.duplicateTask(t.id);
  container.querySelector('[data-act="del"]').onclick = async () => {
    if (await confirmDialog({ title: '删除任务', message: `确定删除「${t.title}」？可以在垃圾桶中找回。`, okText: '删除', danger: true })) {
      S.removeTask(t.id);
      ctx.closeTask();
      ctx.refreshAll();
    }
  };
  container.querySelector('[data-act="more"]').onclick = (e) => ctx.taskMenu(t.id, e.currentTarget);
}

function propRow(key, ico, value, placeholder) {
  return `<div class="prop-row" data-prop="${key}">
    <span class="p-ico">${icon(ico, 16)}</span>
    <span class="p-val ${value ? '' : 'muted'}" ${value && value.color ? `style="color:${value.color}"` : ''}>${
    value ? esc(value.text) : esc(placeholder)
  }</span>
  </div>`;
}

function reminderText(t) {
  const at = t.reminders[0].at;
  if (!t.dueDate) return fmtDateTime(at);
  const diff = Math.round((t.dueDate - at) / 60000);
  if (diff <= 0) return '准时提醒';
  if (diff < 60) return `提前 ${diff} 分钟`;
  if (diff < 1440) return `提前 ${Math.round(diff / 60)} 小时`;
  return `提前 ${Math.round(diff / 1440)} 天`;
}

function renderNotes(container, t, ctx) {
  const box = container.querySelector('[data-mdbox]');
  const seg = container.querySelector('[data-mdseg]');
  const preview = ctx.mdPreview && !!t.content;

  const paint = () => {
    if (preview) {
      box.innerHTML = t.content
        ? `<div class="md-view selectable">${renderMarkdown(t.content)}</div>`
        : `<div class="md-empty">暂无备注</div>`;
      box.querySelector('.md-view')?.addEventListener('click', () => {
        ctx.mdPreview = false;
        renderNotes(container, t, ctx);
        container.querySelector('.md-editor')?.focus();
      });
    } else {
      box.innerHTML = `<textarea class="md-editor" placeholder="添加备注，支持 Markdown…">${esc(t.content || '')}</textarea>`;
      const ta = box.querySelector('.md-editor');
      ta.addEventListener('input', () => {
        t.content = ta.value;
        S.updateTask(t.id, { content: ta.value }, { reason: 'quiet' });
        ctx.refreshList();
      });
    }
    seg.querySelectorAll('[data-md]').forEach((b) => {
      b.classList.toggle('on', (b.dataset.md === 'preview') === preview);
      b.onclick = () => {
        ctx.mdPreview = b.dataset.md === 'preview';
        renderNotes(container, t, ctx);
      };
    });
  };
  paint();
}

/* ------------------------------ 各类弹出层 ------------------------------ */
function openDatePicker(anchor, t, ctx) {
  datePicker(anchor, {
    value: t.dueDate,
    allDay: t.allDay,
    onPick: (ts, allDay) => {
      const patch = { dueDate: ts, allDay };
      if (!ts) patch.reminders = [];
      if (ts && t.repeat && !t.startDate) patch.startDate = ts;
      S.updateTask(t.id, patch);
      ctx.refreshAll();
    }
  });
}

function openPriority(anchor, t, ctx) {
  menu(anchor, [
    { label: '高优先级', icon: 'flag', checked: t.priority === 3, onClick: () => { S.updateTask(t.id, { priority: 3 }); ctx.refreshAll(); } },
    { label: '中优先级', icon: 'flag', checked: t.priority === 2, onClick: () => { S.updateTask(t.id, { priority: 2 }); ctx.refreshAll(); } },
    { label: '低优先级', icon: 'flag', checked: t.priority === 1, onClick: () => { S.updateTask(t.id, { priority: 1 }); ctx.refreshAll(); } },
    { label: '无优先级', icon: 'minus', checked: t.priority === 0, onClick: () => { S.updateTask(t.id, { priority: 0 }); ctx.refreshAll(); } }
  ]);
}

function openReminder(anchor, t, ctx) {
  const opts = [
    { label: '准时', min: 0 },
    { label: '提前 5 分钟', min: 5 },
    { label: '提前 30 分钟', min: 30 },
    { label: '提前 1 小时', min: 60 },
    { label: '提前 1 天', min: 1440 }
  ];
  const items = [];
  if (t.dueDate) {
    for (const o of opts) {
      items.push({
        label: o.label,
        icon: 'bell',
        onClick: () => {
          S.updateTask(t.id, { reminders: [{ id: 'r' + Date.now(), at: t.dueDate - o.min * 60000 }] });
          ctx.refreshAll();
          toast('已设置提醒');
        }
      });
    }
    if (t.reminders && t.reminders.length)
      items.push({ label: '移除提醒', icon: 'close', danger: true, onClick: () => { S.updateTask(t.id, { reminders: [] }); ctx.refreshAll(); } });
  } else {
    items.push({ label2: '先设置任务日期，才能按提前量提醒' });
    items.push({
      label: '1 小时后提醒',
      icon: 'bell',
      onClick: () => {
        S.updateTask(t.id, { reminders: [{ id: 'r' + Date.now(), at: Date.now() + 3600000 }] });
        ctx.refreshAll();
        toast('已设置 1 小时后提醒');
      }
    });
  }
  menu(anchor, items);
}

function openRepeat(anchor, t, ctx) {
  const set = (rule) => {
    S.updateTask(t.id, { repeat: rule });
    ctx.refreshAll();
  };
  const wd = [1, 2, 3, 4, 5];
  menu(anchor, [
    { label: '不重复', icon: 'minus', checked: !t.repeat, onClick: () => set(null) },
    { label: '每天', icon: 'repeat', checked: t.repeat && t.repeat.freq === 'DAILY', onClick: () => set({ freq: 'DAILY', interval: 1 }) },
    { label: '每个工作日', icon: 'repeat', checked: t.repeat && t.repeat.freq === 'WEEKDAY', onClick: () => set({ freq: 'WEEKDAY' }) },
    {
      label: '每周',
      icon: 'repeat',
      checked: t.repeat && t.repeat.freq === 'WEEKLY' && !(t.repeat.byDay || []).length,
      onClick: () => set({ freq: 'WEEKLY', interval: 1, byDay: [new Date(t.dueDate || Date.now()).getDay()] })
    },
    { label: '每月', icon: 'repeat', checked: t.repeat && t.repeat.freq === 'MONTHLY', onClick: () => set({ freq: 'MONTHLY', interval: 1 }) },
    { label: '每年', icon: 'repeat', checked: t.repeat && t.repeat.freq === 'YEARLY', onClick: () => set({ freq: 'YEARLY', interval: 1 }) },
    { sep: true },
    { label: '自定义（每周多天）…', icon: 'settings', onClick: () => customRepeat(t, ctx, wd) }
  ]);
}

function customRepeat(t, ctx, wd) {
  const cur = (t.repeat && t.repeat.byDay) || [];
  const m = document.createElement('div');
  const box = document.createElement('div');
  box.className = 'menu';
  box.style.cssText = 'padding:10px;width:240px';
  box.innerHTML = `<div class="menu-label">每周重复的日期</div>
    <div style="display:flex;gap:4px;padding:4px 6px 10px">
      ${[1, 2, 3, 4, 5, 6, 0]
        .map((d) => `<button class="btn" data-d="${d}" style="width:30px;height:30px;padding:0;justify-content:center;${cur.includes(d) ? 'background:var(--accent);color:#fff' : ''}">${WEEK_CN[d]}</button>`)
        .join('')}
    </div>
    <button class="btn primary" data-ok style="width:100%;justify-content:center">保存</button>`;
  document.body.appendChild(box);
  const sel = new Set(cur);
  box.querySelectorAll('[data-d]').forEach((b) =>
    b.addEventListener('click', () => {
      const d = +b.dataset.d;
      if (sel.has(d)) sel.delete(d);
      else sel.add(d);
      b.style.background = sel.has(d) ? 'var(--accent)' : '';
      b.style.color = sel.has(d) ? '#fff' : '';
    })
  );
  box.querySelector('[data-ok]').onclick = () => {
    const days = Array.from(sel);
    S.updateTask(t.id, { repeat: days.length ? { freq: 'WEEKLY', interval: 1, byDay: days } : null });
    box.remove();
    ctx.refreshAll();
  };
  const r = document.activeElement.getBoundingClientRect();
  box.style.left = Math.min(window.innerWidth - 260, r.left) + 'px';
  box.style.top = Math.min(window.innerHeight - 200, r.bottom + 4) + 'px';
}

function openTags(anchor, t, ctx) {
  const all = S.tagNames();
  const box = menu(anchor, []);
  const render = (q = '') => {
    const list = all.filter((n) => n.toLowerCase().includes(q.toLowerCase()));
    const items = list.map((n) => ({
      label: '#' + n,
      icon: (t.tags || []).includes(n) ? 'check' : 'tag',
      onClick: () => {
        const tags = new Set(t.tags || []);
        if (tags.has(n)) tags.delete(n);
        else tags.add(n);
        S.updateTask(t.id, { tags: Array.from(tags) });
        ctx.refreshAll();
      }
    }));
    box.innerHTML = `<div class="menu-search"><input placeholder="搜索或新建标签" /></div>`;
    for (const it of items) {
      const row = document.createElement('div');
      row.className = 'menu-item';
      row.innerHTML = `${icon(it.icon, 15)}<span>${esc(it.label)}</span>`;
      row.onclick = it.onClick;
      box.appendChild(row);
    }
    if (q && !list.includes(q)) {
      const row = document.createElement('div');
      row.className = 'menu-item';
      row.innerHTML = `${icon('plus', 15)}<span>新建标签「${esc(q)}」</span>`;
      row.onclick = () => {
        S.addTag(q);
        const tags = new Set(t.tags || []);
        tags.add(q);
        S.updateTask(t.id, { tags: Array.from(tags) });
        ctx.refreshAll();
      };
      box.appendChild(row);
    }
    const input = box.querySelector('input');
    input.value = q;
    input.oninput = () => render(input.value.trim());
    setTimeout(() => input.focus(), 0);
  };
  render('');
}

function openProject(anchor, t, ctx) {
  const items = S.projects().map((p) => ({
    label: p.name,
    icon: 'folder',
    checked: p.id === t.projectId,
    onClick: () => {
      S.moveToProject(t.id, p.id);
      ctx.refreshAll();
    }
  }));
  items.push({ sep: true });
  items.push({
    label: '新建清单…',
    icon: 'plus',
    onClick: async () => {
      const name = await promptDialog({ title: '新建清单', placeholder: '清单名称' });
      if (!name) return;
      const p = S.addProject(name, '#4772FA');
      S.moveToProject(t.id, p.id);
      ctx.refreshAll();
    }
  });
  menu(anchor, items);
}
