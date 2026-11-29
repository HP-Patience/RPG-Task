<p align="center">
  <img src="./assets/readme/hero.svg" width="100%" alt="滴答清单 · 个人版：照着滴答清单桌面版重做的本地任务管理器，右侧是应用真实的任务行样式">
</p>

<p align="center">
  <strong>给自己用的本地任务管理器：清单、日历、四象限、番茄钟和习惯打卡，都收在一个窗口里。</strong><br>
  照着滴答清单桌面版重做界面与交互，数据只写进本机 <code>data/store.json</code>，不登录、不联网。
</p>

<p align="center">
  <a href="https://github.com/Celyn-number3/dida-personal"><img src="https://img.shields.io/badge/平台-Windows-4772FA" alt="平台：Windows"></a>
  <a href="#快速开始"><img src="https://img.shields.io/badge/运行时-Node%2018%2B-339933?logo=nodedotjs&logoColor=white" alt="运行时：Node 18 及以上"></a>
  <a href="package.json"><img src="https://img.shields.io/badge/第三方依赖-0-2FBF71" alt="第三方依赖：0"></a>
  <a href="#数据在哪"><img src="https://img.shields.io/badge/数据-100%25%20本地-F5A623" alt="数据 100% 保存在本地"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/许可-MIT-4772FA" alt="许可：MIT"></a>
  <a href="https://github.com/Celyn-number3/dida-personal/commits"><img src="https://img.shields.io/github/last-commit/Celyn-number3/dida-personal?color=4772FA" alt="最近提交"></a>
</p>

<img src="./assets/readme/shot-dark.png" width="100%" alt="深色模式下的今天视图，右侧展开任务详情：优先级、标签、子任务进度和 Markdown 备注">

## 这是什么

一个只跑在自己电脑上的任务管理应用。打开就是「今天」，左侧是清单，右侧点开就是任务详情——和滴答清单桌面版的操作习惯基本一致，但它没有账号、没有服务器、没有同步协议，关掉网也能用。

界面里的图标、配色、行高、日期格式全部重新实现，没有使用原版的任何文件。任务数据模型是照着原版本地数据库的字段设计的（`priority` / `status` / `allDay` / `dueDate` / `repeatFlag` / `tag` / `parentId` / `pinnedTime` 等），所以从原版迁移过来的数据不会走样。

## 界面

今天视图，任务按「已过期 / 今天 / 已完成」分组，左侧是图标导航与清单面板，右侧是优先级方块、日期与优先级旗：

<p align="center">
  <img src="./assets/readme/shot-today.png" width="100%" alt="今天视图：已过期与今天分组，圆形优先级复选框、日期、标签、优先级旗，底部是快速添加栏">
</p>

左键点任务，详情在右侧面板打开；右键弹出上下文菜单，日期与优先级都是可直接点的图标：

<p align="center">
  <img src="./assets/readme/shot-context-menu.png" width="100%" alt="右键任务弹出上下文菜单：日期快捷图标、四色优先级旗、添加子任务、置顶、放弃、移动到、标签、开始专注、创建副本、复制链接、打开便签、转换为笔记、删除">
</p>

<p align="center">
  <img src="./assets/readme/shot-calendar.png" width="49.5%" alt="月历视图：任务按日期排在格子里，可拖动改期">
  <img src="./assets/readme/shot-matrix.png" width="49.5%" alt="四象限视图：高、中、低、无优先级分四格，拖动卡片即改优先级">
</p>
<p align="center">
  <img src="./assets/readme/shot-kanban.png" width="49.5%" alt="看板视图：按优先级分列，卡片可拖动换列">
  <img src="./assets/readme/shot-timeline.png" width="49.5%" alt="时间线视图：未来三周横向排布，单日任务显示为圆点">
</p>
<p align="center">
  <img src="./assets/readme/shot-pomodoro.png" width="49.5%" alt="番茄专注：圆环倒计时、每日目标、最近七天柱状图和专注记录">
  <img src="./assets/readme/shot-habits.png" width="49.5%" alt="习惯打卡：本周七天格子、连续天数和累计次数">
</p>

## 功能

**清单与任务**

- 图标导航 + 清单面板：收集箱、今天、最近 7 天、所有、已完成、垃圾桶
- 自定义清单：颜色、重命名、拖拽排序；删除清单时任务进垃圾桶
- 任务属性：标题、Markdown 备注、子任务、优先级、日期时间 / 全天、重复规则、提醒、标签、置顶
- **左键**点任务 → 详情在窗口右侧面板打开；**右键** → 上下文菜单（日期快捷图标、四色优先级旗、添加到子任务、置顶、放弃、移动、标签、开始专注、创建副本、复制链接、便签、转笔记、删除）
- 窗口宽度不足时详情自动改为弹窗，也可在「显示设置」里手动切换
- 重复任务完成时自动滚到下一次，并留下一条已完成记录
- 行内拖拽排序，拖到别的清单就换清单

