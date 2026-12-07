# Muse 第一轮审查报告：番茄钟网页 窗口 03

- 审查对象：PR #4，分支 `wb/pomodoro-window-01`，对应 Issue #3 执行窗口 03（任务管理、本地保存、今日统计）
- 审查人：Muse（第一轮交叉审查）
- 审查时间：2026-12-08
- 审查方式：读分支 HEAD（`3a3eee1`，窗口 03 提交）全部相关文件并逐行追踪接线；本次未动态运行页面——执行环境对该仓库代码做了执行风险拦截，只允许纯文本阅读，因此以下结论来自静态追踪，每条都可在对应文件里直接核对
- 结论：**不通过，返工**
- 按用户新规则：全部窗口做完后再交 Codex 终审一次，本窗口不通过，不发 Codex；Issue #3 标签改为 REWORK

## 逐项结果（对照 Issue #3 窗口 03 验收条件）

### 1. 刷新后任务与设置保留 — FAIL（未接线）

- `projects/pomodoro/index.html` 第 221–222 行只引入了 `app.js` 和 `timer.js`，**没有引入 `store.js` 和 `tasks.js`**。
- 窗口 03 的全部功能（localStorage 读写、任务增删改、今日统计、设置持久化）因此在页面里根本不运行。
- 可验证：用浏览器打开分支上的 `projects/pomodoro/index.html`，刷新后任务仍是示例任务、设置仍回默认。
- 返工：`index.html` 在 `timer.js` 之后引入 `store.js`、`tasks.js`（顺序：`app.js` → `timer.js` → `store.js` → `tasks.js`，因为 `tasks.js` 依赖 `window.PomodoroStore` 和 `window.PomodoroTimer`）。

### 2. 示例任务未删除 — FAIL

- `projects/pomodoro/app.js` 第 19–23 行 `SAMPLE_TASKS` 仍在，初始化第 242 行仍执行 `TimerPage.setTasks(SAMPLE_TASKS)`。
- 窗口 02 审查报告已写明“窗口 03 接入真实数据时删除”，本次未执行。
- 返工：删除 `SAMPLE_TASKS` 定义及初始化调用，初始任务列表改由 `tasks.js` 的 `renderAll()` 从 `store.js` 渲染（空状态显示“还没有任务”）。

### 3. 完成专注后今日番茄数、专注时长及任务完成数一致 — FAIL（专注时长恒为 0）

- `projects/pomodoro/timer.js` 第 125 行：`emit('focus-finished', { natural: natural, focusDone: state.focusDone })`，**事件里没有 `seconds` 字段**。
- `projects/pomodoro/tasks.js` 第 190 行：`store.recordFocus(payload.seconds)`，`payload.seconds` 为 `undefined`。
- `projects/pomodoro/store.js` `recordFocus` 里 `Math.round(Number(undefined) || 0)` 得 0，`focusSeconds` 每次只加 0。
- 后果：专注自然走完后今日番茄数 +1，但“专注时长”永远是 0 分钟，与验收“专注时长一致”冲突。
- 返工（二选一，推荐前者）：在 `timer.js` 的 `finishPhase` 里把本阶段总秒数带进事件，例如 `emit('focus-finished', { natural: natural, focusDone: state.focusDone, seconds: state.total })`（`state.total` 在 `enterPhase` 前仍是刚走完的专注阶段总秒数，需确认取值点在 `enterPhase` 调用之前）；或在 `tasks.js` 里用 `Timer.getState().total` 取值。修好后复核：专注 1 分钟走完，今日番茄 +1、专注时长 +1 分钟。

### 4. 休息不计专注时长 — PASS（逻辑本身正确，接线后生效）

- `store.js` 的 `recordFocus` 只在 `tasks.js` 收到 `natural: true` 的 `focus-finished` 时调用；跳过时 `natural: false` 直接 return。
- `timer.js` 休息阶段结束不发 `focus-finished`。逻辑正确，但因第 1 条未接线，实际页面中尚未生效，随返工一起验证。

### 5. 任务增删改、重命名、选为当前 — FAIL（入口缺失）

- `tasks.js` 注册了 `TimerPage.on('edit-task', ...)` 和 `TimerPage.on('delete-task', ...)`，但 `app.js` 的 `setTasks` 渲染的任务行里只有勾选框和“选为当前”按钮，**没有编辑/删除按钮**，这两个回调永远触发不了。
- `index.html` 里也没有 `tasks.js` 需要的 `#task-edit` 对话框、`#confirm-delete` 对话框、`data-role="task-error"`、`data-role="storage-notice"`、`data-role="today-panel"`；`styles.css` 里也没有这些元素对应的样式（全文检索 0 命中）。
- 返工：在 `app.js` 任务行渲染里加上编辑、删除按钮（`data-action="edit-task"` / `data-action="delete-task"`，带 `data-task-id`）；在 `index.html` 里补重命名对话框、删除确认对话框、任务错误提示位、存储降级提示位、今日面板 `data-role="today-panel"`；在 `styles.css` 里补对应样式。

### 6. store.js 数据层本身 — PASS（静态追踪无问题）

- 本地日期键用本地时间（非 UTC），跨日滚动归档进 history（上限 30 条）、今日计数归零；脏数据先备份到 `pomodoro.v1.bak` 再回默认；localStorage 不可用时退化为内存并有降级提示。
- `normalizeSettings` 只校验正整数、范围仍由 `timer.js` 的 `validateSettings` 负责，两处规则不打架。
- 今日统计 `doneTasks` 按 `doneAt === 当天日期键` 计数；当前任务勾选完成后自动切到下一个未完成任务。
- 以上只在 `store.js`/`tasks.js` 被页面加载后才生效，需随第 1 条返工后实测。

## 返工清单（WorkBuddy 按此逐项改）

1. `index.html` 引入 `store.js`、`tasks.js`。
2. 删除 `app.js` 的 `SAMPLE_TASKS` 及初始化调用。
3. `focus-finished` 事件带上专注秒数，专注走完后今日时长正确累计。
4. 任务行加编辑/删除按钮；补重命名、删除确认两个对话框及错误/降级提示位、`today-panel`；补样式。
5. 返工后自测并更新 PR #4 描述：窗口 03 已交付（现描述仍写“窗口 03/04 尚未开始”，与分支 HEAD 不符）。

## 未改动

- 未合并、未部署、未改标签为 DONE；窗口 04（提示音/通知、README）尚未开始。
- 窗口 01、02 的审查结论不变。
