# 官方 webapp 规格（自动提取）

> 来源：dida365.com 网页端 computed style，非猜测值

## 布局

| 项 | 值 |
| --- | --- |
| 左侧图标栏 | 50px（class 里写死 w-[50px]） |
| 图标栏背景 | rgb(245,245,245) |
| 图标栏右边框 | 1px rgba(25,25,25,0.05) |
| 清单面板 | 240px |
| 主内容区 | 从 x=290 开始（240 + 50） |
| 侧栏条目高 | 36px，圆角 10px，padding 0 12px |
| 任务行高 | 32px |
| 基准字号 | 14px |
| 正文字重 | 400（标题也不加粗） |
| 添加任务框行高 | 40px |
| 占位符颜色 | rgba(25,25,25,0.2) |

## 字体

AppestInter（自有字体，4 个字重已下载到 public/fonts/）

## 色板（官方 CSS 变量）

| 变量 | 值 |
| --- | --- |
| --primary-color | #4772fa |
| --primary-hover-color | #6c8efb |
| --primary-active-color | #3e60cd |
| --front-color | #191919 |
| --color-priority-high | 225,62,57 |
| --color-priority-medium | 250,168,12 |
| --color-priority-low | 71,114,250 |
| --color-warn-red | 224,49,49 |
| --color-green | 12,206,156 |
| --color-orange | 255,89,0 |
| --color-highlight | 251,193,64 |
| --color-pro | 255,142,10 |
| --color-card-bg | 250,250,250 |
| --color-left-sidebar-bg-color | 245,245,245 |
| --color-card-mode-color | 255,255,255 |
| --color-light-black | 51,51,51 |
| --color-dark-card-bg | 30,30,30 |

## 图标

- 951 个官方 SVG symbol，已编译 280 个常用图标到 
- 网格：24×24 为主（425 个），另有 28/32/168/200 等
- 主色 #191919，描边类图标 fill=none

## 侧栏图标顺序（实测）

列表 → 日历 → 四象限 → 习惯 → AI 助手 → 倒数日 → 番茄(圆环) → 搜索
