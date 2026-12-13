# OpenGravity 交接文档（2026-11-29）

> 写给接手 AI/开发者。本文档交接**两个尚未开工的功能需求**和完整的项目上下文。
> 开工前请通读本文档 + [docs/QA_TEST_GUIDE.md](./QA_TEST_GUIDE.md) + [README.zh-CN.md](../README.zh-CN.md)。

---

## 一、两个待做需求（按优先级）

### 需求 1：「我的学习」页展示我的黑客松报名

**用户原话**："我的学习里面不应该有黑客松报名吗？？？"

**验收标准**：
1. 登录用户打开「我的学习」（`/me/learning`，组件 `apps/web/src/features/dashboard/MyLearningHomePage.tsx`），能看到「我的黑客松」区块：每条显示活动标题、渠道徽章、活动时间、报名状态，点击跳转 `/hackathons/:id`。
2. 空态文案："还没有报名黑客松，去看看 →" 链接到 `/hackathons`。
3. 数据按报名时间倒序。

**实现要点**：
- 新接口 `GET /api/v1/hackathons/registrations/mine`（JWT）。controller 位置：`apps/api/src/modules/hackathons/hackathons.controller.ts`，**路由必须放在 `@Get(':id')` 之前**（参考同文件 `@Get('invitations/mine')` 的处理，否则会被 `:id` 吃掉）。
- service：`apps/api/src/modules/hackathons/hackathons.service.ts`，用 `prisma.hackathonRegistration.findMany({ where: { userId }, include: { hackathon: {...} }, orderBy: { registeredAt: 'desc' } })`。
- Prisma 模型关系名：`hackathon_registrations` 表模型名 `HackathonRegistration`，字段 `userId/hackathonId/status/reviewStatus/registeredAt`，关联 `hackathon`。
- 前端封装：`apps/web/src/lib/hackathonsApi.ts` 加 `getMyRegistrations`；shared-types（`packages/shared-types/src/index.ts`）加类型。
- 徽章组件可复用：`apps/web/src/features/hackathons/HackathonChannelBadge.tsx`、`HackathonStatusBadge.tsx`。

### 需求 2：微信邀请与推荐码

活动详情的「分享 / 邀请」支持复制微信文案、专属链接和推荐码。开启邀请的站内报名活动可以手填推荐码，或从链接自动带入。邀请积分以首次成功报名为准。完整流程见 [用户手册](./USER_MANUAL.md) 和 [管理员手册](./ADMIN_MANUAL.md)。

---

## 二、项目速览

- **仓库**：`github.com:frankfika/OpenGravity`，main 分支即生产源码。**GitHub Actions 因账号账单问题全部不可用**（CI/deploy workflow 跑不了），验证和部署全部本地/手动完成，勿等待 CI。
- **技术栈**：pnpm monorepo。
  - `apps/web`：React 18 + Vite + TS + Tailwind + TanStack Query + react-router v6（前端唯一技术栈，勿引新框架）
  - `apps/api`：NestJS 10 + Prisma + MySQL 8（`prisma/` 在仓库根目录）
  - `apps/api-go`：Go 网关（sqlc）；**每次改表结构需同步** `apps/api-go/db/schema.sql` 与 `apps/api-go/db/migrations/0001_init.sql`
  - `packages/shared-types`：前后端共享 TS 类型
- **测试**：`pnpm --filter @secondplanet/web test`（vitest）/ `pnpm --filter @secondplanet/api test`（jest）/ `cd apps/api-go && make lint && go build ./... && go test ...`。提交前双端 `npx tsc --noEmit` 必须 0 错。
- **最近质量基线**：Web 486 单测、API 823 单测全绿（2026-11-29）。
- **文档门禁**：`pnpm docs:check`（Markdown 链接检查），新增文档别留断链。
- **UI 文案全部中文**。 commit message 用中文。

## 三、生产部署 SOP（手动）

生产：腾讯云 `ubuntu@49.234.25.35`，站点 https://www.secondplanet.cc （测试账号见 QA 手册第 2 节）。部署目录 `/opt/secondplanet-enterprise`（current/releases/shared/incoming 结构，shared/.env.production 是环境变量，**备份在 shared/backups/**）。

