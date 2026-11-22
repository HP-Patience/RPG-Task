// 奖励：用金币兑换现实里的小确幸（看一集剧、喝杯奶茶…）
import { S } from '../store.js';
import { esc, uid } from '../util.js';
import { icon } from '../icons.js';
import { modal, confirmDialog, menu, toast } from '../ui.js';
import { ensurePlayer, progress } from '../rpg.js';

const SUGGEST = [
  { name: '看一集剧', price: 20, note: '放心看，不内疚', emoji: '📺' },
  { name: '喝杯奶茶', price: 15, note: '少糖', emoji: '🧋' },
  { name: '打一局游戏', price: 30, note: '一小时以内', emoji: '🎮' },
  { name: '睡个懒觉', price: 50, note: '周末专用', emoji: '😴' },
  { name: '买本新书', price: 80, note: '', emoji: '📚' }
];

let elRef = null;
let ctxRef = null;

function fmtDate(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function cardHtml(r, gold) {
  const price = Number(r.price) || 0;
  const afford = gold >= price;
  const times = Number(r.redeemCount) || 0;
  return `<div class="reward-card" data-id="${r.id}">
    <div class="reward-emoji">${esc(r.emoji || '🎁')}</div>
    <div class="reward-main">
      <div class="reward-name">${esc(r.name)}</div>
      ${r.note ? `<div class="reward-note">${esc(r.note)}</div>` : ''}
      ${times ? `<div class="reward-times">已兑换 ${times} 次${r.lastRedeemedAt ? ` · 最近 ${fmtDate(r.lastRedeemedAt)}` : ''}</div>` : ''}
    </div>
    <div class="reward-side">
      <button class="reward-more" data-more title="更多">${icon('more', 15)}</button>
      <span class="reward-price">${price} 金</span>
      <button class="btn ${afford ? 'primary' : ''} reward-btn" data-redeem ${afford ? '' : 'disabled'}
        title="${afford ? '用金币兑换' : `还差 ${price - gold} 金币`}">兑换</button>
    </div>
  </div>`;
}

function emptyHtml() {
  return `<div class="reward-empty">
    <p class="reward-empty-title">还没有奖励</p>
    <p class="reward-empty-sub">先加几个，完成任务攒金币再来换。也可以从下面挑：</p>
    <div class="reward-suggest">
      ${SUGGEST.map((s) => `<button class="reward-chip" data-suggest='${esc(JSON.stringify(s))}'>
        <span>${s.emoji}</span>${esc(s.name)}<em>${s.price}</em>
      </button>`).join('')}
    </div>
    <button class="btn primary" data-act="add-all">一键添加这 ${SUGGEST.length} 个</button>
  </div>`;
}

function openEditor(reward, ctx) {
  const isNew = !reward;
  const cur = reward || { name: '', price: 20, note: '', emoji: '🎁' };
  const body = `<div class="reward-form">
    <label><span>奖励名称</span><input id="rw-name" class="input" value="${esc(cur.name)}" placeholder="例如：看一集剧" maxlength="40" /></label>
    <label><span>价格（金币）</span><input id="rw-price" class="input" type="number" min="0" max="9999" value="${Number(cur.price) || 0}" /></label>
    <label><span>备注</span><input id="rw-note" class="input" value="${esc(cur.note || '')}" placeholder="可选，比如“不许内疚”" maxlength="60" /></label>
    <label><span>图标</span><input id="rw-emoji" class="input" value="${esc(cur.emoji || '🎁')}" maxlength="2" /></label>
  </div>`;

  const m = modal({
    title: isNew ? '添加奖励' : '编辑奖励',
    width: 440,
    body,
    footer: '<button class="btn" data-no>取消</button><button class="btn primary" data-yes>保存</button>',
    onMount: (box, close) => {
      const nameEl = box.querySelector('#rw-name');
      const priceEl = box.querySelector('#rw-price');
      const noteEl = box.querySelector('#rw-note');
      const emojiEl = box.querySelector('#rw-emoji');
      setTimeout(() => nameEl.focus(), 30);

      const save = () => {
        const name = nameEl.value.trim();
        const price = Math.max(0, Math.round(Number(priceEl.value) || 0));
        if (!name) {
          toast('起个名字吧', 'info');
          nameEl.focus();
          return;
        }
        const patch = { name, price, note: noteEl.value.trim(), emoji: emojiEl.value.trim() || '🎁', modifiedTime: Date.now() };
        if (isNew) {
          S.state.rewards = S.state.rewards || [];
          S.state.rewards.push(Object.assign({ id: uid('rw'), createdAt: Date.now(), redeemCount: 0 }, patch));
        } else {
          Object.assign(reward, patch);
        }
        S.touch('rewards');
        close();
        ctx.refreshAll();
        toast(isNew ? '奖励已添加' : '已保存');
      };

      box.querySelector('[data-yes]').onclick = save;
      box.querySelector('[data-no]').onclick = close;
      box.querySelectorAll('input').forEach((input) => {
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
      });
    }
  });
  return m;
}

async function redeem(reward, ctx) {
  const price = Number(reward.price) || 0;
  const ok = await confirmDialog({
    title: '兑换奖励',
    message: `花 ${price} 金币兑换「${reward.name}」？\n换完就好好享受，不用内疚。`,
    okText: '兑换'
  });
  if (!ok) return;

  const res = await S.rpgAction({ action: 'redeem', id: reward.id });
  if (!res.ok) return toast(res.error, 'info');
  ctx.refreshAll();
  toast(`已兑换「${reward.name}」`, 'check');
}

export function renderReward(el, ctx) {
  elRef = el;
  ctxRef = ctx;
  const p = ensurePlayer(S.state);
  const pr = progress(p);
  const list = (S.state.rewards || []).slice().sort((a, b) => (Number(a.price) || 0) - (Number(b.price) || 0));

  el.innerHTML = `<div class="reward-page">
    <header class="reward-head">
      <p class="reward-sub">花金币换点真实的快乐 · 现在有 <b>${pr.gold}</b> 金币</p>
      <button class="btn primary" data-act="add">${icon('plus', 15)} 添加奖励</button>
    </header>
    ${list.length ? `<div class="reward-grid">${list.map((r) => cardHtml(r, pr.gold)).join('')}</div>` : emptyHtml()}
    <p class="reward-hint">奖励来自完成任务得到的金币：完成一个任务 2~5 金，过期任务会扣血。</p>
  </div>`;

  el.querySelector('[data-act="add"]')?.addEventListener('click', () => openEditor(null, ctx));

  el.querySelector('[data-act="add-all"]')?.addEventListener('click', () => {
    S.state.rewards = S.state.rewards || [];
    for (const s of SUGGEST) {
      S.state.rewards.push(Object.assign({ id: uid('rw'), createdAt: Date.now(), redeemCount: 0 }, s));
    }
    S.touch('rewards');
    ctx.refreshAll();
    toast(`已添加 ${SUGGEST.length} 个奖励`);
  });

  el.querySelectorAll('[data-suggest]').forEach((node) => {
    node.addEventListener('click', () => {
      const s = JSON.parse(node.dataset.suggest);
      S.state.rewards = S.state.rewards || [];
      S.state.rewards.push(Object.assign({ id: uid('rw'), createdAt: Date.now(), redeemCount: 0 }, s));
      S.touch('rewards');
      ctx.refreshAll();
      toast(`已添加「${s.name}」`);
    });
  });

  el.querySelectorAll('.reward-card').forEach((node) => {
    const reward = (S.state.rewards || []).find((r) => r.id === node.dataset.id);
    if (!reward) return;

    node.querySelector('[data-redeem]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      redeem(reward, ctx);
    });

    node.querySelector('[data-more]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      menu(e.currentTarget, [
        { label: '编辑', icon: 'edit', onClick: () => openEditor(reward, ctx) },
        {
          label: '兑换一次',
          icon: 'check',
          onClick: () => redeem(reward, ctx)
        },
        { sep: true },
        {
          label: '删除',
          icon: 'trash',
          danger: true,
          onClick: async () => {
            const ok = await confirmDialog({ title: '删除奖励', message: `确定删除「${reward.name}」？`, okText: '删除', danger: true });
            if (!ok) return;
            S.state.rewards = (S.state.rewards || []).filter((r) => r.id !== reward.id);
            S.touch('rewards');
            ctx.refreshAll();
          }
        }
      ], { width: 160 });
    });
  });
}
