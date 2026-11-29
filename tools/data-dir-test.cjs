#!/usr/bin/env node
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const assert = require('node:assert/strict');

const ROOT = path.join(__dirname, '..');
const CLI = path.join(ROOT, 'bin', 'dida.cjs');
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dida-data-dir-'));
const env = Object.assign({}, process.env, { DIDA_DATA_DIR: tmpDir, NO_COLOR: '1' });

try {
  const status = JSON.parse(execFileSync(process.execPath, [CLI, 'auth', 'status', '--json'], {
    cwd: ROOT,
    env,
    encoding: 'utf8'
  }));
  const expected = path.join(tmpDir, 'store.json');
  if (path.resolve(status.dataFile) !== path.resolve(expected)) {
    throw new Error(`数据文件路径错误：${status.dataFile}`);
  }

  execFileSync(process.execPath, [CLI, 'task', 'add', '隔离数据目录测试', '--json'], {
    cwd: ROOT,
    env,
    encoding: 'utf8'
  });
  const saved = JSON.parse(fs.readFileSync(expected, 'utf8'));
  if (!saved.tasks.some((task) => task.title === '隔离数据目录测试')) {
    throw new Error('任务未写入隔离数据目录');
  }

  execFileSync(process.execPath, ['-e', `
    const assert = require('node:assert/strict');
    const fs = require('node:fs');
    const store = require('./lib/store.cjs');
    (async () => {
      fs.mkdirSync(store.STORE_FILE + '.tmp');
      await assert.rejects(store.writeStore(store.readStore()));
      fs.rmdirSync(store.STORE_FILE + '.tmp');
      await store.writeStore(store.readStore());
    })().catch(err => { console.error(err); process.exitCode = 1; });
  `], { cwd: ROOT, env });
  assert.ok(JSON.parse(fs.readFileSync(expected, 'utf8')).rev > saved.rev);

  console.log('DIDA_DATA_DIR data isolation: PASS');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
