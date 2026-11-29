#!/usr/bin/env node
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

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

  console.log('DIDA_DATA_DIR data isolation: PASS');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
