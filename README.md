# AI Team 协作工作流

此仓库用于 Muse 规划、WorkBuddy 执行、Muse 复核和 Codex 最终审核。

自动流转状态、权限边界与两边可粘贴的定时任务提示词见 [AUTOMATION.md](AUTOMATION.md)、[Muse 自动化提示词](muse/AUTOMATION_PROMPT.md) 和 [WorkBuddy 自动化提示词](workbuddy/AUTOMATION_PROMPT.md)。

## 闭环

1. Muse 接收目标并建立带完整计划的 GitHub Issue。
2. WorkBuddy 定时领取 `READY` 或 `REWORK` 任务，执行后提交 PR 并标记 `REVIEW`。
3. Muse 独立复核 PR：退回返工或标记 `CODEX_REVIEW` 并通知主人。
4. 主人将 PR 链接交给 Codex 做最终审核；通过后由主人批准合并或部署。

## 安全边界

不提交密钥；WorkBuddy/Muse 不得自行部署、合并到生产分支、删除数据或扩大范围。遇到凭据需求、破坏性改动、连续两次验收失败或范围变化时暂停请求主人决策。
