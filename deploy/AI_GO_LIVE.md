# AI 自建课程生产 Go-Live Runbook

> **范围**：把 OpenGravity Enterprise v1.7.0+ 的「AI 自建课程」从默认关闭推到生产开放。
> **前提**：已在 [README.md](../README.md) 单机拓扑上完成首次部署（`bootstrap-host-ubuntu.sh` + `enable-host-tls.sh`），并跑过 `/healthz` / `/api/v1/health/ready` 两道冒烟。

---

## 1. 决策门禁（不通过则**不要**继续）

[deploy/README.md](README.md) 已声明：

> AI 自建课程保持关闭，直到独立 Worker、故障注入与 staging smoke 门禁通过。

上线前**至少**逐项确认：

- [ ] 已在 staging 环境完成 AI 自建课程端到端 smoke（建课 → 蓝图 → 讲义 → 测评 → Tutor）
- [ ] 已演练过 §5 三个 kill switch，知道哪个最匹配你的故障
- [ ] 已准备好真 HTTPS Webhook（Slack incoming / 飞书 / 钉钉均可），**不接受占位 URL**
- [ ] `/admin/ai` 已存在 Verified + Active 的 AI Provider，且 admin UI 显示过 `Verify` 成功
- [ ] 已确认 `AI_PLATFORM_DAILY_BUDGET_USD` 与 BYOK 用户预算符合财务预期
- [ ] 已通知运营/客户支持，避免「AI 自建课程」入口突然出现带来的工单激增

## 2. 备份

```bash
/opt/secondplanet-enterprise/deploy/backup-production.sh
ls -lh /opt/secondplanet-enterprise/shared/backups/ | tail -1
# 必须没有 .incomplete 后缀；否则不能用
```

## 3. Dry-run preflight

```bash
sudo /opt/secondplanet-enterprise/current/deploy/ai-preflight.sh
```

7 步全 `OK` 才进 §4；任何 `FAIL` 先行修复。脚本**只读**，不会改任何东西。

## 4. 切换 .env.production

```bash
ENV_FILE=/opt/secondplanet-enterprise/shared/.env.production
cp "$ENV_FILE" "$ENV_FILE.bak.$(date +%s)"

# 用 sed 或编辑器改三处（保持其他不变）：
#   AI_PERSONAL_COURSES_ENABLED=true
#   AI_OPS_ALERT_WEBHOOK=https://hooks.<你的服务>/<你的 path>     # 必须 HTTPS、真 URL
#   AI_OPERATIONS_ALERT_WEBHOOK_URL=同上                          # 与上一行同值
# （可选）调整 AI_PLATFORM_DAILY_BUDGET_USD 到你接受的额度

# 复用现有 validator，**机器校验**比人眼可靠
cd /opt/secondplanet-enterprise/current
node deploy/validate-production-env.mjs "$ENV_FILE"
```

validator 会拒绝：
- AI 个人课程启用时 `AI_OPS_ALERT_WEBHOOK` 缺失 / 非 HTTPS / 占位
- `AI_FEATURE_DAILY_BUDGET_RATIOS` 非 JSON / 之和 ≠ 1
- 任何 `AI_*_MS` 数值不合法

## 5. 确认 DB kill switch 关闭（默认就是关）

```bash
mysql ai_academy < deploy/ai-runtime-control.sql
# 验真行：personal_courses_disabled=0
```

`AiRuntimeControl.personalCoursesDisabled=true` 会把 env 闸"短路"，无论 .env 怎么改都对用户不可见。**默认就是 false**，只有 §6 紧急停机或 admin UI 主动关过才需要 §5。

## 6. 重启与健康

```bash
docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" pull
docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" up -d --no-build --wait

curl --fail https://www.secondplanet.cc/healthz
curl --fail https://www.secondplanet.cc/api/v1/health/ready
curl --fail https://www.secondplanet.cc/api/v1/health/ai-worker
curl --fail https://www.secondplanet.cc/api/v1/ai-personal-courses/capabilities
# 最后一条应回 {"enabled":true}
```

