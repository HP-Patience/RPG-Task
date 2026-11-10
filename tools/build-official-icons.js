// 把官方 webapp 的 951 个 SVG symbol 编译成应用可用的图标表
// 输入：evidence/sprite-raw.json
// 输出：public/js/icons-official.js
const fs = require('fs');
const path = require('path');

const RAW = path.join(__dirname, '..', 'evidence', 'sprite-raw.json');
const OUT = path.join(__dirname, '..', 'public', 'js', 'icons-official.js');

const symbols = JSON.parse(fs.readFileSync(RAW, 'utf8'));

// 只保留我们实际会用到的一批（按 id 白名单），避免文件过大
// 分组：侧栏 / 任务操作 / 优先级 / 复选框 / 视图模式 / 日期 / 其他
const WANTED = [
  // 左侧导航栏（28 网格）
  'list-sidebar', 'calendar-sidebar', 'matrix-sidebar', 'habit-sidebar',
  'countdown-sidebar', 'v1_TabAI', 'search-sidebar', 'sidebar-sync',
  'notification-sidebar', 'question-sidebar',

  // 侧栏清单区
  'inbox-list', 'today-list', 'tomorrow-list', 'completed-list', 'closed-list',
  'sidebar-completed-list', 'sidebar-today-list', 'sidebar-summary-list',
  'all-list', 'normal-list', 'note-list', 'habit-list', 'wont-do-list',
  'sidebar-tag', 'sidebar-folder-open', 'sidebar-collapse', 'sidebar-expand',
  'sidebar-trigger', 'sidebar-trigger-right',

  // 复选框
  'checkbox', 'input-checkbox', 'input-checkedbox', 'multi-checkbox',
  'multi-completed', 'checkbox-circle-line', 'checkbox-detail', 'selected',
  'hover-checkbox',

  // 优先级旗
  'priority-0', 'priority-1', 'priority-2', 'priority-3', 'flags',

  // 视图模式
  'list-mode', 'kanban-mode', 'timeline-mode', 'workflow-mode', 'normal-mode',
  'text-mode', 'subtask-mode', 'calendar-classic', 'calendar-modern',
  'calendar-schedule', 'calendar-timetable', 'calendar-list',

  // 分组 / 排序
  'group-by-none', 'group-by-list', 'group-by-priority', 'group-by-tag',
  'group-by-dueDate', 'group-by-assignee', 'group-by-custom',
  'sort', 'sort-by-default', 'sort-by-duedate', 'sort-by-priority',
  'sort-by-tag', 'sort-by-title', 'sort-by-list', 'sort-by-create-time',
  'sort-by-modified-time', 'sort-by-completion', 'sort-by-complete',
  'order-direction', 'open-views',

  // 任务详情 / 操作
  'add', 'add-small', 'add-btn', 'more', 'more-titlebar', 'more-for-task',
  'delete', 'edit', 'copy', 'copy-link', 'copy-task-link', 'rename',
  'subtask', 'subtask-add', 'real-subtask', 'item-note', 'note', 'remark',
  'comment', 'attachment', 'item-attachment', 'item-repeat', 'repeat',
  'item-reminder', 'item-reminder-outline', 'reminder', 'duedate',
  'no-date', 'date-unselected', 'detail-date-unselected', 'overdue',
  'close', 'selected', 'pin-task', 'unpin-task', 'archive', 'unarchive',
  'undo', 'restore', 'send', 'save', 'pen', 'tag', 'tags', 'parent-tag',
  'folder', 'folder-open', 'arrow-up', 'arrow-down', 'arrow-back',
  'chevron-left', 'chevron-right', 'down-arrow', 'right-triangle-down',
  'thin-triangle-down', 'small-triangle-down', 'bold-triangle-down',

  // 日历
  'quick-today', 'quick-tomorrow', 'quick-nextweek', 'quick-nextmonth',
  'quick-nextperiod', 'last-month', 'next-month', 'last-week', 'this-week',
  'weeks', 'range-prev', 'range-next', 'calendar-add', 'calendar-repeat',
  'calendar-pomo', 'calendar-habit', 'calendar-note', 'calendar-countdown',

  // 番茄 / 专注
  'pomo', 'pomo-start', 'pomo-stop', 'pomo-get', 'pomo-note-circle',
  'pomo-task-circle', 'start-pomo', 'title-tomato', 'title-stopwatch',
  'tomato', 'tomato-outline', 'stopwatch', 'stopwatch-outline',
  'focus-exit', 'focus-link', 'focus-pause', 'focus-ready', 'focus-settings',
  'focus-time-add', 'focus-time-sub', 'play',

  // 习惯
  'habit-card', 'habit-done', 'habit-undone', 'habit-calendar-uncomplete',
  'habit-log', 'habit-reset', 'habit-done', 'current-streak',
  'habit-current-streak', 'habit-month-amount', 'habit-month-checkins',
  'habit-month-complete-rate', 'habit-total-amount', 'habit_record_uncomplete',
  'habit-task-done', 'habit-task-undone', 'habit-emoji-smile',
  'habit-emoji-smiley', 'habit-emoji-sad', 'habit-emoji-cry',
  'habit-emoji-general',

  // 四象限
  'quadrant1-icon', 'quadrant2-icon', 'quadrant3-icon', 'quadrant4-icon',
  'outlined-matrix', 'matrix-sidebar',

  // 倒数日
  'type_countdown', 'type_anniversary', 'type_birthday', 'type_holiday',
  'list_anniversary', 'countdown-pinned', 'countdown-unpinned',

  // 搜索 / 帮助 / 设置
  'search', 'search-thin', 'search-history', 'clear-input',
  'setting', 'setting-appearance', 'setting-date', 'setting-feature',
  'setting-notifications', 'setting-notification', 'setting-shortcuts',
  'setting-profile', 'setting-about', 'setting-more', 'setting-premium',
  'setting-sidebar', 'setting-smart', 'keyboard', 'light', 'help', 'help-center',
  'question', 'feedback', 'error-warning-line', 'warning-new', 'invalid', 'show-completed', 'hide-completed',
  'show-details', 'hide-details', 'show-subtasks', 'hide-subtasks',
  'print-in-list', 'export-placeholder', 'download', 'upload', 'refresh',
  'eye', 'lock', 'crown', 'premium', 'vip', 'vip-circle', 'circle-vip',
  'star-placeholder', 'highlight',

  // 空状态
 'search-empty', 'empty-search-2', 'empty-task-list-2',
 'empty-inbox-2', 'empty-completed-2', 'empty-trash-2',
 'empty-calendar-list-2', 'empty-countdown-2', 'empty-note-2',
 'cycleUnDone',

  // 统计
  'statistics', 'statistics_yuan', 'taskStatistics', 'pomoStatistics',
  'trend-up', 'trend-down', 'trend',

  // 其他常用
  'drag', 'crop', 'color', 'add-color', 'no_color', 'no-tag',
  'timezone', 'current-timezone', 'location-at', 'photo', 'image_gallary',
  'pdf', 'doc', 'xls', 'ppt', 'zip', 'csv', 'md-markdown',
  'link-placeholder', 'edit-link', 'disconnect', 'wechat-pay', 'alipay',
  'ios', 'android', 'device_mac', 'device_windows', 'device_linux',
  'device_iphone', 'device_ipad', 'device_android'
];

