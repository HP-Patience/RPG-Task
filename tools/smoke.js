(async () => {
  const R = [];
  const ok = (name, cond, extra) => R.push({ name, pass: !!cond, extra: extra === undefined ? '' : String(extra).slice(0, 160) });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const S = DIDA.S;

  try {
    // 1. 快速添加 + 自然语言解析
    DIDA.setView({ type: 'project', id: 'p_work' });
    await sleep(120);
    const qa = document.getElementById('qa-input');
    const setVal = (el, v) => {
      el.value = v;
      el.dispatchEvent(new Event('input', { bubbles: true }));
    };
    setVal(qa, '明天下午3点 开产品评审会 #会议 !!');
    const hintText = document.getElementById('qa-hint').textContent;
    ok('NLP 提示出现日期/优先级/标签', /明天|3|会议/.test(hintText), hintText);
    qa.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await sleep(150);
    const created = S.state.tasks.find((t) => t.title.includes('开产品评审会'));
    ok('快速添加生成任务', !!created, created && created.title);
    if (created) {
      const d = new Date(created.dueDate);
      ok('解析出 15:00 且非全天', d.getHours() === 15 && created.allDay === false, d.toString());
      ok('解析出优先级=2', created.priority === 2, created.priority);
      ok('解析出标签 会议', (created.tags || []).includes('会议'), JSON.stringify(created.tags));
      ok('标题不含时间词', !/明天|下午|3点/.test(created.title), created.title);
    }

    // 2. 勾选完成
    const before = S.tasks().length;
    const target = S.byProject('p_work')[0];
    DIDA.toggleTheme && null;
    S.toggleTask(target.id);
    DIDA.refreshAll();
    await sleep(120);
    ok('任务完成后从未完成列表移除', S.tasks().length === before - 1, before + '→' + S.tasks().length);
    S.toggleTask(target.id);
    DIDA.refreshAll();

    // 3. 打开详情并改标题
    DIDA.openTask(target.id);
    await sleep(120);
    const ta = document.querySelector('.dt-title');
    ok('详情面板渲染标题', ta && ta.value === target.title, ta && ta.value);
    ta.value = target.title + '（改）';
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(120);
    ok('标题改动写回数据', S.task(target.id).title.endsWith('（改）'), S.task(target.id).title);

    // 4. 子任务添加
    const subAdd = document.querySelector('[data-subadd]');
    const kidsBefore = S.children(target.id).length;
    subAdd.value = '测试子任务';
    subAdd.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await sleep(150);
    ok('子任务新增成功', S.children(target.id).length === kidsBefore + 1, kidsBefore + '→' + S.children(target.id).length);

    // 5. 优先级菜单
    document.querySelector('[data-prop="priority"]').click();
    await sleep(120);
    ok('优先级菜单弹出', !!document.querySelector('.menu'), document.querySelectorAll('.menu .menu-item').length);

    // 6. 日期选择器
    document.body.click();
    await sleep(80);
    document.querySelector('[data-prop="date"]').click();
    await sleep(120);
    const picker = document.querySelector('.menu');
    ok('日期选择器弹出且有日历格', picker && picker.querySelectorAll('[data-day]').length === 42, picker && picker.querySelectorAll('[data-day]').length);
    if (picker) {
      const days = picker.querySelectorAll('[data-day]');
      days[10].click();
      await sleep(80);
      picker.querySelector('[data-ok]').click();
      await sleep(150);
      ok('选择日期后写入 dueDate', !!S.task(target.id).dueDate, S.task(target.id).dueDate);
    }

    // 7. 指令菜单
    DIDA.openPalette();
    await sleep(150);
    const pal = document.getElementById('palette');
    ok('指令菜单打开', !pal.classList.contains('hidden') && pal.querySelectorAll('.palette-item').length > 3, pal.querySelectorAll('.palette-item').length);
    const pin = pal.querySelector('.palette-input');
    pin.value = '日历';
    pin.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(120);
    ok('指令菜单可筛选', pal.querySelectorAll('.palette-item').length >= 1, pal.querySelectorAll('.palette-item').length);
    pin.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await sleep(200);
    ok('回车后跳转到日历视图', DIDA.view.id === 'calendar', JSON.stringify(DIDA.view));

    // 8. 搜索
    DIDA.openSearch();
    await sleep(150);
    const si = document.querySelector('.search-head input');
    si.value = '评审';
    si.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(200);
    ok('搜索有结果', document.querySelectorAll('[data-task]').length >= 1, document.querySelectorAll('[data-task]').length);
    document.querySelector('[data-close]').click();
    await sleep(100);

    // 9. 设置弹窗
    DIDA.openSettings();
    await sleep(200);
    ok('设置弹窗打开', !!document.querySelector('.modal'), document.querySelector('.modal-head h2').textContent);
    document.querySelector('[data-close2]').click();
    await sleep(100);

    // 10. 各视图切换无异常
    for (const v of ['today', 'week', 'matrix', 'pomodoro', 'habits', 'inbox', 'completed', 'trash']) {
      DIDA.setView({ type: 'smart', id: v });
      await sleep(60);
      ok('视图 ' + v + ' 渲染', document.getElementById('content').children.length > 0, document.getElementById('content').children.length);
    }

    // 11. 番茄钟计时
    DIDA.setView({ type: 'smart', id: 'pomodoro' });
    await sleep(150);
    document.querySelector('[data-act="toggle"]').click();
    await sleep(1600);
    const timeText = document.querySelector('.pomo-time .t').textContent;
    ok('番茄钟开始后倒计时', timeText !== '25:00', timeText);
    document.querySelector('[data-act="reset"]').click();
    await sleep(100);

    // 12. 习惯打卡
    DIDA.setView({ type: 'smart', id: 'habits' });
    await sleep(150);
    const cell = document.querySelector('.habit-row .hd');
    const before2 = Object.keys(S.state.habits[0].records || {}).length;
    cell.click();
    await sleep(150);
    ok('习惯打卡切换', Object.keys(S.state.habits[0].records || {}).length !== before2, before2 + '→' + Object.keys(S.state.habits[0].records || {}).length);

    // 13. 数据持久化
    await S.save();
    const res = await fetch('/api/state');
    const server = await res.json();
    ok('数据已写入服务端', server.tasks.some((t) => t.title.includes('开产品评审会')), server.tasks.length);

    // 清理测试数据
    const junk = S.state.tasks.filter((t) => t.title.includes('开产品评审会') || t.title.includes('测试子任务') || t.title.includes('（改）'));
    for (const j of junk) S.state.tasks = S.state.tasks.filter((t) => t.id !== j.id);
    await S.save();
  } catch (err) {
    R.push({ name: 'EXCEPTION', pass: false, extra: err.message + ' @ ' + (err.stack || '').split('\n')[1] });
  }

  const failed = R.filter((r) => !r.pass);
  return { total: R.length, failed: failed.length, fails: failed, all: R.map((r) => (r.pass ? '✓ ' : '✗ ') + r.name + (r.pass ? '' : ' → ' + r.extra)) };
})()