**四种视图**（顶部切换，按视图分别记忆）

- 列表：按日期或优先级智能分组，六种排序方式
- 看板：按清单 / 优先级 / 标签 / 日期分列
- 时间线：横向排未来三周，单日任务显示为圆点
- 日历：月视图 / 周视图 / 日程视图，拖动任务改期，点空白格直接新建

**另外四块**

- 四象限：优先级即象限，拖动卡片改优先级
- 番茄专注：时长可调，圆环倒计时、每日目标、最近 7 天柱状图、专注记录
- 习惯打卡：卡片网格、本周七天打卡、连续天数、月历与打卡日志
- 统计：总览 / 任务 / 专注三个维度，完成率、趋势与专注记录

**其它**

- 全局搜索（标题 + 备注 + 标签 + 清单）、`Ctrl + K` 指令菜单、按优先级 / 日期 / 关键词组合的过滤器
- 深浅色主题、强调色可换
- 数据原子写入 + 每次保存留快照 + 导出 / 导入 / 按快照恢复

## 快速开始

需要 Node.js 18 或更高（`tools/` 里的导入脚本需要 Node 22+，它用到了内置的 `node:sqlite`）。

```powershell
git clone https://github.com/Celyn-number3/dida-personal.git
cd dida-personal
node server.js
```

然后打开 <http://127.0.0.1:7799/>。

Windows 上更省事：双击 **`启动滴答.cmd`**，它会起服务并用 Edge 的应用窗口模式打开（没有地址栏和标签页，看起来就是个独立软件）。端口被占用会自动顺延，实际端口写在 `data/port.txt`。

想固定到任务栏：在应用窗口里点「…」→「应用」→「将此站点作为应用安装」。

### Tauri 桌面版

需要 Node.js 18+、Rust MSVC 工具链、Visual Studio C++ 生成工具和 WebView2。安装 npm 依赖后运行：

```powershell
npm install
npm run tauri:dev
```

桌面版会自己启动本地任务服务。即使当前焦点在其他 Windows 软件中，也可以按
`Shift + Ctrl + Space` 唤起横向快速输入框。输入 `明天下午3点开会 #工作 !!` 并回车，即可按下方的规则创建任务；按 `Esc` 取消。未指定 `@清单` 时，默认写入当前清单或收集箱。退出桌面版后，全局快捷键不再生效。

桌面版默认使用 `%APPDATA%\com.dida.personal\data\store.json`。从源码首次运行时，如果该文件不存在，会复制项目已有的 `data/store.json`，不会覆盖原文件；安装版可通过设置中的数据导入迁移。原来的 `启动滴答.cmd`、浏览器访问和 CLI 默认仍使用项目的 `data/`。若要让 CLI 访问桌面版数据，可在终端设置 `$env:DIDA_DATA_DIR = "$env:APPDATA\com.dida.personal\data"`。

生成 Windows 安装包：

```powershell
npm run tauri:build
```

第一版打包仍需要运行环境能找到 Node.js；将 Node.js 一起打进安装包属于后续发布工作。

首次启动是空库。想先看看填满数据的样子，可以生成一份示例清单：

```powershell
node tools/reset.js     # 收集箱 + 👋 欢迎 + 工作 / 个人 / 购物，含 5 条引导任务
node tools/seed.js      # 更完整的演示数据：28 条任务、标签、习惯、番茄记录
```

## 快速添加的自然语言

底部输入框直接写一句话，右侧会实时显示解析结果：

```
明天下午3点 和设计师对齐改版方案 #会议 !!
每周一 9点 站会 @工作
周五 交周报 #工作 !!!
```

| 写法 | 例子 |
| --- | --- |
| 日期 | 今天 / 明天 / 后天 / 周三 / 下周一 / 11月12日 / 11-12 / 12号 |
| 时间 | 15:30 / 下午3点 / 晚上8点半 / 早上9点（不写就是全天） |
| 重复 | 每天 / 每个工作日 / 每周一 / 每两周 / 每月 / 每年 |
| 优先级 | `!` 低、`!!` 中、`!!!` 高 |
| 标签、清单 | `#标签名`、`@清单名` |

`Enter` 保存，`Ctrl + Enter` 保存并打开详情。