任一非 200：先 `docker compose logs --tail=200 ai-worker api` 排障，**不要**回滚 .env（kill switch 是回滚手段，见 §7）。

## 7. 三种 Kill Switch（任意时刻可用）

按"作用面由小到大"排序。优先选作用面小的：

| 顺序 | 方式 | 作用面 | 审计 | 速度 |
| --- | --- | --- | --- | --- |
| **A** | admin UI `/admin/ai-course-metrics` → Kill switch | 仅 AI 自建课程（DB kill switch） | 完整 audit log | 秒级 |
| **B** | `mysql` UPDATE `ai_runtime_controls` 同 §5 | 同上 | 绕开审计 | 秒级 |
| **C** | `AI_PERSONAL_COURSES_ENABLED=false` + 重启 | 同上 + 关 Worker 入队 | 写 .env 时间戳 | 30-90s |

**A** 示例：

```bash
# GET 当前 updated_at 当 expectedUpdatedAt
NOW="$(date -u +%Y-%m-%dT%H:%M:%S.%3NZ)"
curl -X PATCH \
  -H "Authorization: Bearer $ADMIN_JWT" \
  -H 'Content-Type: application/json' \
  -d "{\"disabled\":true,\"reason\":\"incident-$(date +%Y-%m-%d)\",\"expectedUpdatedAt\":\"$NOW\"}" \
  https://www.secondplanet.cc/api/v1/admin/ai-operations/runtime
```

> WebAssistant（AI 助教）**不受** AI 自建课程 kill switch 影响——它走 `AiConfig.isActive + verifiedAt`。
> 想同时关掉 AI 助教，撤销 `/admin/ai` 里 Provider 的 Active 即可，不需改 .env。

## 8. 业务冒烟（admin 账号，www.secondplanet.cc）

- [ ] 首页右下 FAB 出现；未登录点击跳 `/auth/login`
- [ ] 登录后顶栏出现「课程工坊」
- [ ] `/ai-courses/new` 输入简单问题（如"用 30 分钟讲清楚 Transformer"）→ 进入 plan 页
- [ ] 在 plan 页点确认 → 等待讲义生成（轮询状态，不应 > 90s）
- [ ] 打开讲义 → 触发「简单一点」「深入一点」「换个例子」三种动作
- [ ] 进入测评 → 提交 → 看反馈（**不应**返回答案键）
- [ ] `/admin/ai-course-metrics`：`pendingDispatch=0`、`stranded=0`、`dlq=0`
- [ ] `/api/v1/health/ai-worker` 持续 200，Worker heartbeat key 在 Redis TTL 内

## 9. 回滚

如冒烟发现严重问题，按 §7 顺序优先 **A**（DB kill switch + 留 audit）；不要立刻 C（会重启，且混淆"为什么挂"）。

env 完整回滚：

```bash
cp "$ENV_FILE.bak.<时间戳>" "$ENV_FILE"
docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" up -d --no-build --wait
```

数据层无迁移（[prisma/migrations/20260822133500_add_ai_personal_courses/migration.sql](../prisma/migrations/20260822133500_add_ai_personal_courses/migration.sql) 仅在首次部署跑过）；回滚不会改 DB schema。

## 10. 关联文档

- AI 自建课程前置门禁与设计：[../docs/AI_SELF_COURSE_DEVELOPMENT_PLAN.md](../docs/AI_SELF_COURSE_DEVELOPMENT_PLAN.md)
- AI Worker 拓扑与心跳：[README.md](README.md#ai-worker-回滚与排障)
- 功能书 §15：[../docs/FEATURES.zh-CN.md](../docs/FEATURES.zh-CN.md)
- ADR：[../docs/adr/0001-ai-personal-courses-foundation.md](../docs/adr/0001-ai-personal-courses-foundation.md)
