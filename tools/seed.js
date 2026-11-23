// 生成演示数据，便于核对界面（node tools/seed.js）
// 实际内容在 lib/demo-data.cjs，服务端首次启动时也用同一份，保证两边一致。
const fs = require('fs');
const path = require('path');
const { buildDemoState } = require('../lib/demo-data.cjs');

const DATA = path.join(__dirname, '..', 'data');
const FILE = path.join(DATA, 'store.json');

const state = buildDemoState();

fs.mkdirSync(DATA, { recursive: true });
fs.writeFileSync(FILE, JSON.stringify(state, null, 2), 'utf8');
console.log('演示数据已写入', FILE);
console.log('  任务', state.tasks.length, '· 习惯', state.habits.length, '· 番茄', state.pomodoros.length, '· 倒数日', state.countdowns.length);
console.log('  角色 Lv', state.player.level, '· 金币', state.player.gold, '· 宠物', state.player.pets.length);
