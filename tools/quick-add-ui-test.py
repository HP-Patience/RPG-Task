"""Quick-add regression, using a fresh server and temporary task data."""
import json
import os
from pathlib import Path
import socket
import subprocess
import tempfile
from datetime import datetime, timedelta

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]

with tempfile.TemporaryDirectory(prefix='dida-quick-') as data, socket.socket() as occupied:
    occupied.bind(('127.0.0.1', 0))
    occupied.listen()
    port = occupied.getsockname()[1]
    server = subprocess.Popen(['node', 'server.js'], cwd=ROOT, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                              encoding='utf-8', env={**os.environ, 'DIDA_DATA_DIR': data,
                                                      'DIDA_PORT': str(port), 'DIDA_DESKTOP_CHILD': '1'})
    try:
        actual_port = int(server.stdout.readline())
        assert actual_port > port
        assert int((Path(data) / 'port.txt').read_text()) == actual_port
        url = f'http://127.0.0.1:{actual_port}/'
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(executable_path=os.getenv('CHROME_PATH'))
            page = browser.new_page(viewport={'width': 680, 'height': 76})
            page.goto(url + '?mode=quick-add')
            page.wait_for_function('window.DIDA !== undefined')
            field = page.locator('#quick-input')
            assert page.locator('#app').is_hidden()
            assert field.evaluate('(el) => el === document.activeElement')

            field.press('Enter')
            assert not (Path(data) / 'store.json').exists()
            text = '明天下午3点 开会 #工作 !!'
            field.fill(text)
            field.evaluate("el => el.dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter', isComposing: true}))")
            assert field.input_value() == text, '中文输入法确认不应提交任务'
            assert '中优先级' in page.locator('#quick-hint').inner_text()

            page.route('**/api/state', lambda route: route.fulfill(status=500) if
                       route.request.method == 'PUT' else route.continue_())
            field.press('Enter')
            page.get_by_text('保存失败', exact=False).first.wait_for()
            assert field.input_value() == text and field.is_visible()
            page.unroute('**/api/state')
            field.press('Enter')
            field.wait_for(state='hidden')
            tasks = json.loads((Path(data) / 'store.json').read_text(encoding='utf-8'))['tasks']
            matching = [task for task in tasks if task['title'] == '开会']
            assert len(matching) == 1
            task = matching[0]
            due = datetime.fromtimestamp(task['dueDate'] / 1000)
            assert due.date() == (datetime.now() + timedelta(days=1)).date() and due.hour == 15
            assert task['priority'] == 2 and task['tags'] == ['工作'] and task['projectId'] == 'inbox'

            page.reload()
            field.fill('取消的任务')
            field.press('Escape')
            field.wait_for(state='hidden')
            assert not any(task['title'] == '取消的任务' for task in page.request.get(url + 'api/state').json()['tasks'])
            page.goto(url)
            page.wait_for_function('window.DIDA !== undefined')
            assert page.locator('#qa-input').is_visible() and field.is_hidden()
            page.evaluate("DIDA.setView({type: 'smart', id: 'inbox'})")
            page.locator('#qa-input').fill('网页快速添加')
            page.locator('#qa-input').press('Control+Enter')
            assert page.locator('.dc-title').input_value() == '网页快速添加'
            print('Quick-add UI: PASS (focus, IME, parse, failed save, retry, cancel, browser fallback)')
    finally:
        server.stdin.close()
        try:
            assert server.wait(timeout=5) == 0
        except subprocess.TimeoutExpired:
            server.kill()
            server.wait(timeout=5)
            raise
    print('Desktop Node child: PASS (occupied port fallback and parent pipe close)')
