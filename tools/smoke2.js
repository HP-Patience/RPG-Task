(async () => {
  const R = [];
  const ok = (n, c, e) => R.push({ n, p: !!c, e: e === undefined ? '' : String(e).slice(0, 120) });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const S = DIDA.S;
  const click = (sel) => {
    const el = document.querySelector(sel);
    if (el) el.click();
    return !!el;
  };

  try {
    // 新建清单
    DIDA.setView({ type: 'smart', id: 'today' });
    await sleep(100);
    click('[data-act="add-project"]');
    await sleep(200);
    ok('新建清单弹窗', !!document.querySelector('#p-name'));
    document.querySelector('#p-name').value = '测试清单';
    document.querySelector('[data-save]').click();
    await sleep(250);
    const proj = S.state.projects.find((p) => p.name === '测试清单');
    ok('清单创建成功', !!proj, S.state.projects.length);
    ok('自动跳转到新清单', DIDA.view.type === 'project' && DIDA.view.id === proj.id, JSON.stringify(DIDA.view));

    // 在清单里加任务
    const qa = document.getElementById('qa-input');
    qa.value = '这个清单的第一条任务';
    qa.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await sleep(200);
    ok('任务进入当前清单', S.byProject(proj.id).length === 1, S.byProject(proj.id).length);

    // 删除任务 → 垃圾桶 → 恢复
    const t = S.byProject(proj.id)[0];
    DIDA.openTask(t.id);
    await sleep(150);
    S.removeTask(t.id);
    DIDA.refreshAll();
    await sleep(150);
    ok('删除后进入垃圾桶', S.trashTasks().some((x) => x.id === t.id), S.trashTasks().length);
    DIDA.setView({ type: 'smart', id: 'trash' });
    await sleep(200);
    ok('垃圾桶视图渲染该任务', !!document.querySelector(`.task-row[data-id="${t.id}"]`));
    S.restoreTask(t.id);
    DIDA.refreshAll();
    await sleep(150);
    ok('恢复后回到清单', S.byProject(proj.id).length === 1, S.byProject(proj.id).length);

    // 新建习惯
    DIDA.setView({ type: 'smart', id: 'habits' });
    await sleep(200);
    click('[data-add]');
    await sleep(250);
    ok('新建习惯弹窗', !!document.querySelector('#h-name'));
    document.querySelector('#h-name').value = '测试习惯';
    document.querySelector('[data-save]').click();
    await sleep(250);
    ok('习惯创建成功', S.state.habits.some((h) => h.name === '测试习惯'), S.state.habits.length);

    // 新建过滤器
    DIDA.setView({ type: 'smart', id: 'today' });
    await sleep(150);
    click('[data-act="more"]');
    await sleep(200);
    const items = [...document.querySelectorAll('.menu-item')];
    const filterItem = items.find((i) => i.textContent.includes('新建过滤器'));
    ok('更多菜单含新建过滤器', !!filterItem, items.length);
    filterItem && filterItem.click();
    await sleep(250);
    ok('过滤器弹窗', !!document.querySelector('#f-name'));
    document.querySelector('#f-name').value = '测试过滤器';
    document.querySelector('[data-p="3"]').click();
    document.querySelector('[data-save]').click();
    await sleep(300);
    ok('过滤器创建成功', S.state.filters.some((f) => f.name === '测试过滤器'), S.state.filters.length);
    ok('过滤器视图生效', DIDA.view.type === 'filter', JSON.stringify(DIDA.view));

    // 侧栏项可点击
    DIDA.setView({ type: 'smart', id: 'today' });
    await sleep(200);
    const navItems = [...document.querySelectorAll('.nav-item')];
    const matrixNav = navItems.find((n) => n.textContent.includes('四象限'));
    ok('侧栏含四象限入口', !!matrixNav, navItems.length);
    matrixNav && matrixNav.click();
    await sleep(200);
    ok('点击侧栏切换视图', DIDA.view.id === 'matrix', JSON.stringify(DIDA.view));

    // 数据落盘
    S.touch();
    await sleep(600);
    const server = await (await fetch('/api/state')).json();
    ok('新清单已持久化', server.projects.some((p) => p.name === '测试清单'));
    ok('新习惯已持久化', server.habits.some((h) => h.name === '测试习惯'));

    // 清理
    S.state.projects = S.state.projects.filter((p) => p.name !== '测试清单');
    S.state.tasks = S.state.tasks.filter((x) => x.projectId !== proj.id && x.title !== '这个清单的第一条任务');
    S.state.habits = S.state.habits.filter((h) => h.name !== '测试习惯');
    S.state.filters = S.state.filters.filter((f) => f.name !== '测试过滤器');
    S.touch();
    await sleep(700);
  } catch (err) {
    R.push({ n: 'EXCEPTION', p: false, e: err.message + ' @ ' + (err.stack || '').split('\n')[1] });
  }

  const fails = R.filter((r) => !r.p);
  return { total: R.length, failed: fails.length, fails: fails.map((f) => f.n + ' → ' + f.e) };
})()