**标准流程**（本地验证 → 上线）：
```bash
# 1. 本地全量验证
pnpm --filter @secondplanet/api test && pnpm --filter @secondplanet/web test
(cd apps/web && npx tsc --noEmit) && (cd apps/api && npx tsc --noEmit)
pnpm build && pnpm docs:check

# 2. 推送 main（直接 push 即可，分支保护不挡）
git push origin main && SHA=$(git rev-parse HEAD)

# 3. 打包上传（SSH 有连接频率限流，用持久连接一次做完）
git archive HEAD | gzip > /tmp/sp-release-$SHA.tar.gz
ssh -M -S /tmp/sp-ctl.sock -fN -i ~/.ssh/sp-deploy-rsa ubuntu@49.234.25.35
scp -o ControlPath=/tmp/sp-ctl.sock /tmp/sp-release-$SHA.tar.gz ubuntu@49.234.25.35:/opt/secondplanet-enterprise/incoming/
ssh -S /tmp/sp-ctl.sock ubuntu@49.234.25.35 "mkdir -p /opt/secondplanet-enterprise/releases/$SHA && tar -xzf /opt/secondplanet-enterprise/incoming/sp-release-$SHA.tar.gz -C /opt/secondplanet-enterprise/releases/$SHA"

# 4. 服务器上构建镜像（走 daocloud/npmmirror 加速，约 1-6 分钟；先构建再切换！）
ssh -S /tmp/sp-ctl.sock ubuntu@49.234.25.35 "cd /opt/secondplanet-enterprise/releases/$SHA && \
  DOCKER_BUILDKIT=1 docker build --target api -t secondplanet-api:$SHA . && \
  DOCKER_BUILDKIT=1 docker build --target web -t secondplanet-web:$SHA ."
# （完整 build-args 见 /tmp/switch-sp-v6.sh 所在会话或 deploy/README.md）

# 5. 切换（脚本逻辑：compose up --no-build --wait + 健康检查 → 换 current 软链；失败自动回滚）
#    环境变量必须带：API_IMAGE/WEB_IMAGE 用新 SHA tag，env-file 用 shared/.env.production
# 6. 验证
curl -sk https://49.234.25.35/healthz -H "Host: www.secondplanet.cc"        # 期望 200/ok
curl -sk https://49.234.25.35/api/v1/health/ready -H "Host: www.secondplanet.cc"  # 期望 status ok
```

**血泪教训（必读）**：
1. **必须先构建镜像再切换**，compose 不会用本地 Dockerfile 现 build。
2. **改迁移 SQL 必须用生产备份实测**：dev 库与生产库 schema 可能有漂移（外键/索引），2026-11-29 曾因生产残留外键导致迁移 P3009、全场 502。验证方法：隔离 MySQL 容器灌备份 → 按序跑迁移。
3. SSH 限流：频繁新建连接会被临时拉黑（`Connection closed by remote host`），用 ControlMaster 持久连接，失败后退避重试，不要密集重连。
4. 回滚：`.release-images` 记录当前版本镜像 tag，切回旧 release 目录 `compose up` 即可；旧镜像保留在服务器上（f6cd4cb、bf4fb1b）。
5. 本机访问 www.secondplanet.cc 走代理会 TLS 失败，验证一律 `curl -k https://49.234.25.35 -H "Host: www.secondplanet.cc"`。

## 四、当前线上状态（截至 2026-11-29 18:10）

- 线上版本：`5a39c7e`（v1.13 批次）：组队功能已下线、渠道标签（open/partner）、黑客松用户标记 `users.is_hackathon_participant` + 后台徽章/筛选、列表页默认「全部」tab、报名截止放宽至 ≤ 活动结束时间、详情页海报缩小 + 分享按钮、后台每行直达管理链接 + `/admin/hackathons/:id` 独立地址 + 「公开页 ↗」。
- QA 验收场（`f25d370d-...`）已设为可报名（截止 12/18）；「测试黑客松」报名截止已延到 11/30，可正常报名。
- 测试账号请从团队密码库获取，禁止在仓库中记录口令。
- 数据：7 个黑客松、4 个用户（含你的真实管理员账号，勿动）。

## 五、建议的提交/部署节奏

1. 两个需求可并行开发（不同文件：dashboard vs hackathons 报名流），改完一起跑全量门禁。
2. 如涉及新迁移：命名 `2026MMDDHHMMSS_描述`，并在隔离容器用备份实测。
3. 一次 commit 一个需求，中文 message，全绿后 push main 并按第三节 SOP 部署。