## 命令行工具 dida

界面之外还有一套终端命令（写法参考官方 [DIDA CLI](https://help.dida365.com/articles/7464976698707017728)），直接读写同一份数据，**不需要启动服务**，服务开着时也双向即时同步。

```powershell
npm link        # 一次即可，之后任意目录都能用 dida
```

```powershell
dida today                              # 今天要做的
dida task add "明天下午3点 开会 #工作 !!"   # 和界面一样的中文自然语言
dida task complete 开会                  # 也可写任务 ID
dida task list --json                   # 给脚本 / AI Agent 用
dida search 周报
dida habit check 喝水
dida focus list --days 7
dida server status
```

完整命令：`dida --help`；详见 [使用说明.md](使用说明.md#七命令行工具-dida)。

## 快捷键

| 操作 | 按键 |
| --- | --- |
| 快速添加任务 | `Alt + Shift + A` |
| 桌面版全局快速添加 | `Shift + Ctrl + Space` |
| 指令菜单 | `Ctrl + K` |
| 搜索 | `Ctrl + F` 或 `/` |
| 今天 / 收集箱 / 最近 7 天 / 日历 | `T` / `I` / `W` / `C` |
| 删除选中任务 | `Delete` |
| 关闭详情或弹窗 | `Esc` |

## 数据在哪

| 内容 | 位置 |
| --- | --- |
| 全部数据 | `data/store.json` |
| 自动快照 | `data/backups/`（每次保存前一份，保留最近 40 份） |
| 手动导出 | 设置 → 数据 → 导出 |

写入是「先写临时文件再原子替换」，异常断电不会把文件写坏；恢复入口在「设置 → 数据 → 历史备份」。

## 从滴答清单导入

```powershell
node tools/import-ticktick.js                     # 只预览，生成 data/import-preview.json
node tools/import-ticktick.js --apply             # 合并进现有数据（会先自动备份）
node tools/import-ticktick.js --apply --replace   # 完全覆盖
```

默认读取 `%APPDATA%\Tick_Tick\TickTick.db` 的副本（不动原库），会转换清单、任务、子任务、标签、重复规则和完成状态。

## 目录结构

```
open_dida/
├─ 启动滴答.cmd          Windows 双击启动
├─ dida.cmd              命令行入口
├─ server.js             本地服务：静态文件 + 状态读写 + 自动快照
├─ bin/dida.cjs          命令行工具（全部命令行子命令）
├─ lib/
│  ├─ store.cjs          存储层（服务与 CLI 共用，原子写入 + 快照）
│  ├─ core.cjs           任务/清单/习惯等业务操作（两边共用）
│  └─ date.cjs           日期工具
├─ data/store.json       你的数据（不入库）
├─ public/
│  ├─ index.html
│  ├─ css/app.css        全部样式，含深色主题
│  └─ js/
│     ├─ app.js          外壳、侧栏、路由、快捷键、设置
│     ├─ store.js        前端的数据模型与增删改查
│     ├─ nlp.js          中文自然语言解析（CLI 也复用）
│     ├─ detail.js       右侧任务详情面板
│     ├─ ui.js           菜单 / 弹窗 / 日期选择器
│     └─ views/          列表、看板、日历、时间线、四象限、番茄、习惯
└─ tools/                演示数据、重置、导入、截图与测试
```

改样式只动 `public/css/app.css`，改交互在 `public/js/`，不需要构建，刷新即生效。
命令行改 `bin/dida.cjs`，业务逻辑改 `lib/core.cjs`（服务和 CLI 共用，改一处两边一致）。

### 测试

```powershell
node tools/cli-test.cjs                     # 命令行 40 项
# 界面回归（需服务已启动）
node tools/shot.js --url http://127.0.0.1:7799/ --out /tmp/s.png --eval-file tools/smoke.js
```

## 已知限制

- **提醒只在程序开着时触发**（系统通知 + 应用内提示），关掉窗口就不会弹
- 单机应用，**没有多设备同步**；换机器就把 `data/store.json` 拷过去
- 没做：附件、共享协作、日历订阅、桌面便签
- 没有账号体系，同一台电脑上谁打开都能看到全部内容
- README 截图里的任务是示例数据，不是真实使用记录

更细的操作说明（端口、固定到任务栏、备份恢复步骤）见 [使用说明.md](使用说明.md)。

## 许可

[MIT](LICENSE)。界面与交互参考滴答清单（TickTick / 滴答清单）桌面版，代码与图形资源为重新实现，与原版无关联，仅供个人使用。
