# AI 协作自动流转规则

本仓库是任务队列与审计记录。Muse 接收人的目标并规划；WorkBuddy 执行；Muse 独立复核；Codex 按需做最终审核。GitHub Issue 和 PR 是唯一任务状态来源。

## 状态机

`READY → WORKING → REVIEW → CODEX_REVIEW → CODEX_FINAL_REVIEW → HUMAN_APPROVAL → DONE`

返工支路：`REVIEW → REWORK → WORKING`

暂停支路：任一步骤发现凭据需求、破坏性操作、计划缺失/冲突、连续两次验收不通过或范围变化，标记 `BLOCKED` 并停止等待主人决策。

- `READY`：Muse 已写好完整计划，允许 WorkBuddy 开始。
- `WORKING`：WorkBuddy 已认领。只处理一项，避免重复执行。
- `REVIEW`：WorkBuddy 已开 PR，等待 Muse 独立复核。
- `REWORK`：Muse 写出逐项、可验证的返工意见；WorkBuddy 只修这些问题。
- `CODEX_REVIEW`：Muse 复核通过，交付 Codex 审核队列。
- `CODEX_FINAL_REVIEW`：用户已把 PR 链接交给 Codex，Codex 正在审核。
- `HUMAN_APPROVAL`：Codex 审查通过，等待用户明确批准合并/部署。
- `DONE`：用户批准的最终操作完成。
- `BLOCKED`：需要主人决策；Agent 不得自行解除。

每个任务对应一个 GitHub Issue；代码/文件变更走独立分支和 PR。Issue 中记录计划、验收条件、当前状态、PR 链接、返工次数和证据。状态以标签为准，评论用于详细记录。

## 运行节奏与额度

- WorkBuddy 自动化每小时检查一次队列；只领取最早的一个 `READY` 或 `REWORK` 任务。没有任务时结束，不发空转消息。
- Muse 每 10 分钟检查一次；只检查队列和 PR 状态。发现 `REVIEW` 时立即复核；没有待审任务则结束。
- Codex **不做定时轮询**，避免空队列检查消耗 Codex 额度。Muse 通过已配置的通知渠道提示主人；若无通知渠道，则在 Issue/PR 留评论。主人把 `CODEX_REVIEW` 对应的 PR 链接发给 Codex 后，Codex 才开始审核。
- 每次自动化必须先查当前标签/PR，避免重复认领、重复审查或覆盖他人更新。
- WorkBuddy 每项任务最多返工两轮；仍未通过则标记 `BLOCKED`。
- Muse 不合并、不部署、不把任务直接标成 `DONE`。Codex 不自动部署；最终变更等用户明确批准。

## Muse 创建任务时的必填项

Issue 正文包含：目标、不包含事项、执行窗口、每窗交付物、可观察的验收条件、风险边界、Muse 复核清单、失败/暂停条件。信息不足时先询问用户，不得创建 `READY` 任务。创建完成后标记 `READY`。

## WorkBuddy 交付格式

PR 描述必须包括：
1. 完成内容
2. 变更文件
3. 验证命令及结果（不能运行时写明原因）
4. 与计划的偏差
5. 未解决问题

## 权限与边界

只使用获授权的 `ai-team-public` 仓库；不给 Agent 任何密码、个人访问令牌或生产密钥。WorkBuddy 的 GitHub 权限以创建分支/PR 所需的最小范围为准。不要在公开 Issue/PR 中写入机密。无明确人工批准时，禁止合并到生产分支、部署、删数据、购买或变更权限。
