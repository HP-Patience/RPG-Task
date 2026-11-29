#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const configPath = path.join(ROOT, 'src-tauri', 'tauri.conf.json');
const sourcePath = path.join(ROOT, 'src-tauri', 'src', 'main.rs');

if (!fs.existsSync(configPath)) throw new Error('缺少 src-tauri/tauri.conf.json');
if (!fs.existsSync(sourcePath)) throw new Error('缺少 src-tauri/src/main.rs');

const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
const source = fs.readFileSync(sourcePath, 'utf8');
const windows = config.app && Array.isArray(config.app.windows) ? config.app.windows : [];

if (!config.identifier) throw new Error('缺少 Tauri identifier');
if (config.bundle.resources['../server.js'] !== 'server.js' ||
    config.bundle.resources['../lib/'] !== 'lib/' || config.bundle.resources['../public/'] !== 'public/') {
  throw new Error('Node 服务与静态资源目录未保留');
}
if (!fs.existsSync(path.join(ROOT, 'src-tauri', config.bundle.icon[0]))) throw new Error('缺少 Windows 图标');
if (!source.includes('CTRL+SHIFT+SPACE')) throw new Error('未声明全局快捷键');
if (!source.includes('quick-add-toggle')) throw new Error('未声明快速输入事件');
if (!source.includes('DIDA_DATA_DIR')) throw new Error('未传入桌面数据目录');
if (!source.includes('down.swap(true')) throw new Error('未防止全局快捷键重复触发');
if (windows.length && !windows.some((window) => window.label === 'main')) throw new Error('缺少主窗口');

console.log('Tauri shell configuration: PASS');
