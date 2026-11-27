"""Run focused UI regressions with Playwright and isolated demo data."""
import json
import subprocess
import sys
from datetime import datetime
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
DEMO = json.loads(subprocess.check_output([
    'node', '-e', "console.log(JSON.stringify(require('./lib/demo-data.cjs').buildDemoState()))"
], cwd=ROOT))
ISSUE = sys.argv[1]


def shot(page, suffix=''):
    if len(sys.argv) > 2:
        page.screenshot(path=Path(sys.argv[2]) / f'issue-{ISSUE}{suffix}.png', animations='disabled')


def serve(route):
    path = urlsplit(route.request.url).path
    if path == '/api/state':
        route.fulfill(json=DEMO)
    elif path.startswith('/api/'):
        route.fulfill(status=404)
    else:
        route.fulfill(path=ROOT / 'public' / (path.lstrip('/') or 'index.html'))


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(channel='msedge')
    page = browser.new_page(timezone_id='Asia/Hong_Kong')
    page.set_default_timeout(5000)
    page.clock.set_fixed_time(datetime.fromisoformat('2026-11-23T12:00:00+08:00'))
    page.route('http://dida.test/**', serve)
    page.goto('http://dida.test/')
    page.wait_for_function('window.DIDA !== undefined')
    if sys.argv[1] == '8':
        expect(page.locator('#panel-nav [data-view="smart:today"] .p-ico')).to_have_text('23')
        expect(page.locator('#panel-nav [data-view="smart:week"] .p-ico')).to_have_text('Mo')
        page.clock.set_fixed_time(datetime.fromisoformat('2026-11-24T12:00:00+08:00'))
        page.evaluate('DIDA.refreshAll()')
        expect(page.locator('#panel-nav [data-view="smart:today"] .p-ico')).to_have_text('24')
        expect(page.locator('#panel-nav [data-view="smart:week"] .p-ico')).to_have_text('Tu')
        page.evaluate('DIDA.refreshAll()')
    elif sys.argv[1] in ('9', '10'):
        page.evaluate('''() => {
            DIDA.S.state.countdowns = [3, 30, 73].map(days => ({
                id: String(days), name: String(days), color: '#4772FA',
                date: new Date(2026, 10, 23 + days).getTime()
            }));
            DIDA.setView({type: 'smart', id: 'countdown'});
        }''')
        expect(page.locator('.cd-num')).to_have_text(['3', '30', '2月13天'])
        if sys.argv[1] == '10':
            amount = page.locator('[data-id="73"] .cd-num')
            amount.click()
            expect(amount).to_have_text('10周3天')
            shot(page, '-weeks')
            amount.press('Enter')
            expect(amount).to_have_text('73')
            shot(page, '-days')
            amount.click()
            expect(amount).to_have_text('2月13天')
            expect(page.get_by_text('编辑', exact=True)).to_have_count(0)
    elif sys.argv[1] == '11':
        page.evaluate('''() => {
            DIDA.S.state.countdowns = ['周末', '春节', '使用滴答清单', '🎂 生日'].map((name, i) => ({
                id: String(i), name, color: '#4772FA', date: new Date(2026, 10, 24 + i).getTime()
            }));
            DIDA.setView({type: 'smart', id: 'countdown'});
        }''')
        expect(page.locator('.cd-head')).to_have_text(['📅周末', '🧧春节', '🍀使用滴答清单', '🎂生日'])
    elif sys.argv[1] == '12':
        page.evaluate('''() => {
            DIDA.S.state.countdowns = [1, 2].map(id => ({
                id: String(id), name: String(id), color: '#4772FA', date: new Date(2026, 10, 23 + id).getTime()
            }));
            DIDA.setView({type: 'smart', id: 'countdown'});
        }''')
        card = page.locator('.cd-card[data-id="2"]')
        card.hover()
        card.get_by_role('button', name='置顶', exact=True).click(timeout=2000)
        expect(page.locator('.cd-card').first).to_have_attribute('data-id', '2')
        card.hover()
        card.get_by_role('button', name='更多', exact=True).click()
        expect(page.locator('.menu').get_by_text('编辑', exact=True)).to_be_visible()
    elif sys.argv[1] == '13':
        page.evaluate("DIDA.S.state.tasks = []; DIDA.setView({type: 'smart', id: 'calendar'})")
        page.locator('[data-mode="day"]').click()
        page.locator('.wk2-slot').nth(9).click(position={'x': 10, 'y': 10}, timeout=2000)
        expect(page.get_by_text('新建日程', exact=True)).to_be_visible()
        expect(page.get_by_text('09:00–10:00', exact=True)).to_be_visible()
        page.get_by_label('标题').fill('Test event')
        shot(page, '-form')
        page.get_by_role('button', name='保存', exact=True).click()
        expect(page.locator('.wk2-ev')).to_contain_text('Test event')
        expect(page.locator('.wk2-ev')).to_contain_text('09:00 - 10:00')
    elif sys.argv[1] == '14':
        page.evaluate('''() => {
            DIDA.S.settings.detailStyle = 'popover';
            const task = DIDA.S.addTask({title: '', projectId: DIDA.S.inboxId(), dueDate: Date.now(), draft: true});
            DIDA.openTask(task.id);
        }''')
        detail = page.locator('#detail-card')
        detail.locator('.dc-title').focus()
        detail.locator('.dc-top [data-prop="reminder"]').click()
        expect(detail).to_be_visible()
        expect(page.locator('.menu')).to_be_visible()
        shot(page, '-reminder')
        for selector in ('.dc-top', '.dc-foot'):
            detail.locator(f'{selector} [data-act="more"]').click()
            expect(detail).to_be_visible()
            expect(page.locator('.menu')).to_be_visible()
        shot(page, '-more')
        detail.locator('.dc-title').click(position={'x': 12, 'y': 10})
        detail.locator('.dc-title').fill('Kept task')
        detail.locator('.dc-top [data-act="close"]').click()
        expect(detail).to_be_hidden()
        assert page.evaluate("DIDA.S.state.tasks.some(t => t.title === 'Kept task')")
    elif sys.argv[1] == '34':
        page.evaluate("DIDA.setView({type: 'smart', id: 'pomodoro'})")
        page.locator('[data-immersive]').click()
        page.locator('[data-imm-toggle]').click()
        seconds = page.locator('[data-flip="s"]')
        initial = seconds.text_content()
        page.clock.set_fixed_time(datetime.fromisoformat('2026-11-23T12:00:01+08:00'))
        expect(seconds).not_to_have_text(initial)
        assert seconds.evaluate('el => el.getAnimations().every(a => a.effect.getKeyframes().every(k => k.opacity === undefined || Number(k.opacity) === 1))')
    elif ISSUE == '35':
        page.evaluate("DIDA.S.state.tasks = []; DIDA.S.addTask({title: 'Unscheduled example'}); DIDA.setView({type: 'smart', id: 'calendar'}); window.print = () => { window.printed = true; }")
        toolbar = page.locator('#tb-actions [data-act="more"]')
        toolbar.click()
        expect(page.locator('.menu-item')).to_have_text(['显示设置', '安排任务', '日历订阅', '打印'])
        shot(page, '-menu')
        page.get_by_text('显示设置', exact=True).click()
        expect(page.get_by_label('显示已完成')).to_be_visible()
        page.keyboard.press('Escape')
        page.locator('[data-cmore]').click()
        page.get_by_text('安排任务', exact=True).click()
        page.get_by_label('任务').select_option(label='Unscheduled example')
        page.get_by_label('日期').fill('2026-11-24')
        page.get_by_role('button', name='保存', exact=True).click()
        expect(page.locator('[data-day="2026-11-24"]')).to_contain_text('Unscheduled example')
        toolbar.click()
        page.get_by_text('打印', exact=True).click()
        page.get_by_text('打印当前视图', exact=True).click()
        assert page.evaluate('window.printed === true')
        toolbar.click()
        page.get_by_text('日历订阅', exact=True).click()
        expect(page.get_by_label('本机订阅地址')).to_have_value('http://dida.test/api/calendar.ics')
    elif ISSUE == '36':
        page.evaluate('''() => {
            DIDA.S.settings.showCompleted = true;
            const task = DIDA.S.addTask({title: 'Completed example', dueDate: Date.now(), allDay: true});
            task.status = 2;
            DIDA.refreshAll();
        }''')
        group = page.locator('[data-group="completed"]')
        expect(group.get_by_text('Completed example')).not_to_be_visible()
        shot(page, '-collapsed')
        group.get_by_role('button', name='查看更多').press('Enter')
        expect(group.get_by_text('Completed example')).to_be_visible()
        group.get_by_role('button', name='收起').click()
        expect(group.get_by_text('Completed example')).not_to_be_visible()
    elif ISSUE == '37':
        page.evaluate('''() => {
            DIDA.S.addTask({title: 'Date example', projectId: DIDA.S.inboxId(), dueDate: new Date(2026, 10, 27).getTime(), allDay: true});
            DIDA.setView({type: 'smart', id: 'inbox'});
        }''')
        expect(page.locator('.task-row').filter(has_text='Date example').locator('.date')).to_have_text('周五 · 11月27日')
        shot(page, '-task')
        page.evaluate("DIDA.setView({type: 'smart', id: 'calendar'})")
        expect(page.locator('[data-day="2026-10-26"] .cal-date')).to_have_text('10月26日')
        expect(page.locator('[data-day="2026-11-01"] .cal-date')).to_have_text('1')
    elif ISSUE == '38':
        page.evaluate('''() => {
            DIDA.S.state.projects.push({id: 'sample-project', name: '💼 工作', color: '#4772FA'});
            DIDA.refreshAll();
        }''')
        project = page.locator('#panel-nav [data-view="project:sample-project"]')
        expect(project.locator('.p-emoji')).to_have_text('💼')
        expect(project.locator('.p-name')).to_have_text('工作')
    elif ISSUE == 'inline-subtasks':
        parent_id = page.evaluate('''() => {
            const parent = DIDA.S.addTask({title: 'Parent example', priority: 2});
            DIDA.S.addTask({title: 'First child', parentId: parent.id});
            DIDA.S.addTask({title: 'Last child', parentId: parent.id});
            DIDA.setView({type: 'smart', id: 'inbox'});
            return parent.id;
        }''')
        row = page.locator(f'.task-row[data-id="{parent_id}"]')
        inline = row.locator('.task-children')
        expect(inline).not_to_be_visible()
        row.get_by_text('Parent example', exact=True).click()
        expect(inline.get_by_text('First child')).to_be_visible()
        inline.get_by_role('checkbox', name='First child').click()
        expect(inline.get_by_role('checkbox', name='First child')).to_be_checked()
        assert page.evaluate('id => DIDA.S.task(id).status', parent_id) == 0
        page.locator('#detail-card .sub-item').filter(has_text='Last child').locator('[data-subcheck]').click()
        assert page.evaluate('id => DIDA.S.task(id).status', parent_id) == 2
        expect(row).to_have_count(0)
        expect(page.locator('#detail-card [data-prop="priority"] svg')).to_have_attribute('width', '22')
        expect(page.locator('#detail-card [data-prop="priority"] path')).to_have_attribute('fill', 'currentColor')
    elif ISSUE == 'task-meta':
        page.set_viewport_size({'width': 1280, 'height': 800})
        page.evaluate('''() => {
            const projectId = DIDA.S.inboxId();
            const dueDate = new Date(2026, 10, 20, 8).getTime();
            DIDA.S.addTask({title: 'All-day example', projectId, dueDate, allDay: true});
            DIDA.S.addTask({title: 'Timed example', projectId, dueDate, allDay: false,
                content: 'Note', priority: 3});
            DIDA.S.addTask({title: 'No date example', projectId});
            DIDA.setView({type: 'smart', id: 'inbox'});
        }''')
        rows = [page.locator('.task-row').filter(has_text=title) for title in
                ('All-day example', 'Timed example', 'No date example')]
        all_day, timed, undated = rows
        projects = [row.locator('.task-meta').get_by_text('收集箱', exact=True) for row in rows]
        assert len({item.bounding_box()['x'] for item in projects}) == 1, 'List names must align across rows'
        expect(all_day.locator('.date')).to_have_text('周五 · 11月20日')
        expect(timed.locator('.date')).to_have_text('周五 · 11月20日 08:00')
        expect(timed.locator('.date')).to_have_class('meta-chip date overdue')
        expect(undated.locator('.date')).to_have_count(0)
        date_text = [row.locator('.date > span').first for row in (all_day, timed)]
        date_rights = [box['x'] + box['width'] for box in (el.bounding_box() for el in date_text)]
        assert abs(date_rights[0] - date_rights[1]) < 1, 'Date and time should share one right-aligned slot'
        expect(timed.locator('.date')).to_have_attribute('title', '已过期')
        assert timed.locator('.date').evaluate('''el => {
            const dot = getComputedStyle(el, '::before');
            return dot.content !== 'none' && dot.backgroundColor !== getComputedStyle(el).color;
        }'''), 'Only the overdue indicator should use the alert color'
        for width in (1280, 480):
            page.set_viewport_size({'width': width, 'height': 800})
            for row in rows:
                line = row.locator('.task-line')
                assert line.evaluate('el => el.scrollWidth <= el.clientWidth')
                title, meta = [row.locator(selector).bounding_box() for selector in ('.task-title', '.task-meta')]
                assert title['x'] + title['width'] <= meta['x'] or title['y'] + title['height'] <= meta['y']
            for item in [*projects, all_day.locator('.date > :first-child'), timed.locator('.date > :first-child')]:
                assert item.evaluate('el => el.clientWidth > 0 && el.scrollWidth <= el.clientWidth')
        page.set_viewport_size({'width': 1280, 'height': 800})
    elif ISSUE == 'task-open-motion':
        page.set_viewport_size({'width': 1550, 'height': 850})
        page.emulate_media(reduced_motion='no-preference')
        page.evaluate('''() => {
            DIDA.S.settings.detailStyle = 'sidebar';
            const parent = DIDA.S.addTask({title: 'Motion parent'});
            DIDA.S.addTask({title: 'Motion child', parentId: parent.id});
            DIDA.setView({type: 'smart', id: 'inbox'});
        }''')
        positions = page.evaluate('''() => {
            const title = [...document.querySelectorAll('.task-title')].find(el => el.textContent === 'Motion parent');
            const children = title.closest('.task-row').querySelector('.task-children');
            const detail = document.querySelector('#detail-card');
            const measure = () => [title.getBoundingClientRect().left, children.getBoundingClientRect().height];
            const before = measure();
            title.click();
            measure();
            const transitions = [detail, children].flatMap(el => el.getAnimations())
                .filter(animation => animation instanceof CSSTransition);
            for (const transition of transitions) { transition.pause(); transition.currentTime = 65; }
            const middle = measure();
            transitions.forEach(transition => transition.finish());
            return [before, middle, measure()];
        }''')
        before, middle, after = positions
        assert before[0] > middle[0] > after[0], positions
        assert before[1] == 0 and 0 < middle[1] < after[1], positions
        page.keyboard.press('Escape')
        page.emulate_media(reduced_motion='reduce')
        page.get_by_text('Motion parent', exact=True).click()
        expect(page.locator('.task-children').get_by_text('Motion child')).to_be_visible()
        for selector in ('#detail-card', '.task-children'):
            expect(page.locator(selector)).to_have_css('transition-duration', '0s')
    elif ISSUE == 'typography':
        page.emulate_media(reduced_motion='reduce')
        page.evaluate(r'''() => {
            DIDA.S.settings.detailStyle = 'sidebar';
            DIDA.S.state.projects.push({id: 'type-project', name: '排版测试清单'.repeat(12)});
            DIDA.S.addTask({title: '核对API与2026年发布清单',
                content: '## 发布API前的核对事项\n\n核对API与2026年发布清单，确认所有条目都已更新。\n\n`API2026`'});
            DIDA.setView({type: 'smart', id: 'inbox'});
        }''')
        title = page.locator('.task-title').get_by_text('核对API与2026年发布清单', exact=True)
        expect(title).to_have_css('text-wrap-style', 'balance')
        expect(title).to_have_css('text-autospace', 'normal')
        title.click()
        expect(page.locator('.md-view h2')).to_have_css('text-wrap-style', 'balance')
        expect(page.locator('.md-view p').first).to_have_css('text-wrap-style', 'pretty')
        expect(page.locator('.md-view code')).to_have_css('text-autospace', 'no-autospace')
        expect(page.locator('.dc-title')).to_have_css('text-autospace', 'no-autospace')
        expect(page.locator('#tb-count')).to_have_css('font-variant-numeric', 'tabular-nums')
        name = page.locator('[data-view="project:type-project"] .p-name')
        assert name.evaluate('el => el.scrollWidth > el.clientWidth && getComputedStyle(el).textOverflow === "ellipsis"')
        name.hover()
        expect(name).to_have_attribute('title', '排版测试清单' * 12)
    elif ISSUE == 'interaction-upgrades':
        page.evaluate('''async () => {
            const {menu} = await import('/js/ui.js');
            menu({x: 100, y: 100}, [
                {label: 'First branch', sub: Array.from({length: 6}, (_, i) => ({label: `Destination ${i}`}))},
                {label: 'Another branch', sub: [{label: 'Elsewhere'}]}
            ]);
        }''')
        page.get_by_text('First branch', exact=True).hover()
        destination = page.get_by_text('Destination 4', exact=True)
        expect(destination).to_be_visible()
        branch = page.get_by_text('Another branch', exact=True).locator('..').bounding_box()
        page.mouse.move(branch['x'] + branch['width'] * .7, branch['y'] + branch['height'] / 2)
        page.evaluate('() => new Promise(resolve => setTimeout(resolve, 300))')
        expect(destination).to_be_visible()
        expect(page.get_by_text('Elsewhere', exact=True)).to_have_count(0)
        destination.hover()
        expect(destination).to_be_visible()
        page.keyboard.press('Escape')
        expect(destination).to_have_count(0)
        page.evaluate('''() => {
            DIDA.S.settings.viewModes = {'project:p_work': 'kanban'};
            DIDA.S.addTask({id: 'motion-a', projectId: 'p_work', title: 'Drag example'});
            DIDA.S.addTask({id: 'motion-b', projectId: 'p_work', title: 'Drop example', priority: 3});
            DIDA.setView({type: 'project', id: 'p_work'});
        }''')
        source = page.locator('.kb-card[data-id="motion-a"]')
        target = page.locator('.kb-card[data-id="motion-b"]')
        source.click()
        expect(page.locator('.dc-title')).to_have_value('Drag example')
        page.keyboard.press('Escape')
        a, b = source.bounding_box(), target.bounding_box()
        for cancel in (True, False):
            page.mouse.move(a['x'] + 45, a['y'] + 12)
            page.mouse.down()
            page.mouse.move(b['x'] + 45, b['y'] + 4, steps=12)
            expect(page.locator('.task-drag-slot')).to_be_visible()
            if cancel:
                ghost = page.locator('.task-drag-ghost')
                page.wait_for_function('''() => {
                    const el = document.querySelector('.task-drag-ghost');
                    return el && Math.abs(new DOMMatrix(getComputedStyle(el).transform).b) > .025;
                }''', polling='raf')
                page.wait_for_function('''() => {
                    const el = document.querySelector('.task-drag-ghost');
                    return el && Math.abs(new DOMMatrix(getComputedStyle(el).transform).b) < .005;
                }''', polling='raf')
                expect(ghost).to_have_css('opacity', '1')
            assert page.evaluate("DIDA.S.task('motion-a').priority") == 0
            if cancel:
                page.keyboard.press('Escape')
            page.mouse.up()
            if not cancel:
                assert page.locator('.task-drag-ghost').evaluate('''el => {
                    const xs = el.getAnimations()[0].effect.getKeyframes()
                        .map(frame => new DOMMatrix(frame.transform).m41);
                    const final = xs.at(-1);
                    return xs.some(x => (x - final) * (xs[0] - final) < -1);
                }'''), 'The floating card should overshoot its landing point before settling'
            expect(page.locator('.task-drag-slot')).to_have_count(0)
            expect(page.locator('.task-drag-ghost')).to_have_count(0)
            if cancel:
                assert page.evaluate("DIDA.S.task('motion-a').priority") == 0
        assert page.evaluate("DIDA.S.task('motion-a').priority") == 3
        assert page.evaluate("DIDA.S.task('motion-a').sortOrder < DIDA.S.task('motion-b').sortOrder")
        source.locator('[data-check]').click()
        expect(page.locator('.task-exit[data-effect="plume"]')).to_have_count(1)
        expect(page.locator('.task-fire-plume .task-fire-spark')).to_have_count(12)
        assert page.evaluate("DIDA.S.task('motion-a').status") == 2
        expect(page.locator('.task-exit')).to_have_count(0)
        target.click(button='right')
        page.locator('.menu-item').get_by_text('删除', exact=True).click()
        expect(page.locator('.task-exit[data-effect="peel"]')).to_have_count(1)
        assert page.evaluate("DIDA.S.task('motion-b').deleted")
        page.evaluate("DIDA.setView({type: 'smart', id: 'trash'})")
        page.locator('#content .task-row[data-id="motion-b"]').click(button='right')
        page.locator('.menu-item').get_by_text('恢复', exact=True).click()
        assert not page.evaluate("DIDA.S.task('motion-b').deleted")
        expect(page.locator('.task-exit')).to_have_count(0)
        page.evaluate('''() => {
            DIDA.S.addTask({id: 'motion-c', title: 'Abandon example'});
            DIDA.S.addTask({id: 'motion-d', title: 'Purge example', deleted: true});
            DIDA.setView({type: 'smart', id: 'inbox'});
        }''')
        page.locator('#content .task-row[data-id="motion-c"]').click(button='right')
        page.locator('.menu-item').get_by_text('放弃', exact=True).click()
        expect(page.locator('.task-exit[data-effect="blocks"]')).to_have_count(1)
        assert page.evaluate("DIDA.S.task('motion-c').abandoned")
        page.evaluate("DIDA.setView({type: 'smart', id: 'trash'})")
        page.locator('#content .task-row[data-id="motion-d"]').click(button='right')
        page.locator('.menu-item').get_by_text('永久删除', exact=True).click()
        assert page.evaluate("!!DIDA.S.task('motion-d')")
        page.locator('.modal').get_by_role('button', name='删除', exact=True).click()
        expect(page.locator('.task-exit[data-effect="burn"]')).to_have_count(1)
        expect(page.locator('.task-fire-burn .task-fire-front')).to_have_count(1)
        assert page.evaluate("DIDA.S.task('motion-d') === null")
        expect(page.locator('.task-exit')).to_have_count(0)
        expect(page.locator('.task-fire')).to_have_count(0)
    elif ISSUE == 'shared-task-drag':
        page.set_viewport_size({'width': 1500, 'height': 900})
        page.emulate_media(reduced_motion='no-preference')
        page.evaluate('''() => {
            DIDA.S.state.tasks = [];
            DIDA.S.settings.sortMode = 'manual';
            DIDA.S.settings.matrix = {};
            DIDA.S.addTask({id: 'shared-a', title: 'Shared source', priority: 3,
                dueDate: new Date(2026, 10, 18, 10, 30).getTime(), allDay: false});
            DIDA.S.addTask({id: 'shared-b', title: 'Shared peer'});
            DIDA.setView({type: 'smart', id: 'inbox'});
        }''')

        def drag_to(source, target, fx=.5, fy=.8):
            a, b = source.bounding_box(), target.bounding_box()
            page.mouse.move(a['x'] + min(75, a['width'] / 2), a['y'] + a['height'] / 2)
            page.mouse.down()
            page.mouse.move(b['x'] + b['width'] * fx, b['y'] + b['height'] * fy, steps=12)
            expect(page.locator('.task-drag-ghost')).to_be_visible()

        def finish_drag():
            page.mouse.up()
            expect(page.locator('.task-drag-slot')).to_have_count(0)
            expect(page.locator('.task-drag-ghost')).to_have_count(0)

        drag_to(page.locator('.task-row[data-id="shared-a"]'), page.locator('.task-row[data-id="shared-b"]'))
        expect(page.locator('.rows > .task-drag-slot')).to_be_visible()
        assert page.evaluate("DIDA.S.task('shared-a').sortOrder < DIDA.S.task('shared-b').sortOrder")
        finish_drag()
        expect(page.locator('#content .task-title')).to_have_text(['Shared peer', 'Shared source'])

        page.evaluate("DIDA.setView({type: 'smart', id: 'matrix'})")
        quad = page.locator('.mx-quad[data-q="1"]')
        drag_to(page.locator('.mx-task[data-id="shared-a"]'), quad)
        expect(quad.locator('.task-drag-slot')).to_be_visible()
        assert page.evaluate("DIDA.S.task('shared-a').priority") == 3
        finish_drag()
        expect(quad.locator('.mx-task[data-id="shared-a"]')).to_be_visible()
        assert page.evaluate("DIDA.S.task('shared-a').priority") == 2

        page.evaluate("DIDA.setView({type: 'smart', id: 'calendar'})")
        day = page.locator('.cal-cell[data-day="2026-11-19"]')
        drag_to(page.locator('.cal-task[data-id="shared-a"]'), day)
        expect(day).to_have_class('cal-cell drop')
        finish_drag()
        expect(day.locator('.cal-task[data-id="shared-a"]')).to_be_visible()
        assert page.evaluate("new Date(DIDA.S.task('shared-a').dueDate).getHours()") == 10
        assert page.evaluate("new Date(DIDA.S.task('shared-a').dueDate).getMinutes()") == 30
    elif ISSUE == 'motion':
        page.evaluate('''async () => {
            const {menu, toast, modal} = await import('/js/ui.js');
            window.motionProbe = {menu, toast, modal};
            menu({x: 100, y: 100}, [{label: 'Motion example'}]);
        }''')
        expect(page.locator('.menu')).to_have_css('animation-timing-function', 'cubic-bezier(0, 0, 0.58, 1)')
        for reduced in ('no-preference', 'reduce'):
            page.emulate_media(reduced_motion=reduced)
            page.evaluate("motionProbe.toast('Motion example', 'check', 350)")
            toast = page.locator('.toast')
            expect(toast).to_have_css('animation-name', 'fade' if reduced == 'reduce' else 'toastIn')
            page.wait_for_function("document.querySelector('.toast.leaving')", polling='raf')
            leaving = toast.evaluate('''el => {
                const css = getComputedStyle(el);
                return [css.animationName, css.animationTimingFunction, css.animationDuration];
            }''')
            assert leaving == ['fadeOut' if reduced == 'reduce' else 'toastOut',
                               'cubic-bezier(0.42, 0, 1, 1)', '0.15s']
            expect(toast).to_have_count(0)
        page.evaluate("motionProbe.modal({title: 'Motion example'})")
        expect(page.locator('.modal')).to_have_css('animation-name', 'fade')
        page.keyboard.press('Escape')
        expect(page.locator('.modal')).to_have_count(0)
    else:
        raise ValueError(sys.argv[1])
    if ISSUE != '14':
        shot(page)
    print(f'Issue #{sys.argv[1]}: UI assertions passed')
    browser.close()
