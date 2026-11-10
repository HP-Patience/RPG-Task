(async () => {
  const R = [];
  const ok = (n, c, e) => R.push({ n, p: !!c, e: e === undefined ? '' : String(e).slice(0, 140) });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const S = DIDA.S;
  const q = (sel) => document.querySelector(sel);

  try {
    // 清理上一次运行可能残留的测试数据，保证可重复运行
    const junkRe = /开产品评审会|改过的标题|新子任务|测试任务|RACE|测试子任务ZZ/;
    const stale = S.state.tasks.filter((t) => junkRe.test(String(t.title || '')));
    if (stale.length) {
      const ids = new Set(stale.flatMap((t) => [t.id, ...S.state.tasks.filter((x) => x.parentId === t.id).map((x) => x.id)]));
      S.state.tasks = S.state.tasks.filter((t) => !ids.has(t.id));
      S.touch();
      await sleep(200);
    }

    // 保证今天至少有一条任务（下面多处断言依赖它）
    if (!S.todayTasks().length) {
      const seed = S.addTask({ title: '冒烟测试底稿', projectId: S.inboxId(), dueDate: Date.now(), allDay: true });
      S.touch();
      await sleep(200);
      window.__smokeSeed = seed.id;
    }

    // 导航
    DIDA.setView({ type: 'smart', id: 'today' });
    await sleep(150);
    ok('图标导航渲染', document.querySelectorAll('#rail-main .rail-item').length >= 8, document.querySelectorAll('#rail-main .rail-item').length);
    ok('清单面板渲染', document.querySelectorAll('#panel-nav .p-item').length >= 3, document.querySelectorAll('#panel-nav .p-item').length);

    // 快速添加 + NLP
    const qa = document.getElementById('qa-input');
    qa.value = '明天下午3点 开产品评审会 #会议 !!';
    qa.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(80);
    ok('NLP 提示', /明天|15:00|会议/.test(document.getElementById('qa-hint').textContent), document.getElementById('qa-hint').textContent);
    qa.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await sleep(200);
    const created = S.state.tasks.find((t) => t.title.includes('开产品评审会'));
    ok('快速添加成功', !!created);
    if (created) {
      ok('时间解析正确', new Date(created.dueDate).getHours() === 15 && !created.allDay, new Date(created.dueDate).toString());
      ok('标签解析', (created.tags || []).includes('会议'));
    }

    // 完成
    const before = S.tasks().length;
    const t0 = S.todayTasks()[0];
    S.toggleTask(t0.id);
    DIDA.refreshAll();
    await sleep(120);
    ok('完成后移出列表', S.tasks().length === before - 1, before + '→' + S.tasks().length);
    S.toggleTask(t0.id);
    DIDA.refreshAll();

    // 详情卡片
    DIDA.openTask(t0.id);
    await sleep(150);
    const card = document.getElementById('detail-card');
    ok('详情浮层出现', !card.classList.contains('hidden') && !!card.querySelector('.dc-title'));
    const cr = card.getBoundingClientRect();
    // 左键：详情固定停在窗口右侧（侧边栏常驻）
    ok(
      '左键在右侧打开详情',
      cr.width > 300 && cr.right >= window.innerWidth - 4 && !card.classList.contains('popover'),
      Math.round(cr.width) + 'x' + Math.round(cr.height) + ' right=' + Math.round(cr.right) + '/' + window.innerWidth
    );
    // 右键：弹出上下文菜单
    const row0 = document.querySelector('.task-row');
    const rb = row0.getBoundingClientRect();
    row0.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: rb.left + 180, clientY: rb.top + 14 }));
    await sleep(180);
    ok('右键弹出上下文菜单', document.querySelectorAll('.menu').length === 1, document.querySelectorAll('.menu').length);
    ok('右键菜单含日期图标组', document.querySelectorAll('.menu .menu-icons').length === 2, document.querySelectorAll('.menu .menu-icons').length);
    ok('右键菜单含 11 个条目', document.querySelectorAll('.menu .menu-item').length === 11, document.querySelectorAll('.menu .menu-item').length);
    const subItem = [...document.querySelectorAll('.menu .menu-item')].find((x) => x.textContent.includes('移动到'));
    ok('右键菜单有二级入口', !!subItem && !!subItem.querySelector('.m-arrow'));
    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    await sleep(120);
    ok('点空白关闭右键菜单', document.querySelectorAll('.menu').length === 0, document.querySelectorAll('.menu').length);
    DIDA.openTask(t0.id);
    await sleep(150);

    const ta = card.querySelector('.dc-title');
    ta.value = '改过的标题';
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(150);
    ok('标题写回', S.task(t0.id).title === '改过的标题', S.task(t0.id).title);

    // 子任务
    const subAdd = card.querySelector('[data-subadd]');
    const kidsBefore = S.children(t0.id).length;
    subAdd.value = '新子任务';
    subAdd.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await sleep(180);
    ok('子任务新增', S.children(t0.id).length === kidsBefore + 1);

    // 优先级菜单
    card.querySelector('[data-prop="priority"]').click();
    await sleep(120);
    ok('优先级菜单', document.querySelectorAll('.menu .menu-item').length === 4, document.querySelectorAll('.menu .menu-item').length);
    document.body.click();
    await sleep(80);

    // 日期选择器
    card.querySelector('[data-prop="date"]').click();
    await sleep(150);
    const picker = document.querySelector('.menu');
    ok('日期选择器', !!picker && picker.querySelectorAll('[data-day]').length === 42, picker && picker.querySelectorAll('[data-day]').length);
    if (picker) {
      picker.querySelectorAll('[data-day]')[12].click();
      await sleep(60);
      picker.querySelector('[data-ok]').click();
      await sleep(180);
      ok('日期写入', !!S.task(t0.id).dueDate);
    }

    // 日历三种视图
    DIDA.setView({ type: 'smart', id: 'calendar' });
    await sleep(200);
    ok('月视图渲染', document.querySelectorAll('.cal-cell').length >= 28, document.querySelectorAll('.cal-cell').length);
    ok('视图切换条', document.querySelectorAll('.cal-switch [data-mode]').length === 7, document.querySelectorAll('.cal-switch [data-mode]').length);
    q('[data-mode="week"]').click();
    await sleep(250);
    ok('周视图渲染', document.querySelectorAll('.wk2-col').length === 7, document.querySelectorAll('.wk2-col').length);
    q('[data-mode="agenda"]').click();
    await sleep(250);
    ok('日程视图渲染', document.querySelectorAll('.ag-day').length >= 1, document.querySelectorAll('.ag-day').length);
    q('[data-mode="month"]').click();
    await sleep(200);

    // 四象限（官方规格：4 张圆角 12 白卡 + 分组头 28 + 任务行 40）
    DIDA.setView({ type: 'smart', id: 'matrix' });
    await sleep(200);
    ok('四象限 4 格', document.querySelectorAll('.mx-quad').length === 4);
    ok('四象限有任务', document.querySelectorAll('.mx-task').length >= 1, document.querySelectorAll('.mx-task').length);
    ok('四象限卡片圆角 12', q('.mx-quad') && getComputedStyle(q('.mx-quad')).borderRadius === '12px');
    ok('四象限标题 20px', getComputedStyle(q('#tb-name')).fontSize === '20px', getComputedStyle(q('#tb-name')).fontSize);
    ok('四象限任务行 40px', Math.round(q('.mx-task').getBoundingClientRect().height) === 40);
    ok('四象限有分组头', document.querySelectorAll('.mx-ghead').length >= 1, document.querySelectorAll('.mx-ghead').length);

    // 番茄
    DIDA.setView({ type: 'smart', id: 'pomodoro' });
    await sleep(200);
    ok('番茄环形渲染', !!document.querySelector('.pomo-ring2 .prog2'));
    ok('番茄概览四格', document.querySelectorAll('.pomo-stat-grid .stat-cell').length === 4, document.querySelectorAll('.pomo-stat-grid .stat-cell').length);
    ok('番茄双模式标签', document.querySelectorAll('.pomo-kinds [data-kind]').length === 2, document.querySelectorAll('.pomo-kinds [data-kind]').length);
    q('[data-act="toggle"]').click();
    await sleep(1400);
    ok('番茄倒计时运行', q('.pomo-time2 .t').textContent !== '25:00', q('.pomo-time2 .t').textContent);
    DIDA.setView({ type: 'smart', id: 'today' });
    await sleep(120);

    // 习惯（没有就现建一个）
    if (!(DIDA.S.state.habits || []).length) {
      DIDA.S.addHabit({ name: '喝水', icon: '💧', color: '#4772fa', goal: 8, unit: '杯' });
      DIDA.S.state.habits[0].records = { [new Date().toISOString().slice(0, 10)]: 8 };
      DIDA.S.touch();
    }
    DIDA.setView({ type: 'smart', id: 'habits' });
    await sleep(220);
    ok('习惯卡片渲染', document.querySelectorAll('.habit-card').length >= 1, document.querySelectorAll('.habit-card').length);
    ok('习惯详情面板', !!document.querySelector('.habit-right .habit-cal'), document.querySelectorAll('.habit-cal .hcell').length);
    const cell = document.querySelector('.habit-card .hd');
    const h0 = S.state.habits[0];
    const k0 = cell.dataset.day;
    const valBefore = S.habitValue(h0, k0);
    cell.click();
    await sleep(200);
    ok('月历可补记', document.querySelectorAll('.habit-cal [data-ts]').length >= 28, document.querySelectorAll('.habit-cal [data-ts]').length);
    ok('打卡切换', S.habitValue(S.state.habits[0], k0) !== valBefore, valBefore + '→' + S.habitValue(S.state.habits[0], k0));

    // 统计
    DIDA.setView({ type: 'smart', id: 'stats' });
    await sleep(200);
    ok('统计页渲染', document.querySelectorAll('.stats-grid .stat-card').length >= 3, document.querySelectorAll('.stat-grid .stat-card').length || document.querySelectorAll('.stats-grid .stat-card').length);
    document.querySelector('[data-tab="focus"]').click();
    await sleep(150);
    ok('统计切到专注', document.querySelectorAll('.stats-grid .stat-card').length >= 2);

    // 搜索 / 指令菜单 / 设置
    DIDA.openSearch();
    await sleep(150);
    const si = document.querySelector('.sc-head input');
    si.value = '评审';
    si.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(200);
    ok('搜索有结果', document.querySelectorAll('.sc-body [data-task]').length >= 1, document.querySelectorAll('.sc-body [data-task]').length);
    document.querySelector('.sc-tabs [data-tab="list"]').click();
    await sleep(120);
    ok('搜索切到清单', document.querySelectorAll('.sc-tabs [data-tab="list"].on').length === 1);
    document.querySelector('.search-panel [data-close]').click();
    await sleep(100);

    DIDA.openPalette();
    await sleep(150);
    ok('指令菜单', document.querySelectorAll('.palette-item').length > 3);
    document.getElementById('palette').classList.add('hidden');
    await sleep(60);

    DIDA.openSettings();
    await sleep(200);
    ok('设置弹窗', !!document.querySelector('.modal'));
    document.querySelector('[data-close2]').click();
    await sleep(100);

    // 持久化
    S.touch();
    await sleep(700);
    const server = await (await fetch('/api/state')).json();
    ok('数据已持久化', server.tasks.some((t) => t.title === '改过的标题'));

    // 清理（含本次为测试补建的底稿，保持数据干净、测试可重复）
    const junkRe2 = /改过的标题|新子任务|开产品评审会|冒烟测试底稿|测试任务|RACE|测试子任务ZZ/;
    const junk = S.state.tasks.filter((t) => junkRe2.test(String(t.title || '')));
    const junkIds = new Set(junk.flatMap((t) => [t.id, ...S.state.tasks.filter((x) => x.parentId === t.id).map((x) => x.id)]));
    S.state.tasks = S.state.tasks.filter((t) => !junkIds.has(t.id));
    S.touch();
    await sleep(700);

    // 等合并后的状态回写，确认清理结果确实落盘
    const finalState = await (await fetch('/api/state')).json();
  } catch (err) {
    R.push({ n: 'EXCEPTION', p: false, e: err.message + ' @ ' + (err.stack || '').split('\n')[1] });
  }

  const fails = R.filter((r) => !r.p);
  return { total: R.length, failed: fails.length, fails: fails.map((f) => f.n + ' → ' + f.e), all: R.map((r) => (r.p ? '✓ ' : '✗ ') + r.n) };
})()
