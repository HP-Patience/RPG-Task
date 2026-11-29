#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const docs = read('README.md');

if (pkg.scripts['tauri:dev'] !== 'tauri dev') throw new Error('缺少 tauri:dev 脚本');
if (pkg.scripts['tauri:build'] !== 'tauri build') throw new Error('缺少 tauri:build 脚本');
if (!pkg.devDependencies || !pkg.devDependencies['@tauri-apps/cli']) throw new Error('缺少 Tauri CLI 依赖');
if (!docs.includes('Shift + Ctrl + Space')) throw new Error('README 未记录全局快捷键');
if (!docs.includes('npm run tauri:dev')) throw new Error('README 未记录桌面启动命令');

console.log('Desktop command documentation: PASS');
