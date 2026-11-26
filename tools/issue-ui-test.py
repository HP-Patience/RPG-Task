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
        expect(project.locator('.p-ico svg')).to_be_visible()
        expect(project.locator('.p-name')).to_have_text('工作')
        expect(project).not_to_contain_text('💼')
    else:
        raise ValueError(sys.argv[1])
    if ISSUE != '14':
        shot(page)
    print(f'Issue #{sys.argv[1]}: UI assertions passed')
    browser.close()
