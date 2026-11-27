const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const settle = 'cubic-bezier(.22, 1, .36, 1)';
const effects = {
  burn: [{}, { filter: 'sepia(1) brightness(.65)', clipPath: 'inset(0 0 0 42%)', offset: .55 }, { filter: 'brightness(.25)', clipPath: 'inset(0 0 0 100%)', opacity: 0 }],
  plume: [{}, { transform: 'translateY(-5px)', filter: 'blur(2px)', opacity: .7, offset: .55 }, { transform: 'translateY(-18px)', filter: 'blur(6px)', clipPath: 'inset(0 0 100% 0)', opacity: 0 }],
  peel: [{}, { transform: 'perspective(420px) rotateY(-28deg) rotateZ(-4deg)', offset: .55 }, { transform: 'perspective(420px) rotateY(-65deg) translateY(-16px)', opacity: 0 }]
};

export function taskPositions(root) {
  return new Map([...root.querySelectorAll('.task-row, .kb-card')].map(el => [el.dataset.id, el.getBoundingClientRect()]));
}

export function animateTaskPositions(root, before) {
  if (reduced.matches) return;
  for (const el of root.querySelectorAll('.task-row, .kb-card')) {
    const old = before.get(el.dataset.id);
    if (!old || el.classList.contains('kb-source')) continue;
    el.getAnimations().filter(a => a.id === 'task-shift').forEach(a => a.cancel());
    const now = el.getBoundingClientRect();
    const x = old.left - now.left, y = old.top - now.top;
    if (Math.abs(x) + Math.abs(y) > 1) {
      el.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], { duration: 250, easing: settle, id: 'task-shift' });
    }
  }
}

export function taskGhost(el, rect = el.getBoundingClientRect()) {
  const ghost = el.cloneNode(true);
  ghost.removeAttribute('data-id');
  ghost.classList.remove('selected', 'kb-source');
  ghost.inert = true;
  ghost.setAttribute('aria-hidden', 'true');
  Object.assign(ghost.style, {
    position: 'fixed', zIndex: 160, margin: 0, pointerEvents: 'none',
    left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`,
    background: getComputedStyle(el).backgroundColor === 'rgba(0, 0, 0, 0)' ? 'var(--bg)' : getComputedStyle(el).backgroundColor
  });
  document.body.append(ghost);
  return ghost;
}

export function animateTaskExit(root, id, effect, commit) {
  const el = root.querySelector(`:is(.task-row, .kb-card)[data-id="${CSS.escape(id)}"]`);
  if (!el || reduced.matches) return commit();
  const before = taskPositions(root);
  const rect = el.getBoundingClientRect();
  const ghost = taskGhost(el, rect);
  ghost.classList.add('task-exit');
  ghost.dataset.effect = effect;
  ghost.dataset.taskExitId = id;
  commit();
  if (root.querySelector(`:is(.task-row, .kb-card)[data-id="${CSS.escape(id)}"]`)) {
    ghost.remove();
    return;
  }
  animateTaskPositions(root, before);
  const crowded = document.querySelectorAll('.task-exit').length > 3;
  const duration = crowded ? 150 : 360;
  if (!crowded && effect === 'blocks') {
    for (let i = 0; i < 6; i++) {
      const piece = ghost.cloneNode(false);
      piece.innerHTML = el.innerHTML;
      piece.classList.remove('task-exit');
      delete piece.dataset.taskExitId;
      ghost.append(piece);
      const col = i % 3, row = Math.floor(i / 3);
      piece.style.clipPath = `inset(${row * 50}% ${(2 - col) * 100 / 3}% ${(1 - row) * 50}% ${col * 100 / 3}%)`;
      piece.animate([{}, { transform: `translate(${(col - 1) * 30}px, ${14 + row * 18}px) rotate(${(i - 2) * 5}deg)`, opacity: 0 }], { duration, fill: 'forwards', easing: settle });
    }
    ghost.style.background = 'transparent';
    ghost.style.borderColor = 'transparent';
    ghost.style.boxShadow = 'none';
    [...ghost.children].filter(child => !child.inert).forEach(child => { child.style.visibility = 'hidden'; });
  }
  ghost.animate(crowded || effect === 'blocks' ? [{ opacity: 1 }, { opacity: 0 }] : effects[effect],
    { duration, easing: 'ease-in', fill: 'forwards' }).finished.then(() => ghost.remove(), () => ghost.remove());
}

export function cancelTaskExit(id) {
  document.querySelectorAll(`.task-exit[data-task-exit-id="${CSS.escape(id)}"]`).forEach(el => el.remove());
}