// 清理单个 symbol 的 HTML：只保留内部绘图元素，去掉 clipPath 依赖（会影响外部复用）
function cleanSymbol(sym) {
  let html = sym.html;
  // 去掉 symbol 外壳
  html = html.replace(/^<symbol[^>]*>/, '').replace(/<\/symbol>$/, '');

  // 收集 defs 里的 linearGradient / radialGradient（颜色渐变需要保留）
  const defsMatch = html.match(/<defs>([\s\S]*?)<\/defs>/);
  let defs = '';
  if (defsMatch) {
    defs = defsMatch[1];
    // 保留渐变，剔除 clipPath（它引用的 rect 会裁掉外部缩放）
    defs = defs.replace(/<clipPath[\s\S]*?<\/clipPath>/g, '');
    // 给渐变 id 加前缀，避免多个图标同时出现时 id 冲突
    const prefix = 'ofi-' + sym.id.replace(/[^a-zA-Z0-9]/g, '_') + '-';
    defs = defs.replace(/id="([^"]+)"/g, (m, g) => `id="${prefix}${g}"`);
    defs = defs.replace(/url\(#([^)]+)\)/g, (m, g) => `url(#${prefix}${g})`);
    html = html.replace(/<defs>[\s\S]*?<\/defs>/, `<defs>${defs}</defs>`);
    // 同步引用
    html = html.replace(/url\(#([^)]+)\)/g, (m, g) => `url(#${prefix}${g})`);
  }

  // 剥离 <g clip-path="url(#xxx_a)"> 外壳，但保留内部
  html = html.replace(/<g[^>]*clip-path="url\(#[^)]*\)"[^>]*>/g, '<g>');
  // 去掉内联 <style>（会污染全局）
  html = html.replace(/<style>[\s\S]*?<\/style>/g, '');
  // 去掉残留的 clipPath defs
  html = html.replace(/<clipPath[\s\S]*?<\/clipPath>/g, '');

  // 压缩浮点精度（官方路径会带 13 位小数，视觉上完全不需要）
  html = html.replace(/-?\d+\.\d{4,}/g, (num) => {
    const v = parseFloat(num);
    return (Math.round(v * 1000) / 1000).toString();
  });
  // 合并多余空白
  html = html.replace(/\s{2,}/g, ' ');
  return html.trim();
}

const out = {};
const meta = {};
let kept = 0;
const missing = [];

for (const id of [...new Set(WANTED)]) {
  const sym = symbols.find((s) => s.id === id);
  if (!sym) {
    missing.push(id);
    continue;
  }
  const vb = sym.vb || '0 0 24 24';
  out[id] = cleanSymbol(sym);
  // 官方若声明 fill="none"，说明是描边图标（线条画），渲染时不能实心填充
  const rawFill = (sym.html.match(/^<symbol([^>]*)>/) || [])[1] || '';
  const stroke = /fill="none"/.test(rawFill);
  meta[id] = { vb, stroke: stroke ? 1 : 0 };
  kept++;
}

const head = `// 官方图标（直接从 dida365.com 网页端的 SVG sprite 提取，共 ${kept} 个）
// 每个条目保留原始 viewBox，路径为官方原始矢量数据
export const OFFICIAL_ICONS = ${JSON.stringify(out, null, 2)};

export const OFFICIAL_META = ${JSON.stringify(meta, null, 2)};

/* 按官方 viewBox 输出 svg
   - stroke=1：描边图标（fill:none），用 currentColor 描边，线宽按网格比例
   - stroke=0：实心图标，用 currentColor 填充
*/
export function officialIcon(name, size = 18, cls = '') {
  const body = OFFICIAL_ICONS[name];
  if (!body) return '';
  const m = OFFICIAL_META[name] || {};
  const vb = m.vb || '0 0 24 24';
  if (m.stroke) {
    // 描边粗细按 viewBox 宽度换算，视觉上统一到 ~1.6px @ 24 网格
    const vbw = parseFloat(vb.split(' ')[2]) || 24;
    const sw = (1.6 * vbw) / 24;
    return \`<svg class="\${cls}" width="\${size}" height="\${size}" viewBox="\${vb}" fill="none"
      stroke="currentColor" stroke-width="\${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">\${body}</svg>\`;
  }
  return \`<svg class="\${cls}" width="\${size}" height="\${size}" viewBox="\${vb}" fill="currentColor" aria-hidden="true">\${body}</svg>\`;
}

export function hasOfficial(name) {
  return !!OFFICIAL_ICONS[name];
}
`;

fs.writeFileSync(OUT, head, 'utf8');
console.log('kept:', kept, '->', OUT);
console.log('missing:', missing.length, missing.join(', '));
console.log('size:', (fs.statSync(OUT).size / 1024).toFixed(1), 'KB');
