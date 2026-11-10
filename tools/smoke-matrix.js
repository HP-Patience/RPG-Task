(async () => {
  const R = [];
  const ok = (n, c, e) => R.push({ n, p: !!c, e: e === undefined ? '' : String(e).slice(0, 120) });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const DIDA = window.DIDA;
  const S = DIDA.S;

  try {
    DIDA.setView({ type: 'smart', id: 'matrix' });
    await sleep(200);

    const quads = document.querySelectorAll('.mx-quad');
    ok('四象限 4 张卡片', quads.length === 4, quads.length);

    // 卡片底色与圆角
    const q1 = quads[0];
    const cs = getComputedStyle(q1);
    ok('卡片圆角 12px', cs.borderRadius === '12px', cs.borderRadius);
    ok('卡片无边框', cs.borderTopWidth === '0px', cs.borderTopWidth);

    // 象限头 40px
    const head = q1.querySelector('.mx-head');
    ok('象限头 40px', Math.round(head.getBoundingClientRect().height) === 40, Math.round(head.getBoundingClientRect().height));

    // 标题 13px/500 且有颜色
    const title = q1.querySelector('.mx-qtitle');
    const tcs = getComputedStyle(title);
    ok('象限标题 13px/500', tcs.fontSize === '13px' && tcs.fontWeight === '500', tcs.fontSize + '/' + tcs.fontWeight);

    // 用官方四象限图标（内联 path，来自官方 sprite 编译）
    const icoSvg = q1.querySelector('.mx-ico svg');
    ok('象限图标渲染', !!icoSvg && icoSvg.querySelectorAll('path').length > 0 && icoSvg.getAttribute('width') === '16',
      icoSvg ? icoSvg.outerHTML.slice(0, 60) : 'none');

    // 分组头 28px
    const gh = document.querySelector('.mx-ghead');
    ok('分组头 28px', gh && Math.round(gh.getBoundingClientRect().height) === 28, gh && Math.round(gh.getBoundingClientRect().height));

    // 任务行 40px + 勾选框 17
    const task = document.querySelector('.mx-task');
    ok('任务行 40px', task && Math.round(task.getBoundingClientRect().height) === 40);

    // 折叠分组
    if (gh) {
      const groupsBefore = document.querySelectorAll('.mx-grows:not([hidden])').length;
      gh.click();
      await sleep(120);
      const groupsAfter = document.querySelectorAll('.mx-grows:not([hidden])').length;
      ok('分组可折叠', groupsAfter < groupsBefore, groupsBefore + '→' + groupsAfter);
      gh.click();
      await sleep(120);
    }

    // 象限菜单 4 项
    q1.querySelector('[data-qmore]').click();
    await sleep(150);
    const items = [...document.querySelectorAll('.menu-item')].map((x) => x.textContent.trim());
    ok('象限菜单 4 项', items.length === 4, items.join('|'));
    ok('菜单含编辑/分组/排序/顺序', /编辑/.test(items[0]) && /分组/.test(items[1]) && /排序/.test(items[2]) && /顺序/.test(items[3]), items.join('|'));

    // 分组子菜单
    await sleep(50);
    document.querySelectorAll('.menu-item')[1].click();
    await sleep(150);
    const subs = [...document.querySelectorAll('.menu')].pop().querySelectorAll('.menu-item');
    ok('分组子菜单 5 项', subs.length === 5, subs.length);
    document.body.click();
    await sleep(100);

    // 编辑弹窗
    q1.querySelector('[data-qmore]').click();
    await sleep(150);
    document.querySelectorAll('.menu-item')[0].click();
    await sleep(200);
    ok('编辑象限弹窗', !!document.querySelector('.mx-edit'));
    const prioBtns = document.querySelectorAll('.mx-edit [data-p]');
    ok('优先级 5 个选项', prioBtns.length === 5, prioBtns.length);
    // 改名保存
    const inp = document.querySelector('#me-name');
    inp.value = '测试象限名';
    document.querySelector('[data-save]').click();
    await sleep(200);
    ok('象限改名生效', /测试象限名/.test(document.querySelector('.mx-qtitle').textContent), document.querySelector('.mx-qtitle').textContent);

    // 恢复默认
    DIDA.S.settings.matrix.quads[0].name = '重要且紧急';
    S.touch();
    DIDA.refreshAll();
    await sleep(200);
    ok('恢复默认名', /重要且紧急/.test(document.querySelector('.mx-qtitle').textContent));

    // 空状态
    const empt = [...document.querySelectorAll('.mx-empty')];
    ok('空象限显示没有任务', empt.length >= 1, empt.length);

    // 标题 20px
    DIDA.setView({ type: 'smart', id: 'matrix' });
    await sleep(150);
    const h1 = document.getElementById('tb-name');
    ok('四象限标题 20px/600', getComputedStyle(h1).fontSize === '20px' && getComputedStyle(h1).fontWeight === '600');

    // 顶栏更多打开设置
    document.querySelector('[data-act="more"]').click();
    await sleep(200);
    ok('顶栏更多打开设置', !!document.querySelector('.mx-set'));
    document.querySelector('.modal [data-ok]')?.click();
    await sleep(150);
  } catch (e) {
    R.push({ n: 'EXCEPTION', p: false, e: e.message });
  }
  const fails = R.filter((r) => !r.p);
  return { total: R.length, failed: fails.length, fails: fails.map((f) => f.n + ' → ' + f.e), all: R.map((r) => (r.p ? '✓ ' : '✗ ') + r.n) };
})()
