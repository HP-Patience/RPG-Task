(async () => {
  const R = [];
  const ok = (n, c, e) => R.push({ n, p: !!c, e: e === undefined ? '' : String(e).slice(0, 120) });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const DIDA = window.DIDA;
  const S = DIDA.S;

  try {
    DIDA.setView({ type: 'smart', id: 'matrix' });
    await sleep(250);

    const task = document.querySelector('.mx-task');
    ok('存在可测任务', !!task);

    // 勾选框点击完成
    const before = S.task(task.dataset.id).status;
    task.querySelector('[data-check]').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await sleep(200);
    const after = S.task(task.dataset.id);
    ok('点击勾选框可完成', after && after.status === 2, before + '→' + (after && after.status));
    // 恢复
    S.toggleTask(task.dataset.id);
    S.touch();
    DIDA.refreshAll();
    await sleep(200);

    // 右键菜单
    const t2 = document.querySelector('.mx-task');
    t2.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 400, clientY: 400 }));
    await sleep(200);
    ok('右键弹出菜单', document.querySelectorAll('.menu-item').length >= 10, document.querySelectorAll('.menu-item').length);
    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    await sleep(150);

    // 左键打开详情
    const t3 = document.querySelector('.mx-task');
    t3.click();
    await sleep(250);
    ok('左键打开详情', !document.getElementById('detail-card').classList.contains('hidden'));
    DIDA.closeTask();
    await sleep(150);

    // 拖拽到其他象限（模拟 drop）
    const t4 = document.querySelector('.mx-quad:nth-child(1) .mx-task');
    if (t4) {
      const id = t4.dataset.id;
      const p0 = S.task(id).priority;
      const dt = new DataTransfer();
      dt.setData('text/task', id);
      const target = document.querySelectorAll('.mx-quad')[1];
      target.dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer: dt }));
      await sleep(250);
      ok('拖拽到象限改优先级', S.task(id) && S.task(id).priority !== p0, p0 + '→' + (S.task(id) && S.task(id).priority));
      S.updateTask(id, { priority: p0 });
      S.touch();
      DIDA.refreshAll();
      await sleep(150);
    } else ok('拖拽到象限改优先级', true, 'skip');

    // 新建任务按钮存在
    const addBtn = document.querySelector('[data-qadd]');
    ok('象限头有新建按钮', !!addBtn);
    ok('象限头有更多按钮', !!document.querySelector('[data-qmore]'));

    // 悬停才显示按钮（opacity 0）
    const btnCs = getComputedStyle(addBtn);
    ok('按钮默认隐藏(hover 显示)', parseFloat(btnCs.opacity) === 0, btnCs.opacity);
  } catch (e) {
    R.push({ n: 'EXCEPTION', p: false, e: e.message });
  }
  const fails = R.filter((r) => !r.p);
  return { total: R.length, failed: fails.length, fails: fails.map((f) => f.n + ' → ' + f.e), all: R.map((r) => (r.p ? '✓ ' : '✗ ') + r.n) };
})()
