// 重置为初始状态（保留少量引导内容，清空演示数据）：node tools/reset.js
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const STORE = path.join(ROOT, 'data', 'store.json');

const now = Date.now();
const t = (id, projectId, title, content, extra = {}) => ({
  id,
  projectId,
  parentId: null,
  title,
  content,
  priority: 0,
  status: 0,
  allDay: true,
  startDate: null,
  dueDate: null,
  repeat: null,
  reminders: [],
  tags: [],
  sortOrder: now + id.length,
  createdTime: now,
  modifiedTime: now,
  completedTime: null,
  deleted: false,
  pinnedTime: null,
  ...extra
});

const state = {
  schema: 1,
  rev: 0,
  updatedAt: now,
  settings: {
    theme: 'light',
    accent: '#4772FA',
    sidebarWidth: 245,
    showCompleted: true,
    weekStart: 1,
    userName: '我',
    sortMode: 'smart',
    viewModes: {},
    pomo: { focus: 25, short: 5, long: 15, longEvery: 4, dailyGoal: 4, autoStart: false, sound: true },
    shortcuts: { addTask: 'Alt+Shift+A', palette: 'Ctrl+K', today: 'T', search: 'Ctrl+F' }
  },
  projects: [
    { id: 'inbox', name: '收集箱', color: '', isInbox: true, viewMode: 'list', sortOrder: 0, closed: false },
    { id: 'p_welcome', name: '👋 欢迎', color: '#00B8D9', viewMode: 'list', sortOrder: 1000, closed: false },
    { id: 'p_work', name: '工作', color: '#4772FA', viewMode: 'list', sortOrder: 2000, closed: false },
    { id: 'p_life', name: '个人', color: '#2FBF71', viewMode: 'list', sortOrder: 3000, closed: false },
    { id: 'p_shop', name: '购物', color: '#FF8A3D', viewMode: 'list', sortOrder: 4000, closed: false }
  ],
  tasks: [
    t(
      'w1',
      'p_welcome',
      '✅ 点圆圈完成任务，点标题打开详情',
      '详情面板里可以设置日期时间、优先级、标签、子任务、重复规则、提醒，备注支持 Markdown。'
    ),
    t(
      'w2',
      'p_welcome',
      '⌨️ 底部输入框试试「明天下午3点 开会 #工作 !!」',
      '中文时间、优先级、标签会被自动识别，输入框右侧会显示解析结果。Enter 保存，Ctrl+Enter 保存并打开详情。'
    ),
    t(
      'w3',
      'p_welcome',
      '📋 左侧可切换日历、四象限、番茄专注、习惯打卡',
      '日历里拖动任务可以改期；四象限里拖动可以换优先级；清单右上角可切换看板视图。'
    ),
    t(
      'w4',
      'p_welcome',
      '⌘ Ctrl+K 打开指令菜单，Ctrl+F 搜索',
      'Alt+Shift+A 直接聚焦快速添加；T 回到今天，I 到收集箱，W 到最近 7 天。'
    ),
    t(
      'w5',
      'p_welcome',
      '🎨 左下角切换深浅色，齿轮里可改番茄时长与强调色',
      '设置里还能导出 / 导入完整数据备份，所有数据都存在本机 data\\store.json。'
    )
  ],
  tags: [],
  habits: [],
  pomodoros: [],
  countdowns: [],
  filters: []
};

if (fs.existsSync(STORE)) {
  const bak = path.join(ROOT, 'data', `store-before-reset-${Date.now()}.json`);
  fs.copyFileSync(STORE, bak);
  console.log('原数据已备份到', bak);
}
fs.writeFileSync(STORE, JSON.stringify(state, null, 2), 'utf8');
console.log('已重置', STORE);
